//! Câmera DirectShow (softcam). O instalador registra a DLL; aqui só mandamos os quadros.

use crate::{unmirrored_rows, HEIGHT, WIDTH};
use libloading::Library;
use std::ffi::c_void;

const CLSID_KEY: &str = r"CLSID\{7B1D5F0E-3C5A-4E0B-9A57-6D2F1C8E4B31}\InprocServer32";

pub struct Camera {
    lib: Library,
    handle: *mut c_void,
    bgr: Vec<u8>,
}
// O identificador só é usado sob o Mutex do app.
unsafe impl Send for Camera {}

impl Camera {
    pub fn open() -> Result<Self, String> {
        winreg::RegKey::predef(winreg::enums::HKEY_CLASSES_ROOT)
            .open_subkey(CLSID_KEY)
            .map_err(|_| "câmera virtual não registrada")?;
        let dir = std::env::current_exe().map_err(|e| e.to_string())?;
        let dll = dir.with_file_name("meeting-effects-camera.dll");
        unsafe {
            let lib = Library::new(&dll).map_err(|e| e.to_string())?;
            let create = lib
                .get::<unsafe extern "C" fn(i32, i32, f32) -> *mut c_void>(b"scCreateCamera\0")
                .map_err(|e| e.to_string())?;
            // 0 = sem ritmo próprio: cada quadro sai na hora.
            let handle = create(WIDTH as i32, HEIGHT as i32, 0.0);
            if handle.is_null() {
                return Err("a câmera virtual já está em uso".into());
            }
            Ok(Self { lib, handle, bgr: Vec::with_capacity(WIDTH * HEIGHT * 3) })
        }
    }

    pub fn alive(&self) -> bool {
        true
    }

    pub fn name(&self) -> String {
        "Meeting Effects Camera".into()
    }

    pub fn connected(&self) -> bool {
        unsafe {
            self.lib
                .get::<unsafe extern "C" fn(*mut c_void) -> bool>(b"scIsConnected\0")
                .is_ok_and(|f| f(self.handle))
        }
    }

    pub fn send(&mut self, rgba: &[u8]) -> Result<(), String> {
        self.bgr.clear();
        for row in unmirrored_rows(rgba) {
            for p in row {
                self.bgr.extend_from_slice(&[p[2], p[1], p[0]]);
            }
        }
        unsafe {
            let send = self
                .lib
                .get::<unsafe extern "C" fn(*mut c_void, *const u8)>(b"scSendFrame\0")
                .map_err(|e| e.to_string())?;
            send(self.handle, self.bgr.as_ptr());
        }
        Ok(())
    }
}

impl Drop for Camera {
    fn drop(&mut self) {
        unsafe {
            if let Ok(delete) = self.lib.get::<unsafe extern "C" fn(*mut c_void)>(b"scDeleteCamera\0") {
                delete(self.handle);
            }
        }
    }
}
