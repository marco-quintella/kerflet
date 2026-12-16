#!/usr/bin/env bash
# Run TLC on the Kerflet client queue/transaction safety model.
#
# Works on Linux CI (java on PATH) and on Windows git-bash, where Java lives
# in $HOME/.tools/jre21/bin/java.exe. Native Windows programs (java, curl)
# need native paths for the jar, config and metadir; bash paths are converted
# with `pwd -W`.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
TLA_DIR="$ROOT_DIR/formal/tla"
TOOLS_DIR="$TLA_DIR/.tools"
JAR="$TOOLS_DIR/tla2tools.jar"
OUT_DIR="$TLA_DIR/.out"
METADIR="$OUT_DIR/tlc"
LOG="$OUT_DIR/tlc.log"

# Pinned TLA+ tools release. Use the immutable v1.7.4 asset: the v1.8.0 and
# rolling release assets are rebuilt in place, so their bytes change over time
# and a pinned sha256 would fail on the next download.
TLA_JAR_URL="https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar"
TLA_JAR_SHA256="936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"

# Native path for the directory holding the spec. On git-bash `pwd -W` gives
# C:/Users/...; on Linux `pwd -W` fails and plain `pwd` is already native.
cd "$TLA_DIR"
if TLA_DIR_NATIVE="$(pwd -W 2>/dev/null)"; then
    :
else
    TLA_DIR_NATIVE="$(pwd)"
fi
JAR_NATIVE="$TLA_DIR_NATIVE/.tools/tla2tools.jar"
METADIR_NATIVE="$TLA_DIR_NATIVE/.out/tlc"

find_java() {
    local candidate
    if [ -n "${JAVA_HOME:-}" ]; then
        candidate="${JAVA_HOME//\\//}"
        if [ -x "$candidate/bin/java" ]; then
            printf '%s\n' "$candidate/bin/java"
            return 0
        fi
        if [ -x "$candidate/bin/java.exe" ]; then
            printf '%s\n' "$candidate/bin/java.exe"
            return 0
        fi
    fi
    if candidate="$(command -v java 2>/dev/null)" && [ -n "$candidate" ]; then
        printf '%s\n' "$candidate"
        return 0
    fi
    if [ -x "$HOME/.tools/jre21/bin/java.exe" ]; then
        printf '%s\n' "$HOME/.tools/jre21/bin/java.exe"
        return 0
    fi
    return 1
}

sha256_of() {
    sha256sum "$1" | awk '{print $1}'
}

ensure_jar() {
    if [ -f "$JAR" ]; then
        if [ "$(sha256_of "$JAR")" = "$TLA_JAR_SHA256" ]; then
            return 0
        fi
        echo "formal-tla: $JAR does not match the pinned sha256, re-downloading" >&2
    fi
    mkdir -p "$TOOLS_DIR"
    local tmp_native="$JAR_NATIVE.tmp"
    local tmp="$JAR.tmp"
    echo "formal-tla: downloading $TLA_JAR_URL" >&2
    # curl is a native Windows program on git-bash, so pass it a native path.
    curl -fsSL --retry 3 -o "$tmp_native" "$TLA_JAR_URL"
    local actual
    actual="$(sha256_of "$tmp")"
    if [ "$actual" != "$TLA_JAR_SHA256" ]; then
        rm -f "$tmp"
        echo "formal-tla: sha256 mismatch for tla2tools.jar" >&2
        echo "  expected $TLA_JAR_SHA256" >&2
        echo "  actual   $actual" >&2
        return 1
    fi
    mv "$tmp" "$JAR"
}

JAVA_BIN="$(find_java)" || {
    echo "formal-tla: no Java found" >&2
    echo "  set JAVA_HOME, put java on PATH, or install a JRE at \$HOME/.tools/jre21" >&2
    exit 1
}

ensure_jar

rm -rf "$METADIR"
mkdir -p "$METADIR"

set +e
"$JAVA_BIN" -XX:+UseParallelGC -cp "$JAR_NATIVE" tlc2.TLC \
    -metadir "$METADIR_NATIVE" \
    -config KerfletClient.cfg \
    -workers 1 \
    KerfletClient.tla 2>&1 | tee "$LOG"
tlc_status="${PIPESTATUS[0]}"
set -e

if [ "$tlc_status" -ne 0 ]; then
    echo "formal-tla: TLC exited with status $tlc_status" >&2
    exit 1
fi
if ! grep -q "Model checking completed. No error has been found" "$LOG"; then
    echo "formal-tla: TLC did not report a clean run" >&2
    exit 1
fi
