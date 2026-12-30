//! Windows e macOS só aceitam microfones virtuais com driver assinado. Neles, a voz e os sons
//! chegam à reunião pela janela do Meet do próprio app (ver app/src/meet-page.ts).

pub const MIC_NAME: &str = "";
pub struct Audio;

impl Audio {
    pub fn open() -> Result<Self, String> {
        Err("sem microfone virtual neste sistema".into())
    }
    pub fn alive(&self) -> bool {
        true
    }
    pub fn play(&self, _pcm: &[u8]) -> Result<(), String> {
        Ok(())
    }
}
