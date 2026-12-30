#!/bin/bash
# Compila a câmera virtual do Windows a partir do softcam (MIT), com nome e identificadores próprios,
# para conviver com outros programas que também usem o softcam. Requer o Visual Studio com C++.
set -euo pipefail
COMMIT=35349254167528884873e41c0b7e6b1939c74d26
OUT="$PWD/src-tauri/vendor"
SRC="$(mktemp -d)"
git -C "$SRC" init -q
git -C "$SRC" fetch -q --depth 1 https://github.com/tshino/softcam "$COMMIT"
git -C "$SRC" checkout -q FETCH_HEAD
cd "$SRC"
sed -i 's/L"DirectShow Softcam"/L"Meeting Effects Camera"/
  s/{AEF3B972-5FA5-4647-9571-358EB472BC9E}/{7B1D5F0E-3C5A-4E0B-9A57-6D2F1C8E4B31}/
  s/0xaef3b972, 0x5fa5, 0x4647, 0x95, 0x71, 0x35, 0x8e, 0xb4, 0x72, 0xbc, 0x9e/0x7b1d5f0e, 0x3c5a, 0x4e0b, 0x9a, 0x57, 0x6d, 0x2f, 0x1c, 0x8e, 0x4b, 0x31/' src/softcam/softcam.cpp
sed -i 's#"DirectShow Softcam/#"Meeting Effects Camera/#' src/softcamcore/FrameBuffer.cpp
grep -q '0x7b1d5f0e' src/softcam/softcam.cpp
grep -q 'L"Meeting Effects Camera"' src/softcam/softcam.cpp
grep -q '"Meeting Effects Camera/SharedMemory"' src/softcamcore/FrameBuffer.cpp
# -MT: a DLL carrega dentro do navegador, sem depender do Visual C++ instalado.
export _CL_=-MT MSYS2_ARG_CONV_EXCL='*'
VSWHERE="/c/Program Files (x86)/Microsoft Visual Studio/Installer/vswhere.exe"
MSBUILD="$("$VSWHERE" -latest -products '*' -requires Microsoft.Component.MSBuild -find 'MSBuild\**\Bin\MSBuild.exe' | head -1 | tr -d '\r')"
"$(cygpath -u "$MSBUILD")" softcam.sln /m /v:minimal /t:softcam /p:Configuration=Release /p:Platform=x64
mkdir -p "$OUT"
cp dist/bin/x64/softcam.dll "$OUT/meeting-effects-camera.dll"
