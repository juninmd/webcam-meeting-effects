fn main() {
    #[cfg(target_os = "macos")]
    {
        println!("cargo:rerun-if-changed=macos/obs_sink.m");
        cc::Build::new().file("macos/obs_sink.m").flag("-fobjc-arc").compile("obs_sink");
        for f in ["Foundation", "CoreMediaIO", "CoreMedia", "CoreVideo", "Accelerate"] {
            println!("cargo:rustc-link-lib=framework={f}");
        }
    }
    tauri_build::build()
}
