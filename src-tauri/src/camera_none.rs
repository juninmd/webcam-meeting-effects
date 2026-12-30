//! O macOS só aceita câmeras virtuais assinadas por uma conta paga de desenvolvedor da Apple.
//! Nele, a imagem chega à reunião pela janela do Meet do próprio app.

pub struct Camera;

impl Camera {
    pub fn open() -> Result<Self, String> {
        Err("sem câmera virtual neste sistema".into())
    }
    pub fn alive(&self) -> bool {
        true
    }
    pub fn name(&self) -> String {
        String::new()
    }
    pub fn connected(&self) -> bool {
        false
    }
    pub fn send(&mut self, _rgba: &[u8]) -> Result<(), String> {
        Ok(())
    }
}
