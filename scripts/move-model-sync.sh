#!/usr/bin/env bash
# The move model from Zwift Ladder Buddy's export (its T-73, ml/move_export.py) into Wattson:
#   model.json        → src/kernel/moves/model.json (committed: weights and thresholds, no rider data)
#   fixtures/<e>.json → test/moves/<e>.json, with the race's share as test/moves/<e>.zra when Ladder
#                       Buddy has it (gitignored: other riders' data), for test/move-parity.test.ts
# Ladder Buddy is only read.
#   scripts/move-model-sync.sh [../zwiftLadderBuddy] [export version]   (default: the newest export)
set -euo pipefail
LB="${1:-../zwiftLadderBuddy}"
EXPORT="$LB/data/ladder/ml/moves/export"
VERSION="${2:-$(ls -t "$EXPORT" | head -1)}"
SRC="$EXPORT/$VERSION"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[[ -f "$SRC/model.json" ]] || { echo "no model.json in $SRC" >&2; exit 1; }
cp "$SRC/model.json" "$HERE/src/kernel/moves/model.json"
mkdir -p "$HERE/test/moves"
rm -f "$HERE"/test/moves/*.json "$HERE"/test/moves/*.zra
for f in "$SRC"/fixtures/*.json; do
  e="$(basename "$f" .json)"
  cp "$f" "$HERE/test/moves/$e.json"
  name="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1])).get('name', ''))" "$LB/data/ladder/ml/sim-spike/$e.json" 2>/dev/null || true)"
  for z in "$LB/data/ladder/shares/replay-gist-$name.zra" "$LB/data/ladder/shares-crawled/$e.zra"; do
    if [[ -n "$name" || "$z" == *shares-crawled* ]] && [[ -f "$z" ]]; then cp "$z" "$HERE/test/moves/$e.zra"; break; fi
  done
done
echo "$VERSION → src/kernel/moves/model.json; fixtures: $(ls "$HERE"/test/moves/*.json | wc -l | tr -d ' '), shares: $(ls "$HERE"/test/moves/*.zra 2>/dev/null | wc -l | tr -d ' ')"
