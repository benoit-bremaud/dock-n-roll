#!/bin/sh
# Documentation coverage of the exported declarations (#131): prints the figure and the exports
# without a doc block, and fails under the floor. Run by `just doc-coverage`, a step of `just lint`.
#   sh scripts/doc-coverage.sh [<dir, default src>]
# Counted: every line starting with `export ` in the .ts and .tsx files of <dir>, *.test.ts(x)
# excluded; test helpers under another name count. Documented: a non-empty /** … */ block ends on the
# line right above. Whether the block says something useful is for the review, not for this count.
set -eu
export LC_ALL=C # awk would print a decimal comma under a French locale
floor=90
dir=${1:-src}
[ -d "$dir" ] || { echo "doc-coverage: no directory $dir" >&2; exit 1; }

# Through a file, not a pipe: sh has no pipefail, and an unreadable source must fail, not be left out.
scan=$(mktemp)
trap 'rm -f "$scan"' EXIT
trap 'exit 130' INT TERM
find "$dir" -type f \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.test.ts' ! -name '*.test.tsx' -exec awk '
  FNR == 1 { in_doc = 0; doc_end = -1 }
  /^\/\*\*/ { in_doc = 1; has_text = 0 }
  in_doc {
    text = $0
    gsub(/[\/* \t\r]/, "", text)
    if (text != "") has_text = 1
    if ($0 ~ /\*\//) { in_doc = 0; if (has_text && $0 ~ /\*\/[ \t\r]*$/) doc_end = FNR }
  }
  /^export / { print (doc_end == FNR - 1 ? "ok" : "missing"), FILENAME ":" FNR ": " $0 }
' {} + > "$scan"
sort "$scan" | awk -v floor="$floor" '
  $1 == "ok" { ok++ }
  $1 == "missing" { sub(/^missing /, ""); print "doc-coverage: no doc block: " $0 }
  END {
    if (NR == 0) { print "doc-coverage: no export found"; exit 1 }
    # Rounded down, so a figure under the floor never reads as the floor.
    printf "doc-coverage: %.1f %% (%d of %d exports, floor %d %%)\n", int(ok * 1000 / NR) / 10, ok, NR, floor
    exit (ok * 100 < floor * NR)
  }'
