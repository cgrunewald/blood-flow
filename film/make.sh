#!/bin/sh
# Rebuilds the film: film/make.sh <bloodshot checkout> [render|verify]
# The checkout must have been set up (./scripts/bloodshot setup; see its docs/setup.md). It needs ffmpeg and Chromium too.
# First blood-flow is recorded in a browser, then Bloodshot puts words and sound to it, in PARTS (8) at a time.
# Writes film/blood-flow-master.mp4, and blood-flow.mp4, a smaller copy for the web.
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd); shot=$(cd "$1" && pwd); what=${2:-render}; parts=${PARTS:-8}
PATH="$here/../.tools/node/bin:$here/../.tools/pnpm/node_modules/.bin:$PATH"
font=$shot/assets/fonts/noto-serif-display-condensed-semibold.ttf
[ -f "$font" ] || curl -fsSL -o "$font" https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSerifDisplay/hinted/ttf/NotoSerifDisplay-CondensedSemiBold.ttf
mkdir -p "$shot/src/examples/flagship/blood_flow" "$shot/target"
cp "$here/blood_flow/main.blood" "$shot/src/examples/flagship/blood_flow/"
(cd "$here/shots" && pnpm exec vite build --logLevel warn && node record.mjs "$shot/target/blood_flow_shots.mp4" "$shot/assets/fonts/ibm-plex-mono-400.ttf")
cd "$shot"
./scripts/bloodshot build blood_flow
./target/blood_flow --lint
[ "$what" = render ] || exit 0
dir=$(mktemp -d); trap 'rm -r "$dir"' EXIT
k=1; jobs=
while [ $k -le "$parts" ]; do
  ./target/blood_flow --render "$dir/$k.mp4" --backend ffmpeg --chunk "$k/$parts" --no-verify >"$dir/$k.log" 2>&1 & jobs="$jobs $!"
  echo "file '$k.mp4'" >>"$dir/list.txt"; k=$((k + 1))
done
for j in $jobs; do wait "$j" || { tail -n 5 "$dir"/*.log >&2; exit 1; }; done
./target/blood_flow --audio-out "$dir/sound.wav"
ffmpeg -v error -y -f concat -i "$dir/list.txt" -i "$dir/sound.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k "$here/blood-flow-master.mp4"
ffmpeg -v error -y -i "$here/blood-flow-master.mp4" -c:v libx264 -preset slow -crf 25 -maxrate 3M -bufsize 6M -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart "$here/blood-flow.mp4"
