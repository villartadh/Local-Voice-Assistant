#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod audio;
mod desktop;
mod diagnostics;
mod performance;
mod runtime;
fn main() {
    runtime::run();
}
