//! Payload-free measurements on a monotonic clock; never pretend audio-ready
//! means playback started. Backend and frontend milestones are distinct.
use serde::Serialize;
use std::{collections::VecDeque,time::Instant};

#[derive(Clone, Copy, Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all="snake_case")]
pub enum Mode { Voice, Text }
#[derive(Clone, Copy, Serialize, Debug, PartialEq, Eq)]
#[serde(rename_all="snake_case")]
pub enum Outcome { Active, Completed, Error, Cancelled }
#[derive(Clone, Serialize, Debug)]
pub struct Sample {
    pub turn:u64,
    pub mode:Mode,
    pub outcome:Outcome,
    pub release_to_transcript_ms:Option<u64>,
    pub request_to_first_token_ms:Option<u64>,
    pub chat_generation_ms:Option<u64>,
    pub request_to_audio_ready_ms:Option<u64>,
    pub request_to_playback_ms:Option<u64>,
    pub request_to_playback_finished_ms:Option<u64>,
    pub request_to_backend_done_ms:Option<u64>,
    pub whisper_cache_hit:Option<bool>,
    pub audio_chunks:u32,
    pub speech_limited:bool,
}
#[derive(Clone, Copy)]
pub enum Mark { Release, Transcript(bool), ChatStart, FirstToken, ChatDone, AudioReady, PlaybackStarted, PlaybackFinished, SpeechLimited, Complete, Error }
struct Active {
    sample:Sample,
    request:Option<Instant>,
    chat:Option<Instant>,
}
#[derive(Default)]
pub struct Latency {
    active:Option<Active>,
    recent:VecDeque<Sample>,
    latest_turn:u64,
}
fn ms(from: Option<Instant>, now: Instant) -> Option<u64> {
    from.map(|start| now.saturating_duration_since(start).as_millis().min(u64::MAX as u128) as u64)
}
impl Latency {
    pub fn reset(&mut self, new_turn:u64) {
        self.latest_turn=self.latest_turn.max(new_turn);
        if self.active.as_ref().is_some_and(|a|a.sample.turn < new_turn) {
            let mut previous=self.active.take().unwrap().sample;
            if previous.outcome==Outcome::Active {previous.outcome=Outcome::Cancelled;}
            if self.recent.len()>=7 {self.recent.pop_front();}
            self.recent.push_back(previous);
        }
    }
    pub fn start(&mut self, turn:u64, mode:Mode, now:Instant) {
        if turn < self.latest_turn {return;}
        self.reset(turn);
        if self.active.as_ref().is_some_and(|a|a.sample.turn>=turn) {return;}
        self.active=Some(Active{sample:Sample{turn,mode,outcome:Outcome::Active,release_to_transcript_ms:None,request_to_first_token_ms:None,chat_generation_ms:None,request_to_audio_ready_ms:None,request_to_playback_ms:None,request_to_playback_finished_ms:None,request_to_backend_done_ms:None,whisper_cache_hit:None,audio_chunks:0,speech_limited:false},request:(mode==Mode::Text).then_some(now),chat:None});
    }
    pub fn mark(&mut self, turn:u64, mark:Mark, now:Instant) {
        let Some(a)=self.active.as_mut().filter(|a|a.sample.turn==turn) else{return;};
        if matches!(mark,Mark::PlaybackStarted) && a.sample.audio_chunks>0 && a.sample.outcome!=Outcome::Error {
            if a.sample.request_to_playback_ms.is_none() {a.sample.request_to_playback_ms=ms(a.request,now);}
            return;
        }
        if matches!(mark,Mark::PlaybackFinished) && a.sample.outcome==Outcome::Completed && a.sample.request_to_playback_ms.is_some() {
            if a.sample.request_to_playback_finished_ms.is_none() {a.sample.request_to_playback_finished_ms=ms(a.request,now);}
            return;
        }
        if a.sample.outcome!=Outcome::Active{return;}
        match mark {
            Mark::Release=>{if a.request.is_none(){a.request=Some(now);}},
            Mark::Transcript(hit)=>{a.sample.release_to_transcript_ms=ms(a.request,now);a.sample.whisper_cache_hit=Some(hit);},
            Mark::ChatStart=>{if a.chat.is_none(){a.chat=Some(now);}},
            Mark::FirstToken=>{if a.sample.request_to_first_token_ms.is_none(){a.sample.request_to_first_token_ms=ms(a.request,now);}},
            Mark::ChatDone=>{a.sample.chat_generation_ms=ms(a.chat,now);},
            Mark::AudioReady=>{if a.sample.request_to_audio_ready_ms.is_none(){a.sample.request_to_audio_ready_ms=ms(a.request,now);}a.sample.audio_chunks=a.sample.audio_chunks.saturating_add(1);},
            Mark::SpeechLimited=>a.sample.speech_limited=true,
            Mark::Complete|Mark::Error=>{a.sample.outcome=if matches!(mark,Mark::Complete){Outcome::Completed}else{Outcome::Error};a.sample.request_to_backend_done_ms=ms(a.request,now);},
            Mark::PlaybackStarted|Mark::PlaybackFinished=>{}
        }
    }
    pub fn samples(&self)->Vec<Sample>{
        self.recent.iter().cloned().chain(self.active.as_ref().map(|a|a.sample.clone())).collect()
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    use std::time::Duration;
    #[test]
    fn voice_metrics_exclude_hold_and_distinguish_audio_ready_from_playback(){
        let now=Instant::now();let mut m=Latency::default();let at=|n|now+Duration::from_millis(n);
        m.start(1,Mode::Voice,now);
        m.mark(1,Mark::Release,at(2000));m.mark(1,Mark::Transcript(true),at(2300));m.mark(1,Mark::ChatStart,at(2310));m.mark(1,Mark::FirstToken,at(2500));m.mark(1,Mark::AudioReady,at(2700));m.mark(1,Mark::ChatDone,at(2800));m.mark(1,Mark::Complete,at(2900));
        assert_eq!(m.samples()[0].request_to_playback_ms,None);
        m.mark(1,Mark::PlaybackStarted,at(3000));m.mark(1,Mark::PlaybackStarted,at(3500));m.mark(1,Mark::PlaybackFinished,at(4200));
        let s=&m.samples()[0];assert_eq!(s.release_to_transcript_ms,Some(300));assert_eq!(s.request_to_first_token_ms,Some(500));assert_eq!(s.request_to_audio_ready_ms,Some(700));assert_eq!(s.request_to_playback_ms,Some(1000));assert_eq!(s.request_to_backend_done_ms,Some(900));assert_eq!(s.request_to_playback_finished_ms,Some(2200));assert_eq!(s.chat_generation_ms,Some(490));assert_eq!(s.whisper_cache_hit,Some(true));
    }
    #[test]
    fn cancellations_and_stale_events_do_not_invent_measurements(){
        let t=Instant::now();let mut m=Latency::default();
        m.start(1,Mode::Text,t);m.mark(1,Mark::PlaybackStarted,t);m.reset(2);
        m.start(2,Mode::Text,t);m.mark(1,Mark::AudioReady,t);m.mark(1,Mark::Complete,t);
        assert_eq!(m.samples()[0].outcome,Outcome::Cancelled);assert_eq!(m.samples()[1].audio_chunks,0);
        for i in 3..20{m.start(i,Mode::Text,t);}
        assert_eq!(m.samples().len(),8);
    }
}
