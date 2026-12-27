#!/bin/sh
# Tests for the local CI wiring (#115, skill local-ci rule 7): the four tiers exist and compose
# (check = lint + test + security + secrets; nightly warns on check and drift, fails on audit and secrets), no GitHub workflow is left (ADR-0011),
# the Node and pnpm pins agree, lefthook.yml is valid and wires the commit-msg and pre-push hooks,
# the commit-msg check accepts and refuses the right subjects; then, in a throwaway repository with
# stubbed boundaries (just steps, attest.sh, gh, sonar-scanner): gate refuses a dirty tree, a HEAD
# behind the base or unpushed, runs check → sonar → smoke → attestation in that order and attests
# nothing when a step fails or HEAD moved (agents-skills ADR-0003); merge refuses a non-numeric PR
# and a head without attestation and merges with --merge --match-head-commit; sonar refuses a missing
# or stale coverage report and a missing token; secrets opens every .penpot version in the history and
# refuses a token or a corrupt archive; doc-coverage holds its 90 % floor; node-guard refuses the wrong Node major; L0
# (`just fast`) passes a clean staged change but refuses a staged secret, typo and shell warning.
# Needs mise, just, lefthook, gitleaks, typos, shellcheck, unzip, python3 (the tool wordings
# asserted are pinned by mise.lock):
#   mise x -- sh scripts/test-local-ci.sh
set -e
# A hook (pre-push runs `just check`) exports these; they would aim git at the outer repository.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_OBJECT_DIRECTORY GIT_COMMON_DIR
# A real token in the caller's shell would defeat the "no token" case and end up in the printed log.
unset SONAR_TOKEN
# The throwaway repositories must not inherit the machine's signing, hooks or URL rewrites.
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
# The L0 hooks run `mise x --` in the throwaway repo, which records a trust entry for its path: drop it.
trap 'rm -f "${MISE_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/mise}"/trusted-configs/*"$(basename "$work")"*; rm -rf "$work"' EXIT
n=0
fail() { echo "FAIL $1"; exit 1; }

# `mise x --` puts the tools on PATH but not mise itself (hooks and the throwaway repo need it).
command -v mise > /dev/null || { [ -x "$HOME/.local/bin/mise" ] && PATH="$HOME/.local/bin:$PATH" && export PATH || true; }
for bin in mise just lefthook gitleaks typos shellcheck unzip python3; do
  command -v "$bin" > /dev/null || fail "$bin not on PATH"
done

# Tiers and their composition.
cd "$root"
ok() { n=$((n + 1)); }
for r in fast check gate nightly setup merge smoke sonar doc-coverage; do
  just --show "$r" > /dev/null 2>&1 || fail "recipe $r missing"; ok
done
deps() { just --show "$1" | grep -E "^$1( |:)" | sed 's/.*: *//'; } # deps <recipe>
[ "$(deps check)" = "lint test security secrets" ] || fail "check must be exactly lint test security secrets"; ok
# The gate runs the doc coverage through check, then lint (#131).
just --show lint | grep -q '^ *just doc-coverage$' || fail "lint does not run just doc-coverage"; ok
# The nightly (#123, agents-skills#427): check and drift warn, vulnerabilities and secrets fail.
just --show nightly | grep -q '^ *warn just check$' || fail "nightly does not warn on just check"; ok
just --show nightly | grep -q '^ *warn drift$' || fail "nightly does not warn on drift"; ok
for t in 'pnpm run audit' 'just secrets' 'trivy fs' 'trufflehog git'; do
  just --show nightly | grep -q "^ *$t.*|| rc=1$" || fail "nightly does not fail on $t"; ok
done
just --show smoke | grep -q 'pnpm e2e:smoke' || fail "smoke does not run the E2E smoke (ADR-0010)"; ok
[ -z "$(find .github -path '*/workflows/*' -name '*.y*ml' 2>/dev/null)" ] || fail "a GitHub workflow is left (ADR-0011: none until a prod.yml is decided)"; ok
# The nightly TruffleHog exclude list: every rule is a valid regex, and the file excludes itself (its
# own wording trips the URI detector once committed, round 3 of the #115 review).
just --show nightly | grep -q -- '--exclude-paths .trufflehog-exclude' || fail "nightly does not pass .trufflehog-exclude to trufflehog"; ok
grep -v '^#' .trufflehog-exclude | grep -v '^$' | while IFS= read -r re; do
  printf '' | grep -Eq -- "$re" 2>/dev/null; [ $? -le 1 ] || fail ".trufflehog-exclude: invalid regex: $re"
done || exit 1; ok
grep -qxF -- '^\.trufflehog-exclude$' .trufflehog-exclude || fail ".trufflehog-exclude does not exclude itself"; ok
# The Node and pnpm pins are each written in two places; they must agree.
v=$(cat .nvmrc)
grep -qF "node = \"$v\"" mise.toml || fail "Node pin of mise.toml diverges from .nvmrc ($v)"; ok
pv=$(sed -n 's/.*"packageManager": "pnpm@\([^"]*\)".*/\1/p' package.json)
grep -qF "pnpm = \"$pv\"" mise.toml || fail "pnpm pin of mise.toml diverges from package.json ($pv)"; ok
grep -qE '^ +run: sh scripts/check-commit-msg.sh \{1\}' lefthook.yml || fail "commit-msg hook does not run check-commit-msg.sh on the message file"; ok
grep -qE '^ +mise x -- just check$' lefthook.yml || fail "pre-push hook does not run just check"; ok
lefthook validate > /dev/null || fail "lefthook validate"; ok

# commit-msg subjects.
msg() { # msg <expected-exit> <subject>
  printf '%s\n' "$2" > "$work/msg"
  rc=0; sh scripts/check-commit-msg.sh "$work/msg" > /dev/null 2>&1 || rc=$?
  [ "$rc" -eq "$1" ] || fail "commit-msg '$2': exit $rc, expected $1"; ok
}
msg 0 'ci(workflows): move every check to local CI'
msg 0 'feat(pins)!: a pin naming a project follows it'
msg 0 'Merge branch main into feat/1'
msg 0 'fixup! feat: x'
msg 1 'Wire just'
msg 1 'ci(local): ends with a period.'
msg 1 'wip: not a listed type'
msg 1 "feat: $(printf 'x%.0s' $(seq 100))"

# Recipes with their boundaries stubbed, in a throwaway repository with a bare origin. The real
# `just` runs the recipe; a stub `just` first on PATH records the steps the recipe delegates to
# (check, sonar, smoke) and fails the one named in FAIL_STEP; stub attest.sh, gh, sonar-scanner log
# their arguments. Every refusal must leave no "attest write" / "gh pr merge" / "sonar-scanner" line.
real_just=$(command -v just)
box="$work/box"; mkdir -p "$box/origin" "$box/stub"
git -C "$box/origin" init -q --bare -b main
git clone -q "$box/origin" "$box/repo" 2> /dev/null; cd "$box/repo"
git config user.email t@example.com && git config user.name t
cp "$root/justfile" "$root/mise.toml" "$root/mise.lock" . && mkdir scripts src coverage
cat > scripts/attest.sh <<'EOF'
#!/bin/sh
echo "attest $*" >> "$LOG"; [ "${ATTEST_FAIL:-0}" = 0 ]
EOF
cat > "$box/stub/just" <<'EOF'
#!/bin/sh
echo "just $*" >> "$LOG"
[ "${FAIL_STEP:-}" != "$1" ] || exit 1
[ "$1" != smoke ] || [ -z "${MOVE_HEAD:-}" ] || git commit -q --allow-empty -m 'chore: moved' --no-verify
EOF
cat > "$box/stub/gh" <<'EOF'
#!/bin/sh
echo "gh $*" >> "$LOG"; case "$*" in "pr view"*) git rev-parse origin/main ;; esac # the PR head: a real, fetchable commit
EOF
cat > "$box/stub/sonar-scanner" <<'EOF'
#!/bin/sh
echo "sonar-scanner $* token=${SONAR_TOKEN:-none}" >> "$LOG"
EOF
chmod +x scripts/attest.sh "$box/stub"/*
export MISE_TRUSTED_CONFIG_PATHS="$box/repo" LOG="$work/log"
git add -A && git commit -qm 'chore: init' --no-verify && git push -q origin main 2> /dev/null
box_run() { # box_run <expected-exit> <label> <text the output or log must hold|-> -- <env>… <just args>
  want=$1 label=$2 text=$3; shift 4
  : > "$LOG"; rc=0; env PATH="$box/stub:$PATH" "$@" > "$work/out" 2>&1 || rc=$?
  [ "$rc" -eq "$want" ] || { cat "$work/out" "$LOG"; fail "$label: exit $rc, expected $want"; }
  [ "$text" = - ] || grep -qF -- "$text" "$work/out" "$LOG" || { cat "$work/out" "$LOG"; fail "$label: output lacks '$text'"; }
  ok
}
no_line() { ! grep -q "$1" "$LOG" || { cat "$LOG"; fail "$2"; }; ok; }

# gate: refusals first, then the order of the steps, then the two late refusals.
echo dirty > src/d && box_run 1 "gate: dirty tree refused" "commit or set aside" -- "$real_just" gate main
no_line '^just check' "gate ran check on a dirty tree"; rm src/d
git commit -q --allow-empty -m 'chore: unpushed' --no-verify
box_run 1 "gate: unpushed HEAD refused" "push HEAD first" -- "$real_just" gate main
no_line '^just check' "gate ran check on an unpushed HEAD"
git push -q origin main 2> /dev/null
box_run 0 "gate: green path" "attest write gate" -- "$real_just" gate main
[ "$(tr '\n' ' ' < "$LOG")" = "just check just sonar just smoke attest write gate " ] || { cat "$LOG"; fail "gate steps or order: $(cat "$LOG")"; }; ok
box_run 1 "gate: failing smoke stops it" - -- env FAIL_STEP=smoke "$real_just" gate main
no_line '^attest' "gate attested after a failed step"
box_run 1 "gate: HEAD moved during the run" "HEAD moved" -- env MOVE_HEAD=1 "$real_just" gate main
no_line '^attest' "gate attested a HEAD that moved"
git reset -q --hard origin/main
git -C "$box/origin" update-ref refs/heads/ahead "$(git rev-parse HEAD)" && git commit -q --allow-empty -m 'chore: ahead' --no-verify && git push -q origin HEAD:ahead 2> /dev/null && git reset -q --hard origin/main
box_run 1 "gate: HEAD behind the base refused" "behind origin/ahead" -- "$real_just" gate origin/ahead
no_line '^just check' "gate ran check on a HEAD behind the base"

# merge: argument shape, the attestation, the exact gh command.
box_run 1 "merge: non-numeric PR refused" "usage just merge" -- "$real_just" merge --help
no_line '^gh' "merge called gh on a bad argument"
box_run 1 "merge: unattested head refused" - -- env ATTEST_FAIL=1 "$real_just" merge 7
no_line 'gh pr merge' "merge merged an unattested head"
head=$(git rev-parse origin/main)
box_run 0 "merge: attested head merged" "gh pr merge 7 --merge --match-head-commit $head" -- "$real_just" merge 7
grep -q "^attest verify gate $head\$" "$LOG" || fail "merge did not verify the head SHA"; ok

# sonar: the four guards, then the call with the token in the environment and the gate wait.
mkdir "$box/bare" && for b in sh git find cat; do ln -s "$(command -v "$b")" "$box/bare/$b"; done
box_run 1 "sonar: no scanner" "not on PATH" -- env PATH="$box/bare" HOME="$box" "$real_just" sonar
box_run 1 "sonar: no coverage report" "lcov.info missing" -- env HOME="$box" "$real_just" sonar
touch coverage/lcov.info && sleep 1 && touch src/newer
box_run 1 "sonar: stale coverage report" "older than" -- env HOME="$box" "$real_just" sonar
rm src/newer && touch coverage/lcov.info
box_run 1 "sonar: no token" "no token" -- env HOME="$box" "$real_just" sonar
no_line sonar-scanner "sonar ran the scanner without a token"
box_run 0 "sonar: scan with the gate wait" "sonar-scanner -Dsonar.host.url=http://localhost:9000 -Dsonar.qualitygate.wait=true token=t0k" -- env HOME="$box" SONAR_TOKEN=t0k "$real_just" sonar
grep -q 't0k' "$work/out" && fail "sonar printed the token"; ok

# secrets: gitleaks opens no .penpot archive, so the recipe unpacks every version in the history,
# newest first (#151): the token is caught in the latest version and still caught once replaced. The
# fake token is split here, or gitleaks would flag this script.
commit_penpot() { git add 'a b.penpot' && git commit -qm 'chore: penpot' --no-verify; }
penpot() { mkdir -p files && printf '{"token": "%s"}\n' "$1" > files/a.json && rm -f 'a b.penpot' && python3 -m zipfile -c 'a b.penpot' files/a.json && rm -r files && commit_penpot; }
penpot none && box_run 0 "secrets: clean .penpot file" "a b.penpot" -- "$real_just" secrets
penpot "$(printf 'ghp%s' _Zq7Xw2Vb9Kt4Rn8Ym3Pc6Hd1Jf5Lg0SaBeUo)" && box_run 1 "secrets: token inside a .penpot file" "leaks found: 1" -- "$real_just" secrets
penpot replaced && box_run 1 "secrets: token inside an older .penpot version" "leaks found: 1" -- "$real_just" secrets
git reset -q --hard origin/main
echo broken > 'a b.penpot' && commit_penpot && box_run 9 "secrets: unreadable .penpot file (unzip exit code)" "a b.penpot" -- "$real_just" secrets
git reset -q --hard origin/main

# doc-coverage (#131): 90 % passes and 89.9 % does not; a plain comment, an empty block and a block one
# line too high do not count; test files are left out; a tree with no export and a failed
# scan fail.
cp "$root/scripts/doc-coverage.sh" scripts/
exports() { # exports <documented> <undocumented>
  { [ "$1" = 0 ] || for i in $(seq "$1"); do printf '/** Doc. */\nexport const d%s = 1\n' "$i"; done
    [ "$2" = 0 ] || for i in $(seq "$2"); do printf '\nexport const u%s = 1\n' "$i"; done; } > src/a.ts
}
printf 'export const t = 1\n' | tee src/a.test.ts > src/b.test.tsx
box_run 1 "doc-coverage: no export" "no export found" -- "$real_just" doc-coverage
exports 9 1 && box_run 0 "doc-coverage: at the floor, tests left out" "90.0 % (9 of 10" -- "$real_just" doc-coverage
exports 899 101 && box_run 1 "doc-coverage: just under the floor" "89.9 % (899 of 1000" -- "$real_just" doc-coverage
printf '/* plain */\nexport const a = 1\n/** */\nexport const b = 1\n/** High. */\n\nexport const c = 1\n/**\n * Doc.\n */\nexport const d = 1\n' > src/a.ts
box_run 1 "doc-coverage: only a filled block right above counts" "25.0 % (1 of 4" -- "$real_just" doc-coverage
grep -q 'no doc block: src/a.ts:2: export const a' "$work/out" || fail "doc-coverage does not name the export without a doc block"; ok
exports 1 0 && mkdir "$box/bad" && printf '#!/bin/sh\n/usr/bin/find "$@"; exit 1\n' > "$box/bad/find" && chmod +x "$box/bad/find"
box_run 1 "doc-coverage: failed scan" - -- env PATH="$box/bad:$PATH" "$real_just" doc-coverage
rm src/a.ts src/a.test.ts src/b.test.tsx

# node-guard: the wrong major is refused before any step runs.
echo 99.0.0 > .nvmrc
box_run 1 "node-guard: wrong Node major refused" "Node 99 required" -- "$real_just" lint
no_line pnpm "lint ran under the wrong Node"
unset MISE_TRUSTED_CONFIG_PATHS LOG

# L0 in a throwaway repository holding this repository's hook config and scripts. Only the jobs that
# need no package install run (secrets, typos): the eslint job filters on paths this test does not
# stage.
repo="$work/repo"
mkdir -p "$repo" && cd "$repo"
git init -q -b main && git config user.email t@example.com && git config user.name t
cp -R "$root/scripts" "$root/lefthook.yml" "$root/justfile" "$root/typos.toml" "$root/mise.toml" "$root/mise.lock" .
export MISE_TRUSTED_CONFIG_PATHS="$repo" # not `mise trust`: it would leave a permanent entry for a deleted /tmp path
git add -A && git commit -qm init --no-verify
mkdir notes

fast() { # fast <expected-exit> <label> [<text the output must hold>]
  rc=0; just fast > "$work/out" 2>&1 || rc=$?
  [ "$rc" -eq "$1" ] || { cat "$work/out"; fail "$2: exit $rc, expected $1"; }
  [ -z "${3:-}" ] || grep -qF "$3" "$work/out" || { cat "$work/out"; fail "$2: output lacks '$3'"; }
  ok
}

echo 'Plain notes.' > notes/a.txt && git add notes/a.txt
fast 0 "clean staged change"

key="AKIA$(printf seed | sha256sum | cut -c1-16 | tr 'a-f0-9' 'A-FG-P')"
printf 'token %s\n' "$key" > notes/leak.txt && git add notes/leak.txt
fast 1 "staged secret refused" "leaks found"
git rm -q --cached notes/leak.txt

printf 't%sh notes\n' e > notes/b.txt && git add notes/b.txt
fast 1 "staged typo refused" "should be"
git rm -q --cached notes/b.txt

printf '#!/bin/sh\necho $x\n' > notes/bad.sh && git add notes/bad.sh
fast 1 "staged shell warning refused" "SC2154"

echo "test-local-ci: $n cases passed"
