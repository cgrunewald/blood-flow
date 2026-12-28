#!/bin/sh
# Rebuilds the film: film/make.sh <bloodshot checkout> [render|verify|build]
# The checkout must have been set up (./scripts/bloodshot setup; see its docs/setup.md). Writes film/blood-flow-master.mp4; blood-flow.mp4 is a smaller copy.
set -e
here=$(cd "$(dirname "$0")" && pwd); shot=$(cd "$1" && pwd); what=${2:-render}
font=$shot/assets/fonts/noto-serif-display-condensed-semibold.ttf
[ -f "$font" ] || curl -fsSL -o "$font" https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSerifDisplay/hinted/ttf/NotoSerifDisplay-CondensedSemiBold.ttf
mkdir -p "$shot/src/examples/flagship/blood_flow"
cp "$here"/blood_flow/*.blood "$shot/src/examples/flagship/blood_flow/"
cd "$shot"
if [ "$what" = render ]; then ./scripts/bloodshot render blood_flow "$here/blood-flow-master.mp4" --backend ffmpeg
else ./scripts/bloodshot "$what" blood_flow; fi
