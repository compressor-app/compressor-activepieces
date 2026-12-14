#!/usr/bin/env bash
#
# Builds, checks and packs the piece.
#
# A piece is built inside the Activepieces repository: the libraries it needs
# (@activepieces/pieces-framework and friends) are not on npm, they are bundled
# into the piece. This script checks out Activepieces at the commit named in
# .activepieces-ref, copies the piece into it and runs the command there.
#
#   scripts/piece.sh build   compile
#   scripts/piece.sh lint    lint with the rules of Activepieces
#   scripts/piece.sh test    unit tests (set COMPRESSOR_API_KEY to also run the live ones)
#   scripts/piece.sh pack    bundle into dist/*.tgz, the file that is published
#   scripts/piece.sh i18n    regenerate src/i18n/translation.json
#
# The checkout is kept in ~/.cache/compressor-activepieces, outside this
# repository: inside it, the test runner would read this folder's tsconfig.json
# as the one of the whole workspace. ACTIVEPIECES_DIR points at another checkout.
# Needs git, Node.js and Bun (the version in the packageManager field of Activepieces).

set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
ref="$(tr -d '[:space:]' < "$root/.activepieces-ref")"
workspace="${ACTIVEPIECES_DIR:-$HOME/.cache/compressor-activepieces/$ref}"
name="@compressor-app/piece-compressor"
folder="packages/pieces/community/compressor"
command="${1:-}"

if [ ! -d "$workspace/.git" ]; then
  mkdir -p "$workspace"
  git init --quiet "$workspace"
  git -C "$workspace" remote add origin https://github.com/activepieces/activepieces.git
  git -C "$workspace" fetch --quiet --depth 1 origin "$ref"
  git -C "$workspace" checkout --quiet FETCH_HEAD
fi

mkdir -p "$workspace/$folder"
rsync -a --delete \
  --exclude .git --exclude .github --exclude .activepieces --exclude node_modules \
  --exclude dist --exclude scripts --exclude .turbo \
  "$root/" "$workspace/$folder/"

node - "$workspace/tsconfig.base.json" "$name" "$folder/src/index.ts" <<'JS'
const fs = require('fs');
const [file, name, entry] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(file, 'utf8'));

if (!config.compilerOptions.paths[name]) {
  config.compilerOptions.paths[name] = [entry];
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
}
JS

cd "$workspace"
bun install --filter "$name" --filter activepieces --filter @activepieces/cli > /dev/null
export PATH="$workspace/node_modules/.bin:$PATH" TURBO_TELEMETRY_DISABLED=1

cli() {
  ts-node -r tsconfig-paths/register --project packages/cli/tsconfig.json packages/cli/src/index.ts pieces "$@"
}

case "$command" in
  build)
    turbo run build --filter="$name"
    ;;
  lint)
    turbo run lint --filter="$name"
    ;;
  test)
    turbo run build --filter="$name^..."
    (cd "$folder" && VITE_CONFIG_NATIVE_IGNORE_WARNING=true vitest run)
    ;;
  pack)
    cli build compressor
    rm -rf "$root/dist" "$folder"/dist/*.tgz
    mkdir -p "$root/dist"
    cp "$root/README.md" "$root/LICENSE" "$folder/dist/"
    (cd "$folder/dist" && npm pack --silent --pack-destination "$root/dist" > /dev/null)
    ls -l "$root/dist"
    ;;
  i18n)
    cli generate-translation-file compressor
    cp "$folder/src/i18n/translation.json" "$root/src/i18n/translation.json"
    ;;
  *)
    echo "Usage: scripts/piece.sh build|lint|test|pack|i18n" >&2
    exit 64
    ;;
esac
