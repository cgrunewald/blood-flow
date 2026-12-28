#!/bin/sh
# Builds the all-Blood example to examples/native/dist.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PATH="$HOME/.blood/bin:$PATH"
cd "$root/examples/native"
mkdir -p dist
blood build bf.demo --target wasm32-unknown-unknown --emit cdylib -o "$root/examples/native/dist/surface.wasm"
cp -R web/. dist/
