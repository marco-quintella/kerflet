#!/usr/bin/env bash
# Remove one project directory created by new-project.sh. Never touches artifacts/.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
WORK_ROOT="$ROOT/examples/todo-sqlite/data"
TARGET="${1:-}"
if [ -z "$TARGET" ]; then
    echo "usage: cleanup.sh <project-dir>" >&2
    exit 2
fi
if [ ! -d "$TARGET" ]; then
    echo "cleanup: $TARGET does not exist" >&2
    exit 0
fi
TARGET_REAL="$(cd "$TARGET" && pwd)"
case "$TARGET_REAL" in
    "$WORK_ROOT"/*) rm -rf "$TARGET_REAL"; echo "cleanup: removed $TARGET_REAL" ;;
    *) echo "cleanup: refusing to remove $TARGET_REAL (outside $WORK_ROOT)" >&2; exit 2 ;;
esac
