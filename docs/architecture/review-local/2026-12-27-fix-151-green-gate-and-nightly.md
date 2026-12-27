# Local review — dock-n-roll (fix/151-green-gate-and-nightly)

Pre-push review of the gate and nightly repair for issue #151, two adversarial rounds, push gate open.

- Date: 2026-12-27
- Commit: `2001497`
- Scope: branch diff `origin/main...HEAD`
- Checks run: adversarial (fresh reviewer, 2 rounds), covering design, docs, tests, security and correctness
- Verdict: ship as-is · Must 0 · Should 0 · Nice 0 open (Must 1, Should 3, Nice 10 raised and handled)

## Adversarial review

- Round 1 on `f99b3c5`: Must 1 · Should 3 · Nice 6 · unverified 3 · Push gate: closed
- Round 2 on `4ea3417`: 10 fixed · 0 not fixed · new Must 0 · new Should 0 · new Nice 4 · **Push gate: open**
- The 4 new Nice are handled in `2001497` (comments, one trap, one log word); the comment wrapping, missed there, in the commit that updates this line.

## Pre-merge gate

Pending: runs on the pushed head.

## 🔴 Must Have

- `pnpm-workspace.yaml:17` · the reason given for tar 8 was false: node-gyp's header download breaks under it · fixed in `4ea3417` (limit stated there and in the log; no native dependency today).

## 🟡 Should Have

- `justfile` `secrets` · older `.penpot` versions were scanned by no tool · fixed in `4ea3417`: every version in the history is unpacked, with a test.
- `.deb` build · tar 8 was not exercised on a warm cache · checked: `pnpm dist` with an empty electron-builder cache passes.
- `justfile` `nightly` comment · named the wrong TruffleHog detector · fixed in `4ea3417`.

## 🔵 Nice to Have

- Round 1: advisory count, test header, a last-file-only result, file names with spaces, a too broad comment, README wrapping · fixed in `4ea3417`.
- Round 2: comment wrapping, signal trap, singular "7zip archive" · fixed in `2001497`; an archive renamed to `.penpot` can be missed · stated in the recipe comment.

## ⚪ Disagree / Intentional

- `secrets` scans every local ref (`--all`), so another branch can turn it red · kept: `gitleaks git` has the same scope.
- Out of scope, pre-existing: the pre-commit gitleaks job opens no `.penpot` file; a token is caught at push.
