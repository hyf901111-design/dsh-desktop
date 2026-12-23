#!/bin/zsh
set -eu -o pipefail
B="${0:A:h}"
T="${B:h}"
cd "$T/../.."
zsh "$B/build.sh"
./node_modules/.bin/electron-builder --mac --arm64 --dir --projectDir "$B" --config "$B/package.cjs" --publish never --config.mac.notarize=false
APP="$T/maclab/mac-arm64/EWork Odyssey.app"
codesign --verify --deep --strict "$APP"
R="$APP/Contents/Resources"
for f in app/main.cjs app/page.js app/pre.cjs app/siren-reader-process.cjs runtime/node native/research-voice.node app/node_modules/onnxruntime-node/bin/napi-v6/darwin/arm64/onnxruntime_binding.node; do test -f "$R/$f"; done
echo 'Isolated signed EWork Odyssey voice acceptance build verified'
