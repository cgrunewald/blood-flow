#!/bin/sh
# Builds the npm packages to dist/npm and tries them in a new app: scripts/publish-npm.sh 0.1.0
# With --publish it also puts them on npm, under the grunewaldlabs organisation. It asks you to log in if you haven't.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PATH="$root/.tools/node/bin:$root/.tools/pnpm/node_modules/.bin:$PATH"
cd "$root"
exec node scripts/publish-npm.mjs "$@"
