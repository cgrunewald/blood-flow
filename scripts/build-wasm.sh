#!/bin/sh
# Builds the Blood core to packages/core/core.wasm.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PATH="$HOME/.blood/bin:$PATH"
cd "$root/core"
blood check .
blood build bs.root --target wasm32-unknown-unknown --emit cdylib -o "$root/packages/core/core.wasm"
