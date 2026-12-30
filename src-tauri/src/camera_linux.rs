//! Câmera do kernel (v4l2loopback): escrever quadros YUYV no dispositivo basta.

use crate::{unmirrored_rows, HEIGHT, WIDTH};
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::os::fd::AsRawFd;
use std::os::unix::fs::OpenOptionsExt;

const LABEL: &str = "Meeting Effects Camera";
const VIDIOC_S_FMT: libc::c_ulong = 0xC0D0_5605;
const V4L2_BUF_TYPE_VIDEO_OUTPUT: u32 = 2;
const V4L2_FIELD_NONE: u32 = 1;
const V4L2_COLORSPACE_SRGB: u32 = 8;

/// `struct v4l2_format` com `v4l2_pix_format` dentro da união (208 bytes em 64 bits).
#[repr(C, align(8))]
struct Format {
    kind: u32,
    _pad: u32,
    width: u32,
    height: u32,
    pixelformat: u32,
    field: u32,
    bytesperline: u32,
    sizeimage: u32,
    colorspace: u32,
    rest: [u32; 43],
}

pub struct Camera {
    file: File,
    name: String,
    yuyv: Vec<u8>,
    failed: bool,
}

/// A nossa câmera, se existir; senão, outra v4l2loopback já criada (a do OBS, por exemplo).
fn find_device() -> Option<(String, String)> {
    let mut found = None;
    for entry in std::fs::read_dir("/sys/devices/virtual/video4linux").ok()?.flatten() {
        let node = format!("/dev/{}", entry.file_name().to_string_lossy());
        let name = std::fs::read_to_string(entry.path().join("name")).unwrap_or_default().trim().to_string();
        if name == LABEL {
            return Some((node, name));
        }
        if name.contains("OBS") || name.contains("Dummy video device") {
            found = Some((node, name));
        }
    }
    found
}

impl Camera {
    pub fn open() -> Result<Self, String> {
        let (node, name) = find_device().ok_or("módulo v4l2loopback não carregado")?;
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .custom_flags(libc::O_NONBLOCK)
            .open(&node)
            .map_err(|e| format!("{node}: {e}"))?;
        let mut format = Format {
            kind: V4L2_BUF_TYPE_VIDEO_OUTPUT,
            _pad: 0,
            width: WIDTH as u32,
            height: HEIGHT as u32,
            pixelformat: u32::from_le_bytes(*b"YUYV"),
            field: V4L2_FIELD_NONE,
            bytesperline: (WIDTH * 2) as u32,
            sizeimage: (WIDTH * HEIGHT * 2) as u32,
            colorspace: V4L2_COLORSPACE_SRGB,
            rest: [0; 43],
        };
        const { assert!(std::mem::size_of::<Format>() == 208) };
        if unsafe { libc::ioctl(file.as_raw_fd(), VIDIOC_S_FMT as _, &mut format) } < 0 {
            return Err(format!("{node}: {}", std::io::Error::last_os_error()));
        }
        Ok(Self { file, name, yuyv: Vec::with_capacity(WIDTH * HEIGHT * 2), failed: false })
    }

    pub fn alive(&self) -> bool {
        !self.failed
    }

    pub fn name(&self) -> String {
        self.name.clone()
    }

    /// O dispositivo só aparece como câmera para os programas enquanto recebe quadros.
    pub fn connected(&self) -> bool {
        true
    }

    pub fn send(&mut self, rgba: &[u8]) -> Result<(), String> {
        self.yuyv.clear();
        for row in unmirrored_rows(rgba) {
            let mut row = row;
            while let (Some(a), Some(b)) = (row.next(), row.next()) {
                self.yuyv.extend_from_slice(&yuyv(a, b));
            }
        }
        match self.file.write_all(&self.yuyv) {
            Err(e) if e.kind() != std::io::ErrorKind::WouldBlock => {
                self.failed = true;
                Err(e.to_string())
            }
            _ => Ok(()),
        }
    }
}

/// Dois pixels RGB em YUYV (BT.601, faixa limitada).
fn yuyv(a: &[u8], b: &[u8]) -> [u8; 4] {
    let luma = |p: &[u8]| {
        ((66 * p[0] as i32 + 129 * p[1] as i32 + 25 * p[2] as i32 + 128) >> 8) as u8 + 16
    };
    let avg = |i: usize| (a[i] as i32 + b[i] as i32) / 2;
    let (r, g, bl) = (avg(0), avg(1), avg(2));
    let u = ((-38 * r - 74 * g + 112 * bl + 128) >> 8) + 128;
    let v = ((112 * r - 94 * g - 18 * bl + 128) >> 8) + 128;
    [luma(a), u as u8, luma(b), v as u8]
}

#[cfg(test)]
mod tests {
    use super::yuyv;

    #[test]
    fn known_colors() {
        assert_eq!(yuyv(&[0, 0, 0, 255], &[255, 255, 255, 255]), [16, 128, 235, 128]);
        let [y, u, _, v] = yuyv(&[255, 0, 0, 255], &[255, 0, 0, 255]);
        assert_eq!((y, u, v), (82, 90, 240));
    }
}
