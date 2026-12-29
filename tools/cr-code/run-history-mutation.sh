#!/usr/bin/env bash
set -euo pipefail
KIT=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$KIT/../.." && pwd)
RUN=$(mktemp -d)
trap 'rm -rf -- "$RUN"' EXIT
mkdir -p "$RUN/src" "$RUN/tests" "$RUN/home"
SOURCE="$ROOT/src/app/features/matches/utils/match-history-insights.util"
cp "$SOURCE.ts" "$RUN/src/"
cp "$SOURCE.spec.ts" "$RUN/tests/"
# Adjust the test import for the disposable source-copy location.
sed -i "s|'./match-history-insights.util'|'../src/match-history-insights.util.ts'|" "$RUN/tests/match-history-insights.util.spec.ts"
cp "$KIT/history-mutation/contract.test.ts" "$RUN/tests/"
cp "$KIT/history-mutation/test.sh" "$RUN/"
printf '{"name":"atleta-history-contract","private":true,"type":"module"}\n' > "$RUN/package.json"
printf 'CR-CODE-01 disposable checkout\n' > "$RUN/.cr-code-disposable"
export HOME="$RUN/home"
"$KIT/.venv/bin/python" "$KIT/quality_gate.py" --root "$RUN" --source-root src --adapter test.sh --timeout 100 --output "${1:?output path required}"
