#!/usr/bin/env bash
set -euo pipefail
KIT=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$KIT/../.." && pwd)
RUN=$(mktemp -d)
trap 'rm -rf -- "$RUN"' EXIT
mkdir -p "$RUN/src" "$RUN/tests" "$RUN/home"
cp "$ROOT/src/app/features/dashboard/utils/position-level.util.ts" "$RUN/src/"
cp "$KIT/mutation/position.test.ts" "$RUN/tests/"
cp "$KIT/mutation/test.sh" "$KIT/mutation/package.json" "$RUN/"
printf 'CR-CODE-01 disposable checkout\n' > "$RUN/.cr-code-disposable"
export HOME="$RUN/home"
"$KIT/.venv/bin/python" "$KIT/quality_gate.py" --root "$RUN" --source-root src --adapter test.sh --timeout 100 --output "${1:?output path required}"
