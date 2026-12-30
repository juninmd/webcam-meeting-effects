//! Mistura o microfone com os efeitos e toca tudo no BlackHole, que a reunião usa como microfone.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};

pub const MIC_NAME: &str = "BlackHole 2ch";
const RATE: f64 = 48_000.0; // taxa em que os efeitos chegam

/// Fila de amostras mono lida em outra taxa, com interpolação linear.
struct Feed {
    samples: VecDeque<f32>,
    step: f64,
    at: f64,
}

impl Feed {
    fn new(from: f64, to: f64) -> Self {
        Self { samples: VecDeque::new(), step: from / to, at: 0.0 }
    }
    fn next(&mut self) -> f32 {
        while self.at >= 1.0 && !self.samples.is_empty() {
            self.samples.pop_front();
            self.at -= 1.0;
        }
        let Some(&a) = self.samples.front() else {
            self.at = 0.0;
            return 0.0;
        };
        let b = self.samples.get(1).copied().unwrap_or(a);
        let out = a + (b - a) * self.at as f32;
        self.at += self.step;
        out
    }
}

pub struct Audio {
    effects: Arc<Mutex<Feed>>,
    failed: Arc<AtomicBool>,
    _stop: mpsc::Sender<()>,
}

fn blackhole(host: &cpal::Host) -> Option<cpal::Device> {
    host.output_devices().ok()?.find(|d| d.name().is_ok_and(|n| n.starts_with("BlackHole")))
}

fn microphone(host: &cpal::Host) -> Option<cpal::Device> {
    let real = |d: &cpal::Device| d.name().is_ok_and(|n| !n.starts_with("BlackHole"));
    host.default_input_device().filter(real).or_else(|| host.input_devices().ok()?.find(real))
}

fn start(effects: &Arc<Mutex<Feed>>, failed: &Arc<AtomicBool>) -> Result<(cpal::Stream, cpal::Stream), String> {
    let text = |e: &dyn std::fmt::Display| e.to_string();
    let host = cpal::default_host();
    let out = blackhole(&host).ok_or("no-cable")?;
    let mic = microphone(&host).ok_or("no-mic")?;
    let out_config = out.default_output_config().map_err(|e| text(&e))?.config();
    let mic_config = mic.default_input_config().map_err(|e| text(&e))?.config();
    let (out_rate, mic_rate) = (out_config.sample_rate.0 as f64, mic_config.sample_rate.0 as f64);
    *effects.lock().unwrap() = Feed::new(RATE, out_rate);

    let voice = Arc::new(Mutex::new(Feed::new(mic_rate, out_rate)));
    let limit = (mic_rate * 0.15) as usize; // no máximo 150 ms de atraso acumulado
    let (writer, channels) = (voice.clone(), mic_config.channels as usize);
    let flag = failed.clone();
    let input = mic
        .build_input_stream(
            &mic_config,
            move |data: &[f32], _: &_| {
                let mut v = writer.lock().unwrap();
                v.samples.extend(data.chunks(channels).map(|c| c.iter().sum::<f32>() / channels as f32));
                let extra = v.samples.len().saturating_sub(limit);
                v.samples.drain(..extra);
            },
            move |_| flag.store(true, Ordering::Relaxed),
            None,
        )
        .map_err(|e| text(&e))?;
    let (effects, channels, flag) = (effects.clone(), out_config.channels as usize, failed.clone());
    let output = out
        .build_output_stream(
            &out_config,
            move |data: &mut [f32], _: &_| {
                let (mut v, mut e) = (voice.lock().unwrap(), effects.lock().unwrap());
                for frame in data.chunks_mut(channels) {
                    frame.fill((v.next() + e.next()).clamp(-1.0, 1.0));
                }
            },
            move |_| flag.store(true, Ordering::Relaxed),
            None,
        )
        .map_err(|e| text(&e))?;
    input.play().map_err(|e| text(&e))?;
    output.play().map_err(|e| text(&e))?;
    Ok((input, output))
}

impl Audio {
    pub fn open() -> Result<Self, String> {
        let effects = Arc::new(Mutex::new(Feed::new(RATE, RATE)));
        let failed = Arc::new(AtomicBool::new(false));
        let (ready, started) = mpsc::channel();
        let (stop, stopped) = mpsc::channel::<()>();
        let (e, f) = (effects.clone(), failed.clone());
        // Os streams do CoreAudio não podem trocar de thread: vivem nesta até o app fechar.
        std::thread::spawn(move || match start(&e, &f) {
            Ok(_streams) => {
                let _ = ready.send(Ok(()));
                let _ = stopped.recv();
            }
            Err(error) => {
                let _ = ready.send(Err(error));
            }
        });
        started.recv().map_err(|e| e.to_string())??;
        Ok(Self { effects, failed, _stop: stop })
    }

    pub fn alive(&self) -> bool {
        !self.failed.load(Ordering::Relaxed)
    }

    pub fn play(&self, pcm: &[u8]) -> Result<(), String> {
        let samples = pcm.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]));
        let mut feed = self.effects.lock().unwrap();
        feed.samples.clear();
        feed.samples.extend(samples);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::Feed;

    #[test]
    fn resamples_and_ends_in_silence() {
        let mut f = Feed::new(24_000.0, 48_000.0);
        f.samples.extend([0.0, 1.0]);
        let got: Vec<f32> = (0..5).map(|_| f.next()).collect();
        assert_eq!(got, [0.0, 0.5, 1.0, 1.0, 0.0]);
    }
}
