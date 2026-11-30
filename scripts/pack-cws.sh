#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT_DIR/extension/manifest.json').version")"
OUT_DIR="$ROOT_DIR/dist"
ZIP_PATH="$OUT_DIR/PaperKit-${VERSION}-cws-upload.zip"

mkdir -p "$OUT_DIR"
rm -f "$ZIP_PATH"

(
  cd "$ROOT_DIR/extension"
  zip -r -FS "$ZIP_PATH" . -x "*.DS_Store" -x "__MACOSX/*"
)

echo "✅ Packaged extension ($VERSION) -> $ZIP_PATH"
