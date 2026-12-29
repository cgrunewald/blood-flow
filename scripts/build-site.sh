#!/bin/sh
# Builds the website to site/dist: the film, and the gallery's demos running live. Needs packages/core/core.wasm (pnpm build:wasm).
# With --publish it also goes to the gh-pages branch, which GitHub Pages serves at https://cgrunewald.github.io/blood-flow/.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
out="$root/site/dist"
[ -f "$root/packages/core/core.wasm" ] || { echo "packages/core/core.wasm is missing: run pnpm build:wasm" >&2; exit 1; }
cd "$root"
rm -rf "$out"
pnpm --filter gallery exec vite build --base ./ --outDir "$out/demos"
cp site/index.html film/blood-flow.mp4 docs/blood-flow.svg docs/film.png "$out/"
for name in body shader tidy galaxy; do cp "docs/$name.webp" "$out/"; done
for name in cloud schema olympus cat; do cp "docs/$name.png" "$out/"; done
touch "$out/.nojekyll"
[ "${1:-}" = --publish ] || exit 0
# One commit without a past, so that old builds don't pile up in the repository.
index=$(mktemp -u)
export GIT_INDEX_FILE="$index"
git --work-tree="$out" add -A -f .
commit=$(git commit-tree "$(git write-tree)" -m "The website, built from $(git rev-parse --short HEAD)")
rm -f "$index"
git push --force origin "$commit:refs/heads/gh-pages"
