//! No Windows, a página toca direto no cabo virtual (WebView2 permite escolher a saída).

pub const MIC_NAME: &str = "CABLE Output";
pub struct Audio;

impl Audio {
    pub fn open() -> Result<Self, String> {
        Err("tratado pela página".into())
    }
    pub fn alive(&self) -> bool {
        true
    }
    pub fn play(&self, _pcm: &[u8]) -> Result<(), String> {
        Ok(())
    }
}
