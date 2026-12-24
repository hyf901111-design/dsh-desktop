#!/bin/zsh
set -e
T="${0:A:h:h}"
B="${0:A:h}"
cd "$T/../.."
fileMode=false
if [[ -f "$B/pcm.flag" ]]; then
  [[ "${T:t}" == siren-pcm-* ]] || exit 1
  fileMode=true
fi
./node_modules/.bin/esbuild "$B/page.ts" --platform=browser --format=iife --bundle --define:process.env.NODE_ENV='"production"' --loader:.svg=dataurl --loader:.png=dataurl --loader:.css=text --outfile="$B/page.js"
./node_modules/.bin/esbuild "$B/main.ts" --platform=node --format=cjs --bundle --target=node22 --external:electron --define:__QA_DIR__="\"$T\"" --define:__PCM_LAB__="$fileMode" --define:__REV__="\"$(git rev-parse --short HEAD)\"" --outfile="$B/main.cjs"
./node_modules/.bin/esbuild src/main/state/siren-reader-process.ts --bundle --platform=node --target=node22 --format=cjs --external:onnxruntime-node --outfile="$B/siren-reader-process.cjs"
