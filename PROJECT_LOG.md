# PROJECT_LOG — dock-n-roll

Chronological operational logbook. Complements `git log` with the human context.

## 2026-10-09

- **Project inception** (brainstorm session). Need: one-click ON/OFF of local dev services from
  the desktop, plus visibility on what runs in the background.
- **Decisions** (brainstorm, recorded as proposed ADRs on branch `docs/v1-conception`):
  - `UI form` — GNOME top-bar icon (AppIndicator) + dashboard window; rejected plain app window
    (must be opened each time) and local web dashboard (not on the desktop, needs a server).
  - `V1 scope` — control Docker Compose projects only; monitor sees containers and all listening
    ports. Shell commands / systemd deferred: they require process supervision, the riskiest part.
  - `Stack` — Electron + TypeScript (ADR-0001).
  - `Lifecycle` — `docker compose` CLI via `execFile`, observation via the Engine API events,
    `stop` never `down` (ADR-0002).
  - `Discovery` — Compose labels + hand-edited pin file; identity = (project name, working dir)
    (ADR-0003).
- **Workstation findings** feeding the spec (`docs/architecture/specs/v1-spec.md` §6): project
  name `sonarqube` shared by two working dirs (collision → `conflict` status); unprivileged `ss`
  cannot see the process behind Docker-published ports.
- **Conception drafted**: V1 spec, ADR-0001..0003, UML (use case, sequence "start a service",
  component, state "service status").
- **Conception gate passed** — owner validated spec + ADRs (now `accepted`) + UML. Open
  questions resolved: pin file reloaded automatically on change; non-Compose containers shown
  in the monitor only.
- **Pre-push local review** of branch `docs/v1-conception` (design, docs, spec-level security,
  cross-doc consistency; tests not applicable): 4 Must, 7 Should, 4 Nice — report in
  `docs/architecture/review-local.md`. Owner decision: apply Must + Should, defer Nice.
- **Decisions** (from the review):
  - `Derived status` — the service status is a pure function with a fixed precedence
    (`conflict > missing > stopping > starting > on > off > partial`), not a stored state
    machine; Docker changes state on its own, a transition list could never stay complete.
  - `Readiness delegated to Compose` — `up -d --wait --wait-timeout 180` replaces a custom
    readiness loop.
  - `Pending-operation guard` — one start/stop at a time per service; no stop during a start in V1.
  - `Stop by project label` — `stop` without `--file`, so it works when the folder is gone.
- **Repository published**: `benoit-bremaud/dock-n-roll` created private; empty root commit
  `9a9a5ab` (`chore: initialize repository`) pushed to `main` as the only direct commit, needed
  to give PR #1 a base. PR #1 opened from `docs/v1-conception`.
- **Implementation plan validated**: six PRs — scaffold, domain, adapters, controller,
  dashboard, autostart/packaging.
- **Scaffold** (branch `chore/scaffold`, ADR-0004):
  - `Renderer` — React + CSS design tokens; vanilla TypeScript rejected (hand-written live DOM sync).
  - `Hand-written scaffold` — no generator executed; exact version pins; pnpm `allowBuilds`
    limited to `esbuild`. Electron 44 has no install script and downloads its runtime lazily,
    but electron-vite 5 does not trigger that download, so `dev` / `start` run
    `install-electron` first.
  - `Version constraints` — electron-vite 5 needs Vite ≤ 7; typescript-eslint 8 needs TypeScript < 6.1.
  - `CI while private` — Gitleaks + `pnpm audit`; CodeQL and dependency-review deferred to the
    public release (both need GitHub code security, unavailable on a private personal repo).
  - Smoke run: the app starts and the single-instance lock works. The tray icon could not be
    checked on screen because the GNOME AppIndicator extension was inactive on the workstation.
  - Pre-push review: 3 Must (dev CSP, quit flow, Electron download docs) resolved; PR #2 opened,
    stacked on PR #1. CI follow-up `ed57e1f`: gitleaks-action needs `pull-requests: read` to
    list the PR commits (403 without it).
- **Domain** (branch `feat/domain`, class diagram `05-class-domain.md`), written test-first
  (owner decision: TDD for the pure domain):
  - Six pure modules under `src/main/domain`: Compose labels, pin-file validation, service
    catalog (identity, conflicts, pin merge, ordering), status derivation and allowed controls,
    compose argument builder, port join.
  - Tests pin the workstation cases: the `sonarqube` name collision, a pinned service with no
    container deriving `off` (not `on`), the IPv4 + IPv6 binding of port 9000 listed once,
    flag-shaped label values kept inert.
  - `Domain dependency rule enforced by lint` — `no-restricted-imports` on `src/main/domain`
    (Electron, dockerode, Node IO, YAML, parent imports).
  - `Pin validation hand-written` — seven keys; zod rejected as an extra dependency for little gain.
  - Pre-push review (design, tests, security, docs): 6 Must, 10 Should, 7 Nice. Owner decision:
    Must + Should, Nice deferred. Fixed test-first (39 red tests, then green; 131 tests):
    - `healthUrl gate held by done jobs` — an exited-0 init job no longer turns a stack `on`
      before its `healthUrl` answers.
    - `Compose name and path rules` — project names must match Compose's
      `^[a-z0-9][a-z0-9_-]*$`; paths absolute, NUL-free, normalized. An empty `project` label
      would otherwise have produced `--project-name=` and stopped another project.
    - `Never-started pins checked for conflicts` — under their `project` or the name Compose
      derives from their dir, so Start cannot take over a project running from another dir.
    - `--project-directory` added to `up`; inherited `COMPOSE_*` variables to be removed by the
      runner (ADR-0002).
    - Spec §3 / §4 / R4, ADR-0002 and the class diagram updated in the same change.
- **Automated PR review round** (the second configured bot reviewer could not be requested:
  HTTP 422, not a collaborator): two findings, each verified against the source and validated
  by the owner, fixed and answered inline.
  - PR #1: the reconnect path re-listed before resubscribing, losing changes in between →
    `ff51690`, reconnect repeats the startup sequence.
  - PR #3: a stopped container's stale health disabled the `healthUrl` gate → `9a52770`.
- **PR #1 merged** (`618bac5`) — `docs(architecture): add V1 conception for dock-n-roll`.
- **PR #2 merged** (`4b11790`) — `chore(scaffold): add Electron + React + TypeScript skeleton with CI`.
  - **Incident**: merging #1 with `--delete-branch` deleted the base of stacked #2, and GitHub
    closed #2 instead of retargeting it. Recovery: base branch pushed back at `ff51690`, #2
    reopened, retargeted to `main`, base deleted again. No code lost.
  - **Decision** `Stacked PRs merge with merge commits` — squash would have required a rebase
    and a force-push of every upper branch. The next PR is retargeted before a branch is deleted.
- **PR #3 merged** (`e8d142b`) — `feat(domain): add pure service domain with tests`.
- **Next**: PR 4, adapters, carrying spec §10 P1 and P2.
- **PR #4 merged** (`fda3875`) — `docs(log): record merges of PRs #1-#3 and the stacked-PR incident`.

## 2026-10-10 → 2026-10-14

- **Adapters** (branch `feat/adapters`), written test-first (owner decision: TDD for adapters too):
  - **Decisions**:
    - `Docker Engine API without SDK` (ADR-0005) — `node:http` over the Unix socket, three
      calls; `dockerode` rejected for six unused dependencies (gRPC, protobuf, tar-fs…) next to
      a root-equivalent socket.
    - `yaml` for the pin file (ADR-0005) — no dependency, alias expansion capped by default.
    - `One sync procedure` (diagram 06) — subscribe with buffering, list and inspect into a
      fresh map, apply the buffer; same at startup and after every stream loss.
    - Spec §10 P1 — real project name of never-started pins from `docker compose config`
      (workstation: dir `sonarqube-stack` → name `sonarqube`). P2 — new status `invalid`
      instead of hiding projects with unsafe labels.
    - `CLI pinned to the observed daemon` (ADR-0002) — every `COMPOSE_*` and `DOCKER_CONTEXT`
      removed, `DOCKER_HOST` set to the observed socket; `up` / `config` in the project dir,
      `stop` in `/`; remote `include:` disabled for name resolution.
  - Pre-push review (design, tests, security, docs): 5 Must, 11 Should — resolved; Nice
    deferred (owner decision). Verification pass: 3 more Should resolved (timeout bounded with
    process-group kill, unreadable container skipped, socket path required). Report:
    `docs/architecture/review-local.md`. 222 tests.
  - Read-only smoke run against the workstation Docker: statuses and port owners as designed;
    two real name collisions shown as `conflict` (`sonarqube`, `bulle-de-je`).
- **PR #5 merged** (`a2e58c6`) — `feat(adapters): add OS adapters for Docker, Compose, ss and the pin file`.
  The automated reviewer had reached its usage limit and the second bot reviewer returned 422,
  so no bot review was posted; merged on the owner's explicit instruction after the local review
  and its verification pass. An empty stray file (`ss.out`) had been swept into commit `67e68a4`;
  removed in the next branch (`5f5e73b`).

## 2026-10-14

- **Controller** (branch `feat/controller`, class diagram 07, sequence diagram 08), test-first
  (owner decision: factory function with injected adapters, real domain in the tests):
  - `ServiceController` orchestrates domain and adapters; every input triggers one serialized
    recomputation; `shared/ipc.ts` carries `ControllerState` / `ServiceView`; the tray menu is
    a pure `buildTrayMenu`; `index.ts` is the composition root.
  - **Decisions**:
    - `Commands re-checked in the main process` — the renderer only sends ids; controls, Docker
      availability and pending operations are checked before any command (spec §4, R6).
    - `Pending keyed by dir + project name` — survives the id change of a never-started pin;
      other projects of the same dir stay independent.
    - `Unresolved never-started pins cannot start` — resolved ones always start under
      `--project-name=<resolved>`; failed resolutions retried after 30 s.
    - `Publish only on change` — each push rebuilds the tray menu over D-Bus.
  - Pre-push review (design, tests, security, docs): 5 Must, 11 Should resolved (two clicks
    running two `up`, a stuck pending operation, a silent startup failure…); 20 of 27 test
    mutants had survived, now covered. Verification pass: 2 more Should resolved. 276 tests.
  - Smoke run on the workstation (AppIndicator extension now active): the live tray menu lists
    the real projects with statuses, controls and conflict reasons.
- **PR #6 merged** (`74ff0cd`) — `feat(controller): wire domain and adapters into the tray and IPC`.
  No bot review posted (automated reviewer at its usage limit); merged on the owner's explicit
  instruction after the local review and its verification pass.
- **Dashboard** (branch `feat/dashboard`, component diagram 09), test-first:
  - React window: Services tab (status word next to the colour badge, allowed controls only,
    reasons), banners for Docker outage and pin-file errors, Running tab (containers and ports,
    on open and Refresh).
  - **Decisions**:
    - `Renderer tests with React Testing Library + happy-dom` (ADR-0004 amendment) — chosen over
      logic-only tests and Electron end-to-end tests; preload API faked at its boundary.
    - `Rows greyed without badge while Docker is unavailable` — the spec §4 rule, applied in the
      review instead of changing the spec.
  - Live run found and fixed one defect: stopped containers showed a stale health in the
    Running tab.
  - Pre-push review: 5 Must, 12 Should resolved; no security finding. 302 tests.
- **PR #7 merged** (`6dff221`) — `feat(dashboard): React dashboard window`.
- **Packaging + autostart** (branch `feat/packaging`, ADR-0006, deployment diagram 10), test-first:
  - `.deb` built by electron-builder 26.15.3 (`pnpm dist`), installed to `/opt/dock-n-roll`;
    tray icon shipped outside the asar; "Start at login" checkbox in the tray menu writes or
    removes `~/.config/autostart/dock-n-roll.desktop` (installed app only).
  - **Decisions**:
    - `.deb over AppImage` — on Ubuntu 24.04 (AppArmor restricts unprivileged user namespaces)
      the package's AppArmor profile keeps Chromium's sandbox; an AppImage would need
      `--no-sandbox` or root anyway.
    - `Electron fuses off` (RunAsNode, NODE_OPTIONS, inspect flags; asar only) — the binary runs
      at every login.
    - `Checkbox changes only once the file is written` — failures shown in a dialog; clicks during
      a write ignored.
  - Pre-push review (design, docs, tests, security): 3 Must, 6 Should resolved — Exec escaping off
    the Desktop Entry spec, sandbox mechanism misdocumented (AppArmor, not setuid), silent toggle
    failure, missing Compose plugin dependency. 330 tests.
  - Acceptance run on the installed `.deb`: AC1–AC7 and AC9 pass live (renderer sandboxed,
    `chrome-sandbox` 0755 with the AppArmor profile; Start → orange → green in under 2 s; terminal
    changes seen in under 0.4 s; icon back on its own after logout/login); AC8 and AC10 covered by
    automated tests only (destructive to run for real).
  - Open point: one launch from the GNOME menu showed the window but never registered its tray
    icon; not reproduced since (relaunch and login autostart both fine).
- **PR #9 merged** (`9ebf853`) — `feat(packaging): .deb package and Start at login toggle`. Codex P2
  fixed before merge: a custom `deb.depends` replaces electron-builder's defaults, so Electron's
  shared libraries are listed explicitly (install simulated with `apt-get install -s`).
  **V1 delivered.** Follow-up: issue #8 (tray icon missing after one GNOME-menu launch).
- **Visual polish** (PR #10 merged, `53d74de`), option A of the owner's choice: header summary
  ("N of M on", hidden while Docker is down), paths shown as `~/…` via `ControllerState.homeDir`,
  underlined tabs, filled Start, disabled buttons kept in place but quiet (spec UC2 unchanged),
  tinted banners. Found on the way: the Running tables had never been styled (missing wrapper) and
  renderer `.ts` tests ran in no Vitest project. Pre-push review: 0 Must, 2 Should resolved
  (button edge contrast to 3:1, diagram 07). 342 tests.
- **Portfolio**: a dock-n-roll card was prepared for benoitbremaud.fr, then withdrawn on the
  owner's decision (PR closed, branch deleted). The project stays off the portfolio.

## 2026-10-15 — Brick A: startup robustness

- **Cause of #8 found** (post-V1 audit): the tray was created only after
  `createServiceController` had awaited the first recomputation (`docker compose config` per pin,
  up to 20 s), while `second-instance` already showed the dashboard. Same window: a dashboard
  reading the state before IPC existed stayed stuck on the error (unchanged states are not pushed).
- **Decision** (MCDA, owner choice B, 435/500 vs A 420, C 410): tray "Starting…" created before
  startup, controller no longer awaits its first recomputation, state pushed on the dashboard's
  `did-finish-load`. Sensitivity noted: A wins if regression risk weighs double.
- **Docker events**: headers timeout (5 s) on `GET /events`; a daemon that accepts the socket but
  never answers is now a lost connection with retry, not a permanent "Docker unavailable".
- UML: new diagram 11 (startup sequence), diagram 06 annotated.
- **Pre-push review** (`docs/architecture/review-local.md`): Must 0 · Should 5 · Nice 4, all
  applied. Found: quitting from the "Starting…" tray never disposed the controller; the
  `did-finish-load` push did not cover the early dashboard → replaced by one push after IPC wiring.
- **PR #15 merged** (`0097ed6`) — `fix(startup): show the tray before slow initialisation (#8)`.
  Codex round: 2 P2 fixed in `0e39846` (state pushed again on `did-finish-load`; `rebuild()` stops
  after `dispose()`); re-review clean. Issue #8 closed after the owner's cold + warm GNOME-menu
  test. Found on the way: `pnpm dist` fails in a worktree (missing `homepage`) → issue #16.

## 2026-10-15 — Brick B: runtime robustness

- **Audit verified in code**: name resolution ran inside the serialized recomputation chain (a
  failing pin dir held every Docker snapshot for up to ~20 s each retry); pin-file watcher could
  leak on a double re-arm and stayed dead when its directory was recreated within the debounce
  (Linux reuses the inode number — found while testing); `stat`/`mkdir`/reads had no timeout and
  `existsSync` ran synchronously; two `before-quit` listeners.
- **Decision** (MCDA, owner choice A, 475/500 vs B 375, C 300): resolution moved outside the
  chain, single-flight, result applied by a later recomputation.
- Pin store: one live watcher, re-arm on self-removal event or inode change, failed re-arm
  retried after 5 s; `withTimeout` (2 s `filesExist`, 5 s pin store). Single ordered shutdown
  (flag → dispose → tray), part of #12. UML 07/08/11 updated.
- **Pre-push review**: Must 2 · Should 7 · Nice 3. Must: a *rejecting* resolver looped without
  pause (reproduced: the test hung), and a false-confidence single-flight test. All Must/Should
  applied (timed 30 s name retry, re-arm retry, SRP split, fs-boundary tests). 362 tests.
- **PR #17 merged** (`a3956d6`) — `fix: runtime robustness`. Codex first pass 👍, no findings;
  CI green. Manual test by Claude on the built app: tray registered on D-Bus in ~1.7 s, live pin
  add, 30 s timed name retry observed, config dir recreated → one inotify watch on the new inode,
  Quit via dbusmenu → clean exit in ~200 ms. Nice filed as issue #18.

## 2026-10-15 — Brick C: supply chain & hardening

- **Dependabot** added (npm + github-actions, weekly, minor/patch grouped); electron 44.7.0 → 44.7.2.
- **Fuses**: the four already set (no RunAsNode, NODE_OPTIONS, inspect; asar only) were kept.
  `grantFileProtocolExtraPrivileges: false` was tried and **reverted**: on the built app, the
  dashboard's `loadFile()` from the asar fails with ERR_FILE_NOT_FOUND (control build with the
  fuse on renders). Needs a custom protocol first. ASAR integrity is macOS/Windows only; cookie
  encryption has nothing to protect. Recorded in electron-builder.yml and ADR-0006.
- **Pin file size cap** (MCDA, owner choice A `stat` before read, 450/500 vs B 375, C 345):
  > 64 KiB refused before reading, last valid pins kept (ADR-0005, diagram 08). TDD.
- **CI**: `timeout-minutes` on every job (15 quality, 10 audit/gitleaks).
- **Pre-push review**: Must 0 · Should 3 · Nice 4. Should applied (Dependabot 5-day cooldown,
  size-cap boundary test, TOCTOU documented as best effort). 364 tests.
- **PR #24 merged** (`2cfb42f`) — `chore: supply-chain hardening`. Codex 👍, no findings; CI
  green. Nice filed as issues #19–#23.

## 2026-10-15 — Brick D: test quality

- **IPC tested**: `isTrustedSender` extracted from `index.ts` into a pure function
  (`trusted-sender.ts`, diagram 07 updated first); `registerIpc`, `pushStateTo` and the preload
  bridge tested with Electron mocked at its boundary only. TDD; mutation-checked (id length).
- **De-flake** (#18): fixed sleeps replaced by `vi.waitFor` on outcomes; timing-only pin-store
  checks moved to the fake-timer suite; negative windows named `quietFor`. Fake Docker daemon
  records sent answers. Full suite run 3× concurrently: green.
- **Coverage** (MCDA, owner choice A 420/500 vs B 365, C 350): `@vitest/coverage-v8` 5.0.3,
  `pnpm test:coverage` in CI, thresholds 90/85/90/90 (measured 96.4/90.6/97.2/98.2). ADR-0007.
- **Pre-push review**: Must 0 · Should 6 applied · Nice filed as issue #25. 390 tests.
- **PR #26 merged** (`c96eb44`) — `test: brick D — IPC tests, de-flaked waits, coverage gate`.
  Codex no findings; CI green; #18 closed.

## 2026-10-15 — Brick E: docs & release

- **Version** (MCDA, owner choice A v1.0.0 475/500 vs C rc.1 325, B 0.1.0 285): package.json
  bumped to 1.0.0; `CHANGELOG.md` (Keep a Changelog). Tag `v1.0.0` cut from main after merge.
- **#16 fixed**: `homepage` + `repository` in package.json — `pnpm dist` works without the
  `-c.extraMetadata` override. New CI job `package` builds the `.deb` (artifact, 7 days).
- **README**: install, uninstall, pin file, troubleshooting (AppIndicator, AppArmor sandbox,
  Docker socket / rootless `DOCKER_HOST`).
- **Diagrams 07/09**: plan step numbers replaced with the real PRs (#7, #9, #10).
- **PR #28 merged** (`e92370f`) — Codex P2 (README install path for the CI artifact) fixed;
  Codex then hit its usage limit → owner MCDA C (475): review-local on the delta, then merge.
  CI green incl. the new `package` job; #16 closed; Nice filed as #27. Tag + GitHub release
  `v1.0.0`.

## 2026-10-16 — Features brick, PR 1: Restart

- **Feature choice** (MCDA, owner picked A Restart 465 + B crash notifications 400 + C logs
  view 345; D groups 285 left out): three sequential PRs, then v1.1.0.
- **Restart (UC6)**: stop then `up` under one pending entry swapped in place (not
  `compose restart`, which keeps the old config); failed stop skips the `up`; healthUrl gate
  reset before the `up`. Allowed wherever Stop is, except `missing`. Tray, dashboard, IPC.
  UML first: diagrams 01, 04, new 12; spec UC6 + Restart column. TDD.
- **Pre-push review**: Must 2 · Should 6 · Nice 4 — all applied. 402 tests, coverage
  96.5/90.7/97.3/98.2.

## 2026-10-16 — Features brick, PR 1 merged; PR 2: crash notifications

- **PR #29 merged** (`cfb7e0a`) — Codex out of quota → owner MCDA C (430): second local
  `/code-review` (4 findings fixed: restart `up` re-checks daemon and files), then merge. CI green.
- **Crash rule** (MCDA, owner choice A 450/500 vs C kill events 395, B any non-zero 360):
  `running` → `restarting` / `dead`, or `exited` with OOM or exit ∉ {0, 130, 137, 143}.
  Silent for a pending operation, 10 s after a Stop, on the first snapshot after an outage;
  at most one per service per minute. Electron `Notification`, body markup-escaped.
  UML first: new diagram 13; 01/03/05/07 and spec UC3 3b updated. TDD.
- **Pre-push review**: Must 0 · Should 7 applied · Nice 4 applied, 2 dropped. 438 tests.

## 2026-10-16 — Features brick, PR 2 merged; PR 3: logs view

- **PR #31 merged** (`09545d8`) — Codex out of quota again → owner MCDA A (415): second local
  `/code-review` found a false crash alert after a restart that skipped its `up` (fixed
  `e3e929a`). Private-repo Actions blocked by billing → repo made **public** at owner request
  (gitleaks full history clean), CI then green.
- **Logs view (UC7)** — MCDA: source Docker API 440 vs `compose logs` CLI 330 (no child
  process, ADR-0005 fit); display dashboard panel 435 vs dedicated window 315. ADR-0008.
  `GET /containers/{id}/logs?follow`, frame parser (`Content-Type` tells TTY), ANSI and control
  chars removed, 500 lines × 2000 chars, push throttled to 200 ms, one panel at a time, stream
  closed on close / reopen / window hide / quit. UML first: new diagram 14; 01/03/07/09, spec
  UC7. TDD. Manual test on the built app (multiplexed + TTY containers, end + Reopen, close).

## 2026-10-16 — v1.1.0 release

Restart (#29), crash notifications (#31) and logs view (#32) released as v1.1.0.

## 2026-10-16 — #19 dashboard served from app://, file: fuse off

- **PR #35 merged** (`e664613`, closes #19) — the packaged dashboard loads from a privileged
  `app://dashboard/` scheme instead of `loadFile()`; `grantFileProtocolExtraPrivileges` fuse off
  (checked in the built binary: wire `000001001`). MCDA: `fs.readFile` + closed MIME table 485 vs
  `net.fetch` 375. ADR-0009, diagram 15. Confinement: WHATWG parser collapses dot segments, then
  decode once, refuse leftover `%` / `\` / NUL / empty, `.`, `..` segments, containment check.
  Trusted sender matches `app://dashboard/index.html` exactly. TDD, 532 tests, coverage 97/91.6.
- Review: Must 0, Should 6 applied. Codex and Copilot unavailable → owner gate: local tests +
  SonarQube green (new violations 0), CI green, then merge.

## 2026-10-16 — Roadmap after #19

Owner MCDA (weights: value 30, risk 25, effort⁻¹ 20, debt 15, unblock 10):
1. **C** Playwright E2E smoke of the built app, in the CI `package` job (360).
2. **A+F** runtime robustness #20 #21 #23 #12 + packaging/autostart polish #13 #27 (335 / 230).
3. **D** major upgrades: TypeScript 7, Vite 8, electron-vite 6, @types/node 26 (260).
4. **E** dashboard polish #14 + logs follow-ups #33 (245).
5. **B** Sonar legacy #30 + #22 (235) · 6. **H** test Nice #25 (215) · 7. **G** service groups (155).

Sensitivity: C and A stay top two and G last under value 45 or effort 35; E passes D at value 45.

## 2026-10-16 — Brick C: E2E smoke of the packaged app (PR #38)

- `e2e/smoke.mjs` (`pnpm e2e:smoke`), run in the CI `package` job under `xvfb-run` after `pnpm dist`.
  It launches `dist/linux-unpacked/dock-n-roll` with a scratch `XDG_CONFIG_HOME` and a CDP port, and opens
  the dashboard through a second instance. It then asserts the `app://` URL, the title, the React root,
  `getState()`, no console or CSP error, the 200 and 404 probes and the `GrantFileProtocolExtraPrivileges` fuse.
  Docker is not required.
- Owner MCDA (ADR-0010): `connectOverCDP` 430, raw CDP 370, `_electron.launch` 255. The last option is
  blocked by the `enableNodeCliInspectArguments` fuse. Deployment diagram 10 gains a CI section.
- The CI runner sets `kernel.apparmor_restrict_unprivileged_userns=0`, because the unpacked build has no
  AppArmor profile.
- `playwright-core` is pinned to 1.63.0 (1.64.1 was 2 days old).
- Gate: the local review applied 2 Must and 2 Should. 532 tests, coverage 98.2 / 91.7 / 97.3, Sonar OK,
  CI green with the smoke at 8/8 on the runner. Codex is out of quota.
- Next: brick A+F (#20 #21 #23 #12, #13 #27).

## 2026-10-19 — Brick A+F, PR 1: pin file checks (PR #40)

- Owner MCDA 2026-10-16: the brick ships as 3 PRs (450, against 400 for 2 PRs and 295 for 1). The Debian
  `Maintainer` email will be the owner's GitHub noreply address (420).
- `readPinFile` opens `services.yaml` with `O_NONBLOCK` and takes type, size and content from that one
  handle. It reads at most cap + 1 bytes. A FIFO, device or directory is refused at once. A file swapped
  or grown after the check is refused too. The size error reads in KiB, and `MAX_PIN_FILE_BYTES` is
  exported (#20 #21 #23 closed).
- Gate: 0 Must from the local review; the 4 Should were applied (stat/read race, FIFO swap test, Windows
  skip, CHANGELOG). 537 tests, coverage 96.9 / 91.4 / 97.6 / 98.3, Sonar OK, E2E smoke 8/8, CI green.
  Codex is out of quota and Copilot returned 422. Merged as `74cf1ab`.
- Backlog: #41 "Stop all", an owner request, to be modelled in UML first.
- Next: PR 2, adapter robustness (#12).

## 2026-10-19 — Brick A+F, PR 2: adapter robustness (PR #45)

- The Docker observer publishes once per drained burst of events, and at least every 50. A container
  leaving `running` still publishes at once. Codex P1 on #45: a `die` then `start` in one burst hid the
  crash from notifications and health gates.
- `findMissingPath` replaces `filesExist`. The reason names the missing folder or compose file.
- #12 is closed. Items 2 and 5 were already done (`composeEnv`, #17). Item 1, absolute paths for
  `docker` and `ss`, is won't do (owner MCDA 410): `PATH` is the user's own, and a fixed path breaks
  snap and rootless installs.
- Gate: local review applied 1 Must (flaky burst tests, made deterministic with `emitBurst`) and
  5 Should. The Nice items are filed as #43 (time-based flush) and #44 (truncate paths). 541 tests,
  Sonar OK (new coverage 97.4 %, 0 bugs or vulnerabilities, 29 legacy smells → #30), E2E smoke 8/8,
  CI green. Merged as `b36df79`.
- Next: PR 3, packaging and autostart polish (#13 #27).

## 2026-10-19 — Brick A+F, PR 3: packaging and autostart polish (PR #48), brick closed

- The autostart entry is written to a temporary file, set to mode 0644, then renamed into place. A
  stale or planted `.tmp` is removed first and never followed. An unreadable entry hides the
  "Start at login" checkbox instead of showing it as off (ADR-0006, diagram 11).
- The Debian maintainer field now carries the owner's GitHub noreply email (owner MCDA 420), which
  removes the lintian warning. `desktopName` is set, and the README warns about where to get the
  `.deb`. The app icon is deferred to #47 (owner MCDA 415, to do with #14).
- Gate: the local review found 0 Must; the Should items were applied. 545 tests, Sonar OK (new
  coverage 97.5 %), E2E smoke 8/8, CI green, and Codex completed with no findings. Merged `36e6a37`.
  #13 and #27 are closed.
- **Brick A+F done**: #40, #45 and #48 close #12, #13, #20, #21, #23 and #27. New backlog: #41 (stop
  all), #43, #44 and #47.
- Next: brick D, major upgrades (TS7 / Vite 8 / electron-vite 6 / @types/node 26).

## 2026-10-19 — Brick D, PR 1: @types/node aligned with Electron (PR #53)

- Owner MCDA: ship what is eligible now, park the rest (455, against 360 to wait and 255 to break the
  2-week age rule). Blockers found: typescript-eslint 8.71.2 peers `typescript <6.1.0`, so TS7 is parked
  in #51; electron-vite 6.0.0 dates from 2026-10-14 and electron-vite 5 peers `vite <=7`, so Vite 8,
  electron-vite 6 and plugin-react 6 ship together in #52 on 2026-10-28.
- `@types/node` 22.20.5 → 24.19.1, not 26: Electron 44 bundles Node 24.21.0 (owner MCDA 500 vs 350).
  Dependabot ignores `@types/node` majors, which follow Electron by hand.
- Gate: 545 tests, coverage 97.1 / 92.0 / 97.6 / 98.4, Sonar OK, gitleaks clean, E2E smoke 8/8, CI
  green, and Codex found nothing. Local review: Must 0, Should 0, 1 Nice → #50 (`engines.node` >= 24).
  Merged `92eb8ef`.
- Next: brick E (dashboard polish #14 #33 #44 #47) while #52 waits for 2026-10-28.

## 2026-10-22 — Brick E: dashboard polish (PRs #56 #58 #60 #62), brick closed

- PR #56 (`e8f4ea9`): long reasons and paths are cut in the middle by code point (`middleEllipsis`), with
  the full text kept for screen readers. Paths in reasons are quoted, spaces included. Captions and
  tokens were polished (#14 #44). Codex P2 ×2 fixed.
- PR #58 (`e31f9b8`): the application icon at 32 to 512 px for the launcher and the dashboard window
  (#47). Owner choice: the tray icon stays monochrome.
- PR #60 (`f499545`): logs decode stdout and stderr apart, keep the last redraw of `\r` progress bars,
  and end on a service that is no longer listed. `registerIpc` takes a params object (#33, part 1).
- PR #62 (`44c5482`): the logs panel follows a container again across restarts (diagram 16, owner MCDA
  A 460). It keeps the lines, adds a `— container restarted —` marker, and resumes the same container
  with `since`; a recreated one gets `tail`. The picker stays current. The review-local QA pass on the
  packaged app found that a `docker restart` was never resumed, because published states carry no
  container ids. Fix: `ServiceController.onRecompute`, and a clean stream end counts as a stop.
  ADR-0008 addendum. Codex P2 ×2 fixed. Closes #33, which had been reopened because it was closed early.
- Gate on #62: 589 tests, coverage 97.2 / 92.5 / 97.5 / 98.5, Sonar OK, gitleaks clean, E2E smoke 8/8,
  QA screenshots `docs/architecture/qa/2026-10-22-logs-*.png`, CI green.
- Workflow compliance: the GitHub Project "dock-n-roll" (#66) was created as the kanban. Nice items
  filed: #57, #59, #63 (exact resume boundary, a line repeated around the marker) and #64 (panel opens
  mid-buffer). #61 (service actions menu) is planned as its own brick.
- Next: brick B, the legacy Sonar smells (#30) and #22. Then H (#25), then G. #52 is due 2026-10-28.

## 2026-10-22 — Brick B: legacy SonarQube smells and fuse rationale (PRs #66 #67 #69), brick closed

- Split chosen by owner MCDA (C 405 vs B 395 vs A 295): mechanical smells, then logic/a11y smells, then #22.
- PR #66 (`5b54e7e`): 23 behaviour-preserving smells (replaceAll, findLast, includes, optional chain,
  globalThis, negated conditions, nested templates). `dockNRoll` is now a global `var` in `env.d.ts`.
- PR #67 (`6b169ea`): `enableAutostart` / `disableAutostart` replace the boolean `setAutostart`
  (S2301); catalog and background-monitor helpers extracted (S3776, S3358); the tab keys moved from the
  tablist to each tab (S6852), with a wrap / Home / End test and a QA screenshot
  (`docs/architecture/qa/2026-10-22-tabs-keyboard.png`). Sonar open issues 27 → **0**. Closes #30.
- PR #69 (`05142dc`): ADR-0006 § Electron fuses is the single source, one table of all 9 fuses of
  `@electron/fuses` 2.1.3. It was stale: it said `grantFileProtocolExtraPrivileges` stays on, which
  ADR-0009 changed. Codex P2 (two fuses missing) fixed. `electron-builder.yml` and `index.ts` point
  to it. Closes #22.
- Gate on each PR: lint, typecheck, 589 → 591 tests, coverage thresholds, Sonar gate OK, gitleaks
  clean, E2E smoke 8/8, review-local Must 0, CI green, Codex: one finding, fixed.
- Owner requests during the brick: the UI keeps the fewest visible controls, and buttons and fields
  appear only after the choice that needs them. Logs in their own window, closed by a button or a
  click outside, filed as #68.
- Next: brick H (#25 test Nice). #68 and #61 still need a place in the roadmap. #52 is due 2026-10-28.

## 2026-10-23 — Brick H: test Nice findings from the brick D review (PR #71), brick closed

- Owner MCDA on the split: one PR, one commit per item (A 465 vs B 345 vs C 225).
- PR #71 (`f4acace`), test-only: the trusted-sender test refuses a structural clone of the dashboard; the
  pin file debounce is pinned at exactly 100 ms (advance 99 ms, then 1 ms); a WHY comment on `quietFor(100)`;
  the `ipc.test.ts` fakes use `satisfies Partial<…>`; one coverage exclude per line; the preload test is
  renamed "… and forwards the answer". Mutation checks: a 101 ms debounce fails 5 tests, and comparing
  senders by structure fails the clone test. Closes #25.
- Gate: lint, typecheck, 592 tests, coverage 97.2 / 92.6 / 97.5 / 98.5 %, gitleaks clean, E2E smoke 8/8,
  review-local Must 0 (one Should applied), CI green. Codex: quota exhausted, no review.
- SonarQube was upgraded to 26.10 by the owner; its new rules (S8786, S9381, S9382) raise 5 issues in
  untouched code, so the gate is red. Owner merged anyway (MCDA A 465), tracked in #72.
- The tray showed "POSTGRES_PASSWORD required" for the sonarqube stack: it was started from an unmerged
  sonarqube-stack worktree that has no `.env`, and dock-n-roll runs compose in the project directory
  (ADR-0002) without the `environment_file` label. Database encryption was moved to sonarqube-stack#3.

## 2026-10-23 — #72: SonarQube 26.10 rule issues (PR #76), brick closed

- Owner MCDAs: S9382 → `NOSONAR` with the reason inline (A 500 vs Accepted-in-UI 330 vs rewrite 190);
  split → one PR, one commit per rule (A 470).
- PR #76 (`5fdb445`): S8786 → `bareAddress` and `shortenPath` trim with linear string scans (pinning tests
  added first: zone inside brackets, lone brackets, repeated trailing slashes); S9381 → `index.ts` awaits
  `start()` in a try/catch; S9382 → the pin file read loop and the sync inspects stay sequential on purpose.
  Closes #72.
- Gate: lint, typecheck, 599 tests, coverage 97.13 / 92.51 %, Sonar gate OK (0 issues, also on main after
  merge), gitleaks clean, E2E smoke 8/8, review-local Must 0 / Should 0 / 3 Nice (filed as #78),
  CI green, Codex: no findings.
- Backlog triage (owner MCDA A 440): brick G filed as #77; brick #68 also takes #64 #59 #63; brick
  #41 + #61 also takes #57; #52 right after G (due 2026-10-28). New idea #75: more options for the local
  SonarQube stack, to brainstorm later.
- Next: brick G (#77).

## 2026-10-24 — Brick G: service groups (PR #81), brick closed

- Owner MCDA: groups stored as a `groups: [..]` key on each pin entry (B 450 vs A 420 vs C 290); group
  actions run in parallel, best effort (A 485 vs C 325 vs B 285). UML first: `diagrams/groups/`
  (UC8/UC9, sequence, class), spec §5 UC8/UC9 and §8.
- PR #81 (merge `eadcd04`, closes #77): `ServiceController.startGroup/stopGroup` await the pending
  recomputation, then fan out the existing `run` (`Promise.allSettled`); tray Groups submenu and
  dashboard Groups disclosure (absent without a group, disabled while Docker is down, closes on Escape
  or a click outside); IPC `start-group`/`stop-group`; group names 1–64 chars.
- review-local: 3 Must (docs) + 9 Should applied, incl. a stale-snapshot race where a member whose id
  changed in the pending rebuild was skipped silently (test proven red without the fix). Nice → #80.
- CI `audit` turned red on advisories published meanwhile: electron 44.9.3, happy-dom 21.0.4, pnpm
  overrides for transitive undici and zod (drop once their parents ship the fix).
- Codex: one P3 (names ≥ 4096 chars refused by IPC) → 64-char cap; then no findings. Inspector pass
  (CDP) on the packaged build: CSP, isolation, a11y, keyboard, contrast, 360 px all conform.
- Gate: 625 tests, coverage ≈ 97 / 93 / 97 / 98 %, Sonar OK (new coverage 97.7 %, 0 issues), gitleaks
  clean, E2E smoke 9/9, QA screenshots `docs/architecture/qa/2026-10-24-77-groups-*.png`.
- Next: #52 (Vite 8 + electron-vite 6 lockstep, due 2026-10-28).

## 2026-10-24 — #52: Vite 8 + electron-vite 6 + plugin-react 6 (PR #83), brick closed; full QA of main

- Lockstep bump (electron-vite 5 peers `vite <=7`, plugin-react 6 peers `vite ^8`): vite 7.3.7 → 8.3.4
  (8.3.5 skipped, 3 days old), electron-vite 5.0.0 → 6.0.0, @vitejs/plugin-react 5.2.0 → 6.1.2.
  `electron.vite.config.ts` unchanged (no `rollupOptions` / `manualChunks`; v6 breaking changes are on
  bytecode and esmShim). `allowBuilds.esbuild` and the undici/zod overrides kept (esbuild is still an
  optional peer of vite 8). Renderer gzip −4 %, CSS identical, preload still CJS.
- Gate: 625 tests, coverage 97.2 / 92.9 / 97.7 / 98.5 %, Sonar OK, gitleaks clean, audit high clean,
  CSP-strict bundle, E2E smoke 9/9, QA pass + inspector (`qa/2026-10-24-vite8-lockstep.md`), CI 4/4,
  Codex: no findings.
- Owner MCDA on timing: prepare now, merge on 2026-10-28 (A 470), confirmed after a deeper analysis
  (A 420 vs C 400 vs B 380). The "2-week age rule" is the owner MCDA of 2026-10-19, not codified
  (Dependabot cooldown is 5 days). Then, once the full QA below had found 3 Must on main, the owner
  merged on 2026-10-24 as a documented exception (B 395 = A 395, tie broken by resuming tomorrow:
  waiting would have frozen the project under the one-chat rule). Merge `9c99d3f`, closes #52.
- Full QA of the installed main build (owner request, `qa/2026-10-24-full-installed-main.md`): gate ❌.
  Must #84 (narrow width / 200 % zoom overflow), #85 (failed start/stop not announced), #95 (Chromium
  spellchecker downloads a dictionary from a Google host at launch: breaks R4; public issue per owner
  MCDA A 450 vs private advisory 275). Should #86–#91, Nice #92–#94; #82 still reproduces.
- Next: pause; on resume, re-plan the roadmap by MCDA (QA Must #84 #85 #95 vs brick #41 + #61 + #57).

## 2026-11-06 — Resume audit; #95: no spellcheck dictionary download at launch (PR #105), brick closed

- Resume audit after the pause. Dependabot #102 (minor-and-patch group, 10 updates) merged `dab1ed1`;
  external contributor PR #97 (jay23606) merged `6159765`, closing #90. `pnpm audit` reports 2 moderate
  vulnerabilities (none high, CI audit level): to track. Owner MCDA on the order: #95 → #99 + #98
  (tray clarity) → #85 → #84.
- #95 fix: new `src/main/session-hardening.ts` (`hardenSession`, `DASHBOARD_WEB_PREFERENCES`).
  Finding: `setSpellCheckerEnabled(false)` + `webPreferences.spellcheck: false` **still downloaded**
  `en-US-10-1.bdic` from `redirector.gvt1.com` on a fresh profile; `setSpellCheckerLanguages([])` is
  what stops it (Chromium net log on the packaged build). All three are kept (defense in depth).
- CI guard: `e2e/smoke.mjs` launches with `--log-net-log` and fails on any `gvt1.com` /
  `dl.google.com` request or an incomplete log (Codex P2: check the request, not the downloaded file);
  proven red without `setSpellCheckerLanguages([])`. ADR-0010 lists the check.
- Gate: 630 tests, coverage 97.25 / 92.85 / 97.66 / 98.52 %, Sonar OK (new coverage 97.7 %), gitleaks
  clean, audit high clean, CI 4/4, adversarial review 4 rounds (0 Must). `b26cece` and `a8b0356` were
  pushed before their verify round (process slip, no Must found). Copilot 422 (not a collaborator):
  owner waived it at the merge question. Merge `e3bfaad`, closes #95.
- Open Nice filed as #106: startup sequence (diagram 11) and spec R4 do not show the session hardening.
- Next: #99 + #98 (tray clarity: duplicate entries, members under their group).

## 2026-11-06 — #99: a pin naming a project follows it in any dir (PR #108), breaking

- Need: one compose project started from several dirs (git worktree, second clone) showed twice in
  the tray — the pin `off` and an unpinned running copy (HappiHub, iadaf-ydays).
- Owner MCDA: A — a pin with `project` covers that project whatever dir runs it (450) vs opt-in
  `anyDir` key (445) vs git-worktree detection (335). ADR-0003 amended; spec §8, class diagram 05,
  README updated. `findPin`: the pin naming the project, else the dir-only pin of its dir; the pin
  file refuses a second entry naming the same project (owner choice after review).
- Adversarial review round 1: 3 Must — breaking change unmarked (owner MCDA A 460: `feat(pins)!` +
  `BREAKING CHANGE:` footer + CHANGELOG migration; next release 2.0.0), false "Start runs while
  nothing runs" wording (a stopped copy keeps the row on its dir until `docker compose down`), stale
  never-started conflict rule copies. Round 2: push gate open, 2 cosmetic Nice folded into #98.
- Gate: 636 tests, Sonar OK (new coverage 97.7 %), gitleaks clean, CI 4/4, smoke + packaged QA under
  Xvfb, Codex no finding; Copilot 422 waived by owner. Merge `2446d1f`, closes #99.
- Owner removed the temporary "HappiHub (worktree)" pin (now a refused duplicate).

## 2026-11-06 — #98: the list is laid out by group (PR #109), tray clarity brick closed

- Owner MCDA A 480 (vs flat headers 355, submenus + Groups menu 350): tray gets one submenu per
  group (`HappiHub — 2 of 3 on`, Start all / Stop all, members), a separator, then the ungrouped
  services; dashboard gets one collapsible section per group (open by default). The separate
  Groups submenu / menu are gone. A service in several groups is listed under each, its buttons
  named per section ("Logs of Web, in QA"), its logs panel keyed by section.
- `ServiceView.groups` added; `src/shared/groups.ts` holds `membersOf`, `ungrouped` and the single
  `n of m on` rule (`runningSummary`, moved from the renderer). Diagrams groups 01/03, launcher
  07/09, spec UC8, README, CHANGELOG (#77 entry, still unreleased) updated.
- Review: adversarial 3 rounds (round 2 found a stale diagram 09 Must, fixed); combined review 4
  Should fixed (count hidden while Docker is down, per-section button names, diagrams).
  Nice deferred to #110.
- Gate: 642 tests, coverage 97.3 / 92.74 / 98.59 % lines, Sonar OK (new coverage 97.8 %), gitleaks
  clean, CI 4/4, smoke + packaged QA under Xvfb, Codex no finding; Copilot 422 waived by owner.
  Merge `ef3fc20`, closes #98.
- Next: #85, then #84.

## 2026-11-06 — #85: a failed Start or Stop is labelled, coloured and announced (PR #113)

- Need (QA A11Y-03, USA-03): a failed `docker compose up` showed as a plain reason line, not
  announced, no error style, Compose lines run together.
- Owner MCDA: A — a typed `ServiceView.failure` (operation + last 5 Compose lines) kept apart from
  `reason` (460) vs a typed union `reason` (345) vs a text prefix (300). Row: "Start failed:" in a
  new `--color-error` token, `white-space: pre-line`; tray line "Start failed: <last line>";
  `src/shared/failure.ts` (failedLabel, lastLine). Diagrams 07 and 09 updated.
- Adversarial review round 1: 2 Must — the runner wrote its cause (timeout, signal) first, so the
  last-lines excerpt dropped it (runner now writes it last); one `role=status` per row announced a
  service of two groups twice. Owner MCDA A (460): one always-mounted polite, non-atomic
  `FailureAnnouncer` for the dashboard, "<service>: Start failed: <last line>", one line per
  service. Gotcha: `display: none` on an empty live region drops it from the accessibility tree.
- Codex P2 after the push: the same failure repeated before the cleared state is published kept
  the same key and text, so no announcement; `CommandFailure.occurrence` now keys the line.
- Gate: 660 tests, coverage 97.33 / 92.81 / 97.95 / 98.6 %, Sonar OK (new coverage 97.5 %),
  gitleaks clean, CI 4/4, smoke + packaged QA under Xvfb (accessibility tree via CDP, no screen
  reader: `docs/architecture/qa/2026-11-06-85-failed-start.md`), adversarial review 4 rounds.
  Copilot 422 waived by owner ("si tout est vert"). Merge `79e9923`, closes #85. Also merged log
  PR #111 (`bf32fd5`) for #98.
- Nice filed as #112 (stale failures re-read on dashboard load, rename re-announces).
- Next: pause; then #84 (narrow width / 200 % zoom overflow).

## 2026-11-07 — #115: every check moves to the local CI, no GitHub workflow left

- Need (agents-skills#259 wave 0 bis, owner policy of 2026-11-07): GitHub Actions is reserved for
  a production deploy on a signed tag; every check runs locally. Measured 2026-10-01 → 11-07:
  389 runs / 379 min over the three workflows (409 / 420 with Dependabot's own runs), `.deb` artifact storage up to 134 GB·h a day.
- Skill `local-ci` applied: `justfile` (fast / check / gate / nightly, sonar, smoke, merge),
  `lefthook.yml`, `mise.toml` + `mise.lock` (Node 22.23.4, pnpm 10.30.3, 10 tools), `.nvmrc`,
  `typos.toml`, `scripts/{attest,check-commit-msg,test-attest,test-local-ci}.sh`, systemd units
  `scripts/systemd/dock-n-roll-nightly.*` (04:40, installed on the workstation, timer enabled after
  the merge: the checkout it runs in has no justfile before),
  `.github/allowed_signers`; SSH signing of commits and tags configured in the repository.
- Owner MCDA (ADR-0011): C — no workflow at all (410) vs A `just release` attaching a local `.deb`
  (385) vs B `prod.yml` building the `.deb` on a runner (380): the owner builds and installs the
  `.deb` himself, the releases carry no asset. `ci.yml`, `dependency-audit.yml`, `gitleaks.yml`
  removed (`strip-dead-workflows.sh` kept the scheduled audit: removed by hand, noted for the
  skill); Dependabot keeps npm only; `pnpm sonar` replaced by `just sonar` (global token).
- First local run: `just check` green (660 tests, coverage 97.33 / 92.81 / 97.95 / 98.6 %,
  Semgrep 0, audit 1 moderate below the threshold, gitleaks clean), `just smoke` 11/11 under
  Xvfb, Sonar PASSED.

## 2026-11-13 — typos 1.52.2 (#121)

- The nightly of 2026-11-13 failed twice: `no justfile found` (checkout 7 commits behind, now up to date) and `@vitest/coverage-v8` missing (stale `node_modules`, `pnpm install`). A third failure remained: `mise outdated` reported typos 1.52.0 → 1.52.2.
- Bumped `mise.toml` and `mise.lock`. Exception to the 5-day cooldown (release 2 days old), accepted by the owner: the nightly blocks on drift, the seven lock checksums match the upstream release, typos is a dev-only linter.
- Follow-up: the nightly drift check fails on day-0 releases, against the cooldown; rule to write for the mise toolchain.

## 2026-11-15 — nightly on a clean origin/main worktree (#123)

- Applied agents-skills#427 (skill local-ci rule 9, § L3 step 4): the unit no longer runs in the working checkout (behind origin/main on 2026-11-13, stale `node_modules`) but in `~/.cache/nightly/dock-n-roll`, a detached worktree of origin/main fetched, reset, cleaned and `pnpm install --frozen-lockfile`d before each run.
- `just nightly` is now a `/bin/sh` script: only vulnerabilities (`pnpm audit`, Trivy fs) and secrets (gitleaks, TruffleHog) fail it; `just check` and the mise toolchain drift print `WARNING nightly: …` (closes the day-0 release vs cooldown follow-up of #121).

## 2026-11-20 — #84: the dashboard reflows at 320 px and 200 % zoom

- QA finding UI-01 (P0) of 2026-10-24: a row's action group (`flex: none`, `min-width: 152px`) could neither shrink nor wrap, so a five-action row scrolled the window sideways at 320 and 360 px and at 200 % zoom (WCAG 2.2 SC 1.4.10).
- Fix in `global.css`: `.service__actions` shrinks (`flex: 0 1 auto`), wraps, and caps its minimum width at the row (`min(var(--actions-width), 100%)`).
- Test first: the E2E smoke pins its entry with a `url` (fifth action `Open ↗`) and checks `scrollWidth <= clientWidth` at 320 and 360 px in the packaged app; red before the fix, green after (15/15 with the five-action check). jsdom has no layout, so no unit test can see it.
- Packaged QA with the real Penpot stack (five actions) at 320, 360 and 640 px at 200 % zoom: no sideways scroll, every action visible; report `docs/architecture/qa/2026-11-20-84-reflow.md`.
- Unblocked `just check`: a global `tag.gpgSign=true` signed the "unsigned" tag of `scripts/test-attest.sh` (owner MCDA: fix in this PR 435 vs separate PR 430 vs drop the global setting 265); the test repo now sets `tag.gpgSign false`.
- ADR-0010 lists the reflow check; layout checks jsdom cannot see live in the smoke.
- Next: #127 (name squeezed between 460 and 540 px, found by the adversarial review, pre-existing), then #41 + #61 (+ #57).

## 2026-11-20 — #128: the current dashboard captured in Penpot

- #84 merged as PR #130 (merge `e72bcde`); the gate has no doc-coverage counter, tracked in #131.
- Step 1 of the Penpot design study (owner rule 2026-11-20): the existing dashboard is reproduced in the self-hosted Penpot 2.19.3, `tokens.css` stays master. Step 2 (#129, Penpot master, generated CSS) waits for the agents-skills#554 verdict.
- Penpot file: 3 token sets (`global`, `color/light`, `color/dark`, 39 tokens), 2 themes, 4 components (status badge, action button, service row, group section), 10 screen frames (service list, logs panel, Running tab, banners at 960 and 320 px; service list also in dark).
- Owner MCDA: MCP driven by a Bash script (420); 10 frames, 4 screens × 2 widths in light plus the service list in dark (435). The tray menu is not covered.
- Each frame is compared with the packaged app on fixtures (fake Docker daemon, temporary pin file); note with side-by-side images and the known differences: `docs/architecture/design/dashboard-capture.md`.
- MCP findings: PNG/SVG export works; no native tokens JSON export in the plugin API (taken from the `.penpot` archive); `File.export` fails in 2.19.3, the `.penpot` file is downloaded from the browser menu. Lessons reported in agents-skills#556.
- Adversarial review round 1 (2 Must): the references were laid out at 960/320 then cropped (re-shot at 945/305 with a page-tall window); the mono token named Noto Sans Mono while Chromium on Linux renders DejaVu Sans Mono (owner MCDA: upload DejaVu to Penpot 450, vs token-only or keep Noto 315). Component SVGs dropped (they load fonts from the local Penpot). Found while re-shooting: the Running tab table overflows at 320 px, #132.
- Round 2 (1 Must): the re-shoot ran in the desktop session (Ubuntu Sans for `system-ui`, colour management); re-shot with a clean environment and `--force-color-profile=srgb`, the token colours are exact again.
- Docs only: no source or test changes.
- Next: #131 (doc coverage in the gate), #127, #132, then #129 after the #554 verdict.

## 2026-11-20 — #135: the redesign brief

- #128 merged as PR #133 (merge `ba82569`).
- Owner decision 2026-11-20: full redesign of the dashboard, run as a design study in Penpot before any code; epic #134, eight steps (#135 to #142), one chat each, validated one by one. The open UI issues (#127, #132, #88, #89, #91, #82, #61, #41, #68, #64) feed the study instead of being fixed one by one.
- Step 1: `docs/architecture/design/brief.md`, from an owner interview in three rounds, validated by the owner.
- Use scene: a quick look from the tray, a few times a day. Task order: see the state, then act when it is not the wanted one, then diagnose.
- Owner MCDA: scope B, current screens plus #41, #61 and #68, tray menu out (435, vs 400 with the tray, 355 current screens only); ambition A, replacement world (425, vs 330 new composition, 250 polish).
- Needs ranked Must / Should / Nice (16 lines); the owner set V4 Running data Should, A5 actions menu Should, D2 logs Must, O2 pin editing in the interface Nice.
- Leading principle restated by the owner: minimal interface, buttons and fields shown from the previous click; the brief reads it as "a control that does not apply is absent, not disabled".
- Measured on the workstation: 12 Compose projects (2 running), 7 pin entries, 4 groups, 24 containers outside Compose (11 running).
- Found: the window opens at 720 × 520 px, while the capture of #128 used 960 and 320 px; open question for the audit.
- Adversarial review round 1 (2 Must): the logs window (#68) and the pin editing (O2) contradicted ADR-0008 and spec § 2 without saying so; both are now recorded as decisions that stay, with their open question. The disabled buttons of spec UC1 and UC8 are listed as superseded by the leading principle.
- Docs only: no source or test changes, no Penpot work.
- Owner rule for the epic: the lessons of each step go to agents-skills#560 (skill design-study) and, for Penpot, agents-skills#556.
- Next: #136 (audit of the current dashboard).

## 2026-11-22 — #136: the audit of the current dashboard

- #135 merged as PR #143 (merge `c90c54b`).
- Step 2 of the design study (epic #134): `docs/architecture/design/2026-11-22-dashboard-audit.md`, 17 screenshots under `docs/architecture/design/audit/`.
- Owner MCDA on the method: fake Docker daemon for screenshots and measures, read-only count on the real Docker for the figures (445, vs 430 for the fake daemon alone and 285 for real demo stacks).
- Measured on the packaged build (own instance under Xvfb, demo stacks): overflow, targets, fonts, contrast, rows above the fold, from 320 to 960 px, light, dark and forced colours; every status, failure, pin errors, empty, Docker down, logs.
- Score 18/40 on eight axes; 35 findings, 11 Must, 19 Should, 5 Nice. The default window shows 3 services of 8; 40 % of the buttons are disabled at rest; the name is squeezed from 440 to 600 px; zoom is not reachable; red marks "stopped" as well as "failed".
- Issues: #127, #132, #88 point 1, #89, #91 and #82 confirmed; #64 not reproduced (fast backlog only); #88 point 2 obsolete since #98.
- Workstation today: 11 Compose projects, 8 rows listed in 4 groups, 19 containers outside Compose, 27 listening ports.
- Owner MCDA, Q1: the study targets a default window of 720 × 640 px, widths 320, 720 and 960 px (430, vs 390 for 720 × 520 and 375 for 960 × 640). Q2: 8 services visible without scrolling (420, vs 380 for 10 and 295 for 12). Both recorded in the brief.
- Pre-push review: three adversarial rounds, gate open; 2 Must fixed (the Q1 sensitivity check was wrong: A leads when the footprint weighs more than twice S1; follow-up lists incomplete). The owner confirmed B for Q1 with the corrected check. Two Nice left in #145.
- Docs only: no source or test changes, no Penpot work.
- Next: #137 (benchmark of comparable container dashboards).

## 2026-12-27 — #151: the gate and the nightly green again

- Owner decision 2026-12-26: the full audit and redesign continue epic #134, extended (MCDA 440, vs 335 for a restart from a blank page and 255 for direct UI fixes; weights 30/25/20/15/10). Order: this fix, PR #147, whole-project audit, #131, UX test bench, #137 to #142, prototype and tests, specification, code, design QA. The brief and the audit #136 are kept and amended.
- Found: no PR could merge, `pnpm audit` had 2 critical and 25 high advisories, all in build and test tooling (`--prod` clean). The nightly had been red since 2026-11-20 (TruffleHog) and 2026-12-02 (advisories).
- Dependencies: vite 8.4.4; overrides tar 8.1.10, cross-spawn 7.1.2, ws 8.23.4, each at least 5 days old. tar 8 is forced over the `^7.5.7` of electron-builder 26.18.0, the latest release: to drop once it moves. Limit: node-gyp's header download fails under tar 8, so revisit before adding a native dependency (none today). `pnpm dist` with an empty electron-builder cache passes: tar 8 extracts its 7zip archive.
- TruffleHog: both hits were the same Penpot page id. `.penpot` files are excluded there, and `just secrets` pipes the unpacked content of every version in the history to gitleaks. A planted fake token showed that `gitleaks git --max-archive-depth` and `gitleaks dir` both miss it.
- `scripts/test-local-ci.sh` printed the caller's `SONAR_TOKEN` when that variable was exported; it now unsets it.
- Eight moderate advisories remain (minimatch, semver), under the threshold.
- Next: owner decision on PR #147.

## 2026-12-27 — Full project audit

- Report: `docs/architecture/qa/2026-12-27-full-project-audit.md`, on `main` at `19b0a76`. Report only: no code change, no issue created.
- Method: static checks, then the packaged app driven over CDP against a real Docker 29.10.2 and Compose 5.8.1 in a cloud container.
- 19 findings: 2 Must, 9 Should, 8 Nice. The Must: Start and Restart drop the project's `--env-file` (label `environment_file`, already noted on 2026-10-23 for the sonarqube stack), and Restart leaves the services of a Compose profile down. In both cases the row shows `on`.
- #64: the slow backlog is not reproduced, but Reopen from the top of the panel shows the oldest lines, and a busy log cannot be read back.
- Reviewed by a fresh reviewer; each remark was checked, by a new test when possible, before it was applied.
- Not run there: `just gate`, SonarQube, Orca, the real tray. The report lists them for the owner's machine.
- Next: owner decision on the eleven proposed issues and their order.
