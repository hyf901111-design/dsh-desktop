#!/bin/zsh
# Stage a private, disposable measurement app. Never replace the shared client.
set -euo pipefail
umask 077
h="${0:A:h}"
cd "$h/../.."
[[ "$(uname -s)-$(uname -m)" == Darwin-arm64 ]] || { echo 'Requires Apple silicon macOS.' >&2; exit 1; }
T="${SIREN_ROUNDS_DIR:-$PWD/output/siren-random}"
T="${T:A}"
[[ "${T:h}" == "$PWD/output" && "${T:t}" == siren-* && ! -e "$T/bench" && ! -e "$T/maclab" && ! -e "$T/tools" ]] ||
  { echo 'Select a new SIREN_ROUNDS_DIR in output/siren-* for this revision.' >&2; exit 1; }
fileMode=false
if [[ $# == 1 && "${1:-}" == '--file' && "${T:t}" == siren-pcm-* ]]; then
  fileMode=true
elif [[ $# != 0 || "${T:t}" == siren-pcm-* ]]; then
  echo 'File diagnostics require --file and output/siren-pcm-*.' >&2
  exit 1
fi
git diff --quiet HEAD -- src packages scripts/macos test/fixtures package.json || {
  echo 'A revision for paired playback must identify the tested application sources.' >&2
  exit 1
}
mkdir -p "$T"/{bench,runs,tools}
cp "$h"/lab/{main.ts,page.ts,page.html,board.ts,grid.ts,ledger.ts,pre.cjs,build.sh,qa-build.sh,package.cjs,package.json,pcm-clock.ts,stream-trace.ts} "$T/bench"
if [[ "$fileMode" == true ]]; then
  mkdir "$T/diagnostics"
  touch "$T/bench/pcm.flag"
  node --input-type=module -e 'import {buildResearchVoice} from "./scripts/build-research-voice.mjs"; await buildResearchVoice({pcmLab:true,output:process.argv[1]})' "$T/tools/research-voice.node"
else
  xcrun swiftc "$h/lab/audioinfo.swift" -o "$T/tools/audioinfo"
  xcrun swiftc "$h/lab/listener.swift" -o "$T/tools/listener"
  xcrun clang++ -std=c++17 -O2 "$h/lab/feed.cpp" -framework AudioToolbox -framework AudioUnit -framework CoreAudio -framework CoreFoundation -o "$T/tools/feed"
  node scripts/build-research-voice.mjs --output "$T/tools/research-voice.node"
fi
zsh "$T/bench/qa-build.sh"
(cd "$T/maclab/mac-arm64/EWork Odyssey.app/Contents/Resources" && shasum -a 256 app/{main.cjs,page.js,pre.cjs,siren-reader-process.cjs} native/research-voice.node > "$T/program.sha256")
echo "Isolated measurement app prepared in $T"
