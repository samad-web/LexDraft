#!/bin/bash
# Adds the ship commands to the server's deploy script. Run once as root on the
# VPS. Keeps a copy of the old script, and puts it back if the new one is broken.
#   bash install-ship.sh <difai-ship.block.sh> [target script]
set -euo pipefail
BLOCK=$1; T=${2:-/usr/local/bin/difai-deploy}
[ -s "$BLOCK" ] && [ -s "$T" ] || { echo "STOP: file missing"; exit 1; }
grep -q '^dirty()' "$T" && grep -q '^log()' "$T" && grep -q '^COMPOSE=' "$T" || { echo "STOP: this is not the script I expected; nothing changed"; exit 1; }
[ "$(grep -c '^  \*) echo "usage' "$T")" = 1 ] || { echo "STOP: this is not the script I expected; nothing changed"; exit 1; }
NEW=$(mktemp)
# drop an earlier ship block, then insert the new one before the last case
awk -v b="$BLOCK" '
  /^  ship\|ship-api\|ship-api-migrate\)$/ {skip=1}
  !skip && /^  \*\) echo "usage/ {while ((getline l < b) > 0) print l; sub(/usage: /, "usage: ship deploy/<branch> | ship-api deploy/<branch> | ship-api-migrate deploy/<branch> | ")}
  !skip {print}
  skip && /;;$/ {skip=0}' "$T" | sed -E 's/(usage: )(ship deploy[^|]*\| ship-api deploy[^|]*\| ship-api-migrate deploy[^|]*\| )+/\1\2/' > "$NEW"
bash -n "$NEW" || { rm -f "$NEW"; echo "STOP: new script is broken; nothing changed"; exit 1; }
BAK="$T.before-ship-$(date -u +%Y%m%d-%H%M%S)"
cp -p "$T" "$BAK"
cat "$NEW" > "$T"; rm -f "$NEW"
echo "DONE. Old copy: $BAK"
