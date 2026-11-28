use super::{embed, Config};
use anyhow::{bail, Result};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::path::Path;

#[derive(Serialize)]
pub struct Source {
    pub name: String,
    pub chunks: usize,
    pub model: String,
}
#[derive(Serialize, Debug)]
pub struct Hit {
    pub source: String,
    pub text: String,
    pub score: f32,
}
pub fn chunk_text(text: &str) -> Vec<String> {
    let chars: Vec<char> = text.chars().collect();
    let mut out = vec![];
    let mut start = 0;
    while start < chars.len() {
        let hard = (start + 512).min(chars.len());
        let end = if hard < chars.len() {
            (start + 350..hard)
                .rev()
                .find(|&i| matches!(chars[i], '.' | '!' | '?' | '\n'))
                .map(|i| i + 1)
                .unwrap_or(hard)
        } else {
            hard
        };
        let chunk = chars[start..end]
            .iter()
            .collect::<String>()
            .trim()
            .to_string();
        if !chunk.is_empty() {
            out.push(chunk);
        }
        if end == chars.len() {
            break;
        }
        start = end.saturating_sub(64);
    }
    out
}
fn open(path: &Path) -> Result<Connection> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let db = Connection::open(path)?;
    db.busy_timeout(std::time::Duration::from_secs(5))?;
    db.execute_batch("CREATE TABLE IF NOT EXISTS chunks (source TEXT NOT NULL, ordinal INTEGER NOT NULL, model TEXT NOT NULL, text TEXT NOT NULL, embedding TEXT NOT NULL, PRIMARY KEY(source,ordinal));")?;
    Ok(db)
}
pub fn sources(path: &Path) -> Result<Vec<Source>> {
    let db = open(path)?;
    let mut q = db.prepare(
        "SELECT source,COUNT(*),model FROM chunks GROUP BY source,model ORDER BY source",
    )?;
    let rows = q.query_map([], |r| {
        Ok(Source {
            name: r.get(0)?,
            chunks: r.get(1)?,
            model: r.get(2)?,
        })
    })?;
    let result = rows.collect::<Result<Vec<_>, _>>()?;
    Ok(result)
}
pub fn delete(path: &Path, name: &str) -> Result<usize> {
    Ok(open(path)?.execute("DELETE FROM chunks WHERE source=?1", [name])?)
}
pub async fn ingest(
    path: &Path,
    http: &reqwest::Client,
    cfg: &Config,
    name: &str,
    text: &str,
) -> Result<usize> {
    if name.trim().is_empty() || name.len() > 300 || text.len() > 1_000_000 {
        bail!("Use a nonempty source name and text under 1 MB");
    }
    let chunks = chunk_text(text);
    if chunks.is_empty() {
        bail!("No text to ingest");
    }
    let mut vectors = vec![];
    for batch in chunks.chunks(24) {
        vectors.extend(embed(http, cfg, batch).await?);
    }
    let mut db = open(path)?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM chunks WHERE source=?1", [name])?;
    for (i, (chunk, vector)) in chunks.iter().zip(vectors).enumerate() {
        tx.execute(
            "INSERT INTO chunks VALUES (?1,?2,?3,?4,?5)",
            params![
                name,
                i as i64,
                cfg.embedding_model,
                chunk,
                serde_json::to_string(&vector)?
            ],
        )?;
    }
    tx.commit()?;
    Ok(chunks.len())
}
pub fn cosine(a: &[f32], b: &[f32]) -> Option<f32> {
    if a.len() != b.len() || a.is_empty() {
        return None;
    }
    let (mut aa, mut bb, mut dot) = (0.0f64, 0.0f64, 0.0f64);
    for (&x, &y) in a.iter().zip(b) {
        let (x, y) = (x as f64, y as f64);
        aa += x * x;
        bb += y * y;
        dot += x * y;
    }
    if aa == 0.0 || bb == 0.0 {
        return None;
    }
    let score = (dot / (aa * bb).sqrt()) as f32;
    score.is_finite().then_some(score)
}
pub async fn search(
    path: &Path,
    http: &reqwest::Client,
    cfg: &Config,
    query: &str,
) -> Result<Vec<Hit>> {
    if query.trim().is_empty() || query.len() > 8000 {
        bail!("Invalid search query");
    }
    let query = embed(http, cfg, &[query.into()]).await?.remove(0);
    let db = open(path)?;
    let mut stmt = db.prepare("SELECT source,text,embedding FROM chunks WHERE model=?1")?;
    let rows = stmt.query_map([&cfg.embedding_model], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
        ))
    })?;
    let mut hits = vec![];
    for row in rows {
        let (source, text, embedding) = row?;
        let vec: Vec<f32> = serde_json::from_str(&embedding)?;
        if let Some(score) = cosine(&vec, &query) {
            if score >= 0.3 {
                hits.push(Hit {
                    source,
                    text,
                    score,
                });
            }
        }
    }
    hits.sort_by(|a, b| b.score.total_cmp(&a.score));
    hits.truncate(5);
    Ok(hits)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn chunk_unicode() {
        let text = "abcé😊".repeat(300);
        let c = chunk_text(&text);
        assert!(c.len() > 1);
        assert!(c.iter().all(|c| c.chars().count() <= 512));
    }
    #[test]
    fn similarity() {
        assert_eq!(cosine(&[1., 0.], &[1., 0.]), Some(1.));
        assert_eq!(cosine(&[1., 0.], &[0., 1.]), Some(0.));
        assert_eq!(cosine(&[0.], &[1.]), None);
        assert_eq!(cosine(&[1.], &[1., 2.]), None);
    }
    #[test]
    fn blank() {
        assert!(chunk_text("   ").is_empty());
    }
}
