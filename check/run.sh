#!/usr/bin/env bash
# Compile Midnight Blocks with Compact 0.36.1 and run its in-memory check.
#   bash check/run.sh          (COMPACTC: a compactc binary or "compact compile +0.36.1",
#                               default "compact compile +0.36.1"; SKIP_ZK=1 to skip the proving keys)
# The compiled contract goes to check/out (MBLK_BUILD to put it elsewhere).
set -euo pipefail
cd "$(dirname "$0")"
read -r -a C <<< "${COMPACTC:-compact compile +0.36.1}"
v="$("${C[@]}" --version)"; echo "compiler: $v"
echo "$v" | grep -q '0\.36\.1' || { echo "needs Compact 0.36.1" >&2; exit 1; }
OUT="${MBLK_BUILD:-out}"
rm -rf "$OUT"
start=$(date +%s)
"${C[@]}" ${SKIP_ZK:+--skip-zk} ../src/midnight-blocks.compact "$OUT"
echo "compiled in $(( $(date +%s) - start )) s"
if [ -d "$OUT/keys" ]; then
  echo "== circuit sizes (prover key, verifier key)"
  for f in "$OUT"/keys/*.prover; do
    c=$(basename "$f" .prover)
    printf '%-12s prover %9s  verifier %6s\n' "$c" "$(stat -c %s "$f")" "$(stat -c %s "$OUT/keys/$c.verifier")"
  done
fi
[ -d ../node_modules/@midnight-ntwrk/compact-runtime ] || { echo "run npm ci first" >&2; exit 1; }
MBLK_BUILD="$(cd "$OUT" && pwd)" node check.mjs
