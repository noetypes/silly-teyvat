#!/bin/bash
# Install the extension into a live SillyTavern user folder.
# Run with --check first to review local edits and obsolete files (see DEVELOPMENT.md).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DST="${SILLY_TEYVAT_LIVE:-$HOME/Documents/ChatGPT/Test/SillyTavern/data/default-user/extensions/genshin-dialogue-ui}"
exec python3 "$ROOT/tools/sync-live.py" --live "$DST" "$@"
