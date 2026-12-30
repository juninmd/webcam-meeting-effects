//! O macOS só aceita câmeras virtuais assinadas por um desenvolvedor pago da Apple. Por isso
//! usamos a do OBS: depois de ativada uma vez, este app manda os quadros direto, com o OBS fechado.

use crate::{unmirrored_rows, HEIGHT, WIDTH};

extern "C" {
    fn me_sink_open() -> i32;
    fn me_sink_alive() -> bool;
    fn me_sink_send(bgra: *const u8, width: usize, height: usize) -> i32;
    fn me_sink_close();
}

pub struct Camera {
    bgra: Vec<u8>,
}

impl Camera {
    pub fn open() -> Result<Self, String> {
        match unsafe { me_sink_open() } {
            0 => Ok(Self { bgra: Vec::with_capacity(WIDTH * HEIGHT * 4) }),
            code => Err(format!("câmera virtual do OBS não encontrada ({code})")),
        }
    }

    pub fn alive(&self) -> bool {
        unsafe { me_sink_alive() }
    }

    pub fn name(&self) -> String {
        "OBS Virtual Camera".into()
    }

    pub fn connected(&self) -> bool {
        true
    }

    pub fn send(&mut self, rgba: &[u8]) -> Result<(), String> {
        self.bgra.clear();
        for row in unmirrored_rows(rgba) {
            for p in row {
                self.bgra.extend_from_slice(&[p[2], p[1], p[0], 255]);
            }
        }
        match unsafe { me_sink_send(self.bgra.as_ptr(), WIDTH, HEIGHT) } {
            0 => Ok(()),
            code => Err(format!("a câmera do OBS recusou o quadro ({code})")),
        }
    }
}

impl Drop for Camera {
    fn drop(&mut self) {
        unsafe { me_sink_close() }
    }
}
