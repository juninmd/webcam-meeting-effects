//! Microfone virtual no PulseAudio/PipeWire: um misturador recebe a sua voz e os efeitos,
//! e a reunião o enxerga como microfone. Não precisa de senha nem de instalar nada.

use std::io::Write;
use std::process::{Command, Stdio};

pub const MIC_NAME: &str = "Meeting Effects Mic";
const SINK: &str = "meeting_effects_mix";
const SOURCE: &str = "meeting_effects_mic";

pub struct Audio {
    modules: Vec<String>,
}

fn pactl(args: &[&str]) -> Result<String, String> {
    let out = Command::new("pactl")
        .args(args)
        .env("LC_ALL", "C")
        .output()
        .map_err(|_| "falta o pactl (pacote pulseaudio-utils)".to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// Restos de uma execução que não fechou direito.
fn clean_leftovers() {
    let Ok(list) = pactl(&["list", "short", "modules"]) else { return };
    let ids: Vec<_> = list
        .lines()
        .filter(|l| l.contains(SINK) || l.contains(SOURCE))
        .filter_map(|l| l.split('\t').next())
        .collect();
    for id in ids.iter().rev() {
        let _ = pactl(&["unload-module", id]);
    }
}

fn microphone() -> Result<String, String> {
    let default = pactl(&["get-default-source"]).unwrap_or_default();
    let usable = |s: &str| !s.is_empty() && !s.ends_with(".monitor") && s != SOURCE;
    if usable(&default) {
        return Ok(default);
    }
    pactl(&["list", "short", "sources"])?
        .lines()
        .filter_map(|l| l.split('\t').nth(1))
        .find(|s| usable(s))
        .map(String::from)
        .ok_or_else(|| "no-mic".into())
}

impl Audio {
    pub fn open() -> Result<Self, String> {
        clean_leftovers();
        let mic = microphone()?;
        // Se algo falhar no meio, o Drop desfaz o que já foi criado.
        let mut audio = Self { modules: Vec::new() };
        for args in [
            vec!["load-module", "module-null-sink", "sink_name=meeting_effects_mix",
                "sink_properties=device.description=Meeting-Effects-Mix"],
            vec!["load-module", "module-remap-source", "master=meeting_effects_mix.monitor",
                "source_name=meeting_effects_mic",
                "source_properties=device.description='Meeting\\ Effects\\ Mic'"],
            vec!["load-module", "module-loopback", &format!("source={mic}"),
                "sink=meeting_effects_mix", "latency_msec=30"],
        ] {
            audio.modules.push(pactl(&args)?);
        }
        Ok(audio)
    }

    pub fn alive(&self) -> bool {
        pactl(&["list", "short", "sources"]).is_ok_and(|l| l.contains(SOURCE))
    }

    pub fn play(&self, pcm: &[u8]) -> Result<(), String> {
        let mut child = Command::new("pacat")
            .args(["--playback", "--device", SINK, "--format=float32le", "--rate=48000", "--channels=1", "--latency-msec=40"])
            .stdin(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        let mut stdin = child.stdin.take().unwrap();
        let pcm = pcm.to_vec();
        std::thread::spawn(move || {
            let _ = stdin.write_all(&pcm);
            drop(stdin);
            let _ = child.wait();
        });
        Ok(())
    }
}

impl Drop for Audio {
    fn drop(&mut self) {
        for id in self.modules.iter().rev() {
            let _ = pactl(&["unload-module", id]);
        }
    }
}
