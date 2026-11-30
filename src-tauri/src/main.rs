#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod audio;
mod desktop;
mod diagnostic_counts;
mod runtime;
fn main() {
    runtime::run();
}
