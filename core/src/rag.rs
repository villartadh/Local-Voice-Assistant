use super::{embed, embedding_digest, normalize_model_tag, valid_embedding, Config};
use anyhow::{bail, Context, Result};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::Serialize;
use std::path::Path;

pub const MAX_SOURCE_CHUNKS: usize = 2048;
pub const MAX_TOTAL_CHUNKS: usize = 4096;
pub const SOURCE_PAGE_SIZE: usize = 8;
const MAX_VECTOR_BYTES: usize = 256 * 1024;

#[derive(Serialize, Debug)]
pub struct Source {
    pub name: String,
    pub chunks: usize,
    pub model: String,
    pub revision: i64,
    pub model_digest: String,
    pub dimensions: usize,
    pub indexed_bytes: usize,
}
#[derive(Serialize, Debug)]
pub struct Hit {
    pub source: String,
    pub chunk: usize,
    pub text: String,
    pub score: f32,
}
#[derive(Serialize, Debug)]
pub struct SearchReport {
    pub model: String,
    pub hits: Vec<Hit>,
    pub skipped_sources: usize,
    pub invalid_chunks: usize,
}
pub fn chunk_text(text: &str) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    let mut out = vec![];
    let mut start = 0;
    while start < chars.len() {
        let hard = (start + 512).min(chars.len());
        let end = if hard < chars.len() {
            (start + 350..hard).rev()
                .find(|&i| matches!(chars[i], '.' | '!' | '?' | '\n'))
                .map(|i| i + 1).unwrap_or(hard)
        } else { hard };
        let chunk = chars[start..end].iter().collect::<String>().trim().to_owned();
        if !chunk.is_empty() { out.push(chunk); }
        if end == chars.len() { break; }
        start = end.saturating_sub(64);
    }
    out
}
fn open(path: &Path) -> Result<Connection> {
    if let Some(parent) = path.parent() { std::fs::create_dir_all(parent)?; }
    let db = Connection::open(path)?;
    db.busy_timeout(std::time::Duration::from_secs(5))?;
    db.execute_batch("
        PRAGMA secure_delete=ON;
        BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS chunks (
          source TEXT NOT NULL, ordinal INTEGER NOT NULL, model TEXT NOT NULL,
          text TEXT NOT NULL, embedding TEXT NOT NULL, PRIMARY KEY(source,ordinal)
        );
        CREATE TABLE IF NOT EXISTS source_revisions (
          revision INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL UNIQUE,
          model_digest TEXT NOT NULL DEFAULT '', dimensions INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS chunks_model ON chunks(model);
        CREATE TRIGGER IF NOT EXISTS rag_revision_insert AFTER INSERT ON chunks
          BEGIN DELETE FROM source_revisions WHERE source=NEW.source; END;
        CREATE TRIGGER IF NOT EXISTS rag_revision_delete AFTER DELETE ON chunks
          BEGIN DELETE FROM source_revisions WHERE source=OLD.source; END;
        CREATE TRIGGER IF NOT EXISTS rag_revision_update AFTER UPDATE ON chunks
          BEGIN DELETE FROM source_revisions WHERE source=OLD.source OR source=NEW.source; END;
        INSERT INTO source_revisions(source)
          SELECT DISTINCT c.source FROM chunks c WHERE NOT EXISTS
          (SELECT 1 FROM source_revisions r WHERE r.source=c.source);
        COMMIT;
    ")?;
    // Old candidates still understand the original chunks table/JSON vectors.
    // Rows written by an old candidate lose fingerprint metadata via triggers.
    Ok(db)
}
pub fn sources(path: &Path) -> Result<Vec<Source>> {
    let db = open(path)?;
    let mut q = db.prepare("
        SELECT c.source,COUNT(*),CASE WHEN COUNT(DISTINCT c.model)=1 THEN MIN(c.model) ELSE 'mixed' END,
          r.revision,r.model_digest,r.dimensions,SUM(length(CAST(c.text AS BLOB)))
        FROM chunks c JOIN source_revisions r ON c.source=r.source
        GROUP BY c.source,r.revision ORDER BY c.source
    ")?;
    let rows = q.query_map([], |r| Ok(Source {
        name: r.get(0)?, chunks: r.get(1)?, model: r.get(2)?, revision: r.get(3)?,
        model_digest: r.get(4)?, dimensions: r.get(5)?, indexed_bytes: r.get(6)?,
    }))?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}
fn current_revision(db: &Connection, name: &str) -> Result<Option<i64>> {
    Ok(db.query_row("SELECT revision FROM source_revisions WHERE source=?1", [name], |r| r.get(0)).optional()?)
}
fn check_revision(db: &Connection, name: &str, expected: Option<i64>) -> Result<()> {
    if current_revision(db, name)? != expected {
        bail!("Source changed or already exists; refresh the list and confirm the latest revision");
    }
    Ok(())
}
fn validate_name(name: &str) -> Result<()> {
    if name.trim().is_empty() || name.trim() != name || name.len() > 300 || name.chars().any(char::is_control) {
        bail!("Use a nonempty source name of at most 300 UTF-8 bytes without control characters");
    }
    Ok(())
}
fn validate_chunks(chunks: &[String]) -> Result<()> {
    if chunks.is_empty() { bail!("No text to index"); }
    if chunks.len() > MAX_SOURCE_CHUNKS { bail!("Source exceeds 2048 chunks; split it into smaller documents"); }
    if chunks.iter().any(|c| c.is_empty() || c.chars().count() > 512 || c.contains('\0')) {
        bail!("Invalid text chunk");
    }
    Ok(())
}
fn check_capacity(db: &Connection, name: &str, count: usize) -> Result<()> {
    let others: usize = db.query_row("SELECT COUNT(*) FROM chunks WHERE source<>?1", [name], |r| r.get(0))?;
    if count > MAX_TOTAL_CHUNKS.saturating_sub(others) { bail!("Knowledge base exceeds 4096 chunks; delete unused sources first"); }
    Ok(())
}
#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct StoredChunk {
    pub chunk: usize,
    pub text: String,
}
#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct SourceChunkPage {
    pub source: String,
    pub revision: i64,
    pub offset: usize,
    pub total: usize,
    pub chunks: Vec<StoredChunk>,
}
/// Explicit local inspection of already indexed text. A single read-only SQLite
/// snapshot binds the requested revision, count and bounded result. No model
/// request, schema migration, vectors, document reconstruction or writes.
pub fn source_chunks(path: &Path, name: &str, revision: i64, offset: usize) -> Result<SourceChunkPage> {
    validate_name(name)?;
    if revision <= 0 || offset >= MAX_SOURCE_CHUNKS || offset % SOURCE_PAGE_SIZE != 0 {
        bail!("Invalid source inspection page");
    }
    let mut db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.busy_timeout(std::time::Duration::from_secs(5))?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Deferred)?;
    check_revision(&tx, name, Some(revision))?;
    let total: usize = tx.query_row("SELECT COUNT(*) FROM chunks WHERE source=?1", [name], |r| r.get(0))?;
    if total == 0 || total > MAX_SOURCE_CHUNKS || offset >= total {
        bail!("Invalid source inspection page");
    }
    let chunks = {
        // Never materialize an oversized corrupted text row or any embedding.
        let mut stmt = tx.prepare("SELECT ordinal, CASE WHEN length(CAST(text AS BLOB)) BETWEEN 1 AND 2048 THEN text ELSE NULL END
            FROM chunks WHERE source=?1 ORDER BY ordinal LIMIT ?2 OFFSET ?3")?;
        let rows = stmt.query_map(params![name, SOURCE_PAGE_SIZE as i64, offset as i64], |r| {
            Ok((r.get::<_, usize>(0)?, r.get::<_, Option<String>>(1)?))
        })?;
        let mut chunks = Vec::with_capacity(SOURCE_PAGE_SIZE);
        for row in rows {
            let (ordinal, text) = row?;
            let text = text.context("Invalid stored text chunk")?;
            if ordinal != offset + chunks.len() || text.trim().is_empty() ||
                text.chars().count() > 512 || text.contains('\0') {
                bail!("Invalid stored text chunk; refresh or re-index the source");
            }
            chunks.push(StoredChunk { chunk: ordinal + 1, text });
        }
        chunks
    };
    if chunks.len() != SOURCE_PAGE_SIZE.min(total - offset) {
        bail!("Source inspection page incomplete");
    }
    tx.commit()?;
    Ok(SourceChunkPage { source: name.into(), revision, offset, total, chunks })
}
pub fn delete(path: &Path, name: &str, revision: i64) -> Result<usize> {
    let mut db = open(path)?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    check_revision(&tx, name, Some(revision))?;
    let count = tx.execute("DELETE FROM chunks WHERE source=?1", [name])?;
    tx.execute("DELETE FROM source_revisions WHERE source=?1", [name])?;
    tx.commit()?;
    Ok(count)
}
async fn index_chunks(path: &Path, http: &reqwest::Client, cfg: &Config, name: &str, chunks: Vec<String>, expected_revision: Option<i64>) -> Result<usize> {
    validate_chunks(&chunks)?;
    {
        let db = open(path)?;
        check_revision(&db, name, expected_revision)?;
        check_capacity(&db, name, chunks.len())?;
    }
    let digest = embedding_digest(http, cfg).await?;
    let mut vectors = Vec::with_capacity(chunks.len());
    for batch in chunks.chunks(24) {
        vectors.extend(embed(http, cfg, batch).await?);
    }
    let dimensions = vectors.first().map(Vec::len).context("Missing embedding vectors")?;
    if vectors.len() != chunks.len() || vectors.iter().any(|v| !valid_embedding(v) || v.len() != dimensions) {
        bail!("Inconsistent embedding dimensions; existing source was not changed");
    }
    if embedding_digest(http, cfg).await? != digest {
        bail!("Embedding model changed during indexing; existing source was not changed");
    }
    let mut db = open(path)?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    check_revision(&tx, name, expected_revision)?;
    check_capacity(&tx, name, chunks.len())?;
    tx.execute("DELETE FROM chunks WHERE source=?1", [name])?;
    for (i, (chunk, vector)) in chunks.iter().zip(vectors).enumerate() {
        let encoded = serde_json::to_string(&vector)?;
        if encoded.len() > MAX_VECTOR_BYTES { bail!("Embedding vector exceeds storage limit"); }
        tx.execute("INSERT INTO chunks VALUES (?1,?2,?3,?4,?5)", params![name, i as i64, &cfg.embedding_model, chunk, encoded])?;
    }
    tx.execute("INSERT INTO source_revisions(source,model_digest,dimensions) VALUES (?1,?2,?3)", params![name, digest, dimensions as i64])?;
    tx.commit()?;
    Ok(chunks.len())
}
pub async fn ingest(path: &Path, http: &reqwest::Client, cfg: &Config, name: &str, text: &str, expected_revision: Option<i64>) -> Result<usize> {
    validate_name(name)?;
    if text.len() > 1_000_000 || text.contains('\0') { bail!("Use UTF-8 text under 1 MB without NUL characters"); }
    index_chunks(path, http, cfg, name, chunk_text(text), expected_revision).await
}
pub async fn reindex(path: &Path, http: &reqwest::Client, cfg: &Config, name: &str, revision: i64) -> Result<usize> {
    let chunks = {
        let db = open(path)?;
        check_revision(&db, name, Some(revision))?;
        let mut stmt = db.prepare("SELECT text FROM chunks WHERE source=?1 ORDER BY ordinal LIMIT 2049")?;
        let rows = stmt.query_map([name], |r| r.get::<_, String>(0))?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    index_chunks(path, http, cfg, name, chunks, Some(revision)).await
}
pub fn cosine(a: &[f32], b: &[f32]) -> Option<f32> {
    if a.len() != b.len() || !valid_embedding(a) || !valid_embedding(b) { return None; }
    let (mut aa, mut bb, mut dot) = (0.0f64, 0.0f64, 0.0f64);
    for (&x, &y) in a.iter().zip(b) {
        let (x, y) = (x as f64, y as f64);
        aa += x * x; bb += y * y; dot += x * y;
    }
    let score = (dot / (aa * bb).sqrt()) as f32;
    score.is_finite().then_some(score.clamp(-1.0, 1.0))
}
pub async fn search(path: &Path, http: &reqwest::Client, cfg: &Config, query: &str) -> Result<SearchReport> {
    if query.trim().is_empty() || query.len() > 8000 || query.contains('\0') { bail!("Invalid search query"); }
    let model = normalize_model_tag(&cfg.embedding_model);
    let alias = model.strip_suffix(":latest").unwrap_or(&model);
    let mut report = SearchReport { model: model.clone(), hits: vec![], skipped_sources: 0, invalid_chunks: 0 };
    // Empty knowledge base needs no embedding request.
    if sources(path)?.is_empty() { return Ok(report); }
    let digest = embedding_digest(http, cfg).await?;
    let query = embed(http, cfg, &[query.into()]).await?.remove(0);
    if embedding_digest(http, cfg).await? != digest { bail!("Embedding model changed during search; retry"); }
    let mut db = open(path)?;
    let tx = db.transaction()?;
    report.skipped_sources = tx.query_row("
        SELECT COUNT(*) FROM source_revisions r WHERE r.model_digest<>?1 OR r.dimensions<>?2
          OR EXISTS(SELECT 1 FROM chunks c WHERE c.source=r.source AND c.model NOT IN (?3,?4))
    ", params![digest, query.len() as i64, model, alias], |r| r.get(0))?;
    let mut stmt = tx.prepare("
        SELECT c.source,c.ordinal,c.text,
          CASE WHEN length(CAST(c.embedding AS BLOB))<=?4 THEN c.embedding ELSE NULL END
        FROM chunks c JOIN source_revisions r ON c.source=r.source
        WHERE c.model IN (?1,?5) AND r.model_digest=?2 AND r.dimensions=?3
          AND NOT EXISTS(SELECT 1 FROM chunks other WHERE other.source=c.source AND other.model NOT IN (?1,?5))
        ORDER BY c.source,c.ordinal LIMIT 4097
    ")?;
    let mut rows = stmt.query(params![model, digest, query.len() as i64, MAX_VECTOR_BYTES as i64, alias])?;
    let mut scanned = 0;
    while let Some(row) = rows.next()? {
        scanned += 1;
        if scanned > MAX_TOTAL_CHUNKS { bail!("Knowledge base exceeds safe search capacity; remove unused sources"); }
        let source: String = row.get(0)?;
        let ordinal: i64 = row.get(1)?;
        let text: String = row.get(2)?;
        let raw: Option<String> = row.get(3)?;
        let vector = raw.and_then(|s| serde_json::from_str::<Vec<f32>>(&s).ok());
        let score = vector.as_ref().and_then(|v| cosine(v, &query));
        if ordinal < 0 || ordinal as usize >= MAX_SOURCE_CHUNKS || text.chars().count() > 512 || score.is_none() {
            report.invalid_chunks += 1;
            continue;
        }
        let score = score.unwrap();
        if score >= 0.3 {
            report.hits.push(Hit { source, chunk: ordinal as usize + 1, text, score });
            report.hits.sort_by(|a, b| b.score.total_cmp(&a.score).then_with(|| a.source.cmp(&b.source)).then_with(|| a.chunk.cmp(&b.chunk)));
            report.hits.truncate(5);
        }
    }
    Ok(report)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn chunk_unicode() {
        let c = chunk_text(&"abcé😊".repeat(300));
        assert!(c.len() > 1);
        assert!(c.iter().all(|c| c.chars().count() <= 512));
    }
    #[test]
    fn similarity() {
        assert_eq!(cosine(&[1., 0.], &[1., 0.]), Some(1.));
        assert_eq!(cosine(&[1., 0.], &[0., 1.]), Some(0.));
        assert_eq!(cosine(&[0.], &[1.]), None);
        assert_eq!(cosine(&[1.], &[1., 2.]), None);
        assert_eq!(cosine(&[f32::NAN], &[1.]), None);
    }
    #[test]
    fn blank() {
        assert!(chunk_text("   ").is_empty());
    }
}
