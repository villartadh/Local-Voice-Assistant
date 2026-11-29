//! Process-local event counters. Never accept event payloads.
use serde::Serialize;

#[derive(Clone, Default, Serialize)]
pub struct DiagnosticCounts {
    pub resets: u32,
    pub completed: u32,
    pub errors: u32,
    pub warnings: u32,
    pub approvals: u32,
    pub audio_chunks: u32,
}
impl DiagnosticCounts {
    pub fn record(&mut self, kind: &str) {
        let counter = match kind {
            "reset" => &mut self.resets,
            "done" => &mut self.completed,
            "error" => &mut self.errors,
            "warning" => &mut self.warnings,
            "approval" => &mut self.approvals,
            "audio" => &mut self.audio_chunks,
            _ => return,
        };
        *counter = counter.saturating_add(1);
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn counts_only_known_event_types_and_saturates() {
        let mut c = DiagnosticCounts::default();
        for kind in ["reset", "done", "error", "warning", "approval", "audio", "user", "token", "knowledge_refs", "arbitrary secret"] {
            c.record(kind);
        }
        let result=serde_json::to_value(&c).unwrap();
        assert_eq!(result.as_object().unwrap().len(),6);
        assert!(result.as_object().unwrap().values().all(|v|v.as_u64()==Some(1)));
        c.errors=u32::MAX;
        c.record("error");
        assert_eq!(c.errors,u32::MAX);
    }
}
