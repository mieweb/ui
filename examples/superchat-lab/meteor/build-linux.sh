#!/bin/sh
# Produce a ready-to-run Meteor bundle without any external database.
set -eu
out=${1:?Pass a new output directory for the Linux x64 bundle}
mkdir "$out"
out=$(cd "$out" && pwd)
cd "$(dirname "$0")"
npm ci --ignore-scripts --no-audit --no-fund
meteor build "$out" --directory --server-only --architecture os.linux.x86_64
bundle="$out/bundle"
docker run --rm --platform linux/amd64 --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$bundle:/bundle" -w /bundle/programs/server node:26.13.0-trixie-slim \
  npm install --omit=dev --no-fund --no-audit
# Drop binaries for other platforms from this Linux x64 deployment artifact.
find "$bundle/programs/server/npm" -name 'uws_*.node' ! -name 'uws_linux_x64_*.node' -delete
printf 'Run node main.js in %s\n' "$bundle"
