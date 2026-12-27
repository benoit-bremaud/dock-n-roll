# Full project audit, 2026-12-27

- **Baseline**: `main` at `19b0a76` (PR #152 merged), version 1.1.0
- **Scope**: architecture, tests, Electron security, performance, spec and 19 diagrams against the code,
  screen reader accessibility, slow log backlog (#64)
- **Rules**: report only. No source, test, spec or diagram was changed, and no issue was created or closed
- **Environment**: cloud container (Ubuntu, Xvfb), Docker Engine 29.10.2 and Compose 5.8.1, both real.
  No GNOME session, no SonarQube
- **Related**: epic #134, [October full QA](2026-10-24-full-installed-main.md),
  [dashboard audit #136](../design/2026-11-22-dashboard-audit.md)

## 1. Summary

The project is in good shape: 659 tests pass, coverage is about 97 % of statements, Semgrep reports nothing,
no known vulnerability ships in the app, and the Electron hardening matches the documentation.

Most of the defects sit where the tests stop: the unit tests use a fake `docker` binary, the smoke test runs no
Docker action, and nothing checks focus or announcements. Driving the packaged app against a real Docker brought
them out.

| Severity | Count | Findings |
|---|---|---|
| 🔴 Must | 2 | F01, F02 |
| 🟡 Should | 9 | F03 to F11 |
| 🔵 Nice | 8 | F12 to F19 |

Severity follows the project's scale. **Must**: the app silently does something wrong to the developer's
stack. **Should**: wrong or missing information, blocked reading, accessibility failure, or drift that
misleads the next change. **Nice**: small or unlikely effect.

What matters most:

1. **Restart can bring back a different stack without a word**: the `--env-file` is dropped (F01), and services
   started through a profile stay down (F02). In both cases the row shows `on`.
2. **The status is wrong in ordinary cases**: "Start failed" on a healthy stack with a quick init job (F03), and
   `on` when a service has stopped with code 0 (F10).
3. **After a renderer crash the dashboard stays dead** until the app is restarted (F05).
4. **A busy log cannot be read back, and Reopen can land on the oldest line** (F06). The second case looks like #64.
5. **A screen reader user hears failures, but not status changes**, and loses their place after Start (F07, F08).

## 2. Method

"Reproduced" means seen on the packaged app (`dist/linux-unpacked`), driven over CDP, with real containers.
"Command" means a `docker compose` command was run by hand, the app's own unless stated. "Read" means found in the
code and not triggered.

F01, F02, F03, F10 and the Reopen case of F06 were reproduced on a build of `19b0a76`. The other reproductions used
a build of `0b21137`, whose `src/` is identical (PR #152 changed dependencies and tooling only).

| Check | Result |
|---|---|
| ESLint, TypeScript | pass |
| Vitest with coverage | 659 passed, 1 skipped; statements 97.26 %, branches 92.71 %, functions 97.95 %, lines 98.53 % |
| Semgrep 1.182.1 (`p/javascript`, `p/typescript`, `p/react`) | 0 findings, 74 rules, 90 files |
| `pnpm audit` | 0 critical, 0 high, 8 moderate (development only); `--prod` clean |
| `pnpm dist` | pass, `.deb` of 99.9 MB |
| `pnpm e2e:smoke` on that build | pass |
| `scripts/test-attest.sh`, `scripts/test-local-ci.sh` | 22 and 68 cases passed |
| `just secrets` (gitleaks, full history and every `.penpot` version), TruffleHog, Trivy on the lockfile (HIGH, CRITICAL), typos, ShellCheck | clean |
| axe-core 4.14.1, Services and Running tabs (log panel not scanned, see #94) | 0 violations, 0 incomplete |
| Hand-made mutations in a scratch copy | 14 of 16 detected (F11) |

Not run: `just gate` as a whole and SonarQube (both need the owner's machine), and the flaky test
of #144 under load.

## 3. Findings

### 🔴 F01 — Start and Restart drop the project's `--env-file`

- **Where**: `src/main/domain/compose-args.ts:39-50`, `src/main/domain/compose-labels.ts:4-7`
- **Reproduced**: a project started with `docker compose --env-file qa.env up -d` had `PW=from-qa-env` in
  its container. After Restart in the dashboard: `PW=default`, status `on`, no failure and no warning.
- **Cause**: Compose records the file in the label `com.docker.compose.project.environment_file`. The app
  reads the project, working dir and config files labels, not this one.
- **Impact**: a database password, a port or an image tag can change without notice. When the variable has no
  default, Compose fails instead: `PROJECT_LOG.md:467-469` records that case on the owner's SonarQube stack.
- **Fix idea**: read the label, validate it like `config_files`, pass one `--env-file=` per path, and treat a
  missing file as `missing`. The label is per container, so the containers of one project may disagree: refuse with a
  reason rather than merge. The spec (UC1, UC6, R4) and ADR-0002 need the same change.
- **Read**: `config_files` is merged today as a union over the containers (`service-catalog.ts:20-24`), so an override
  file dropped by the developer could come back through a container that was not recreated.

### 🔴 F02 — Services started through a Compose profile stay down after Restart

- **Where**: `src/main/domain/compose-args.ts:39-61`, `src/main/controller/service-controller.ts:407-427`
- **Reproduced**: a project started with `--profile debug` runs `web` and `debug`. Restart in the dashboard stops
  both, starts `web` only, and the row shows `on` with no failure.
- **Cause**: the stop works by project label and reaches every container; the `up` does not name the profile.
- **Variant**: when the lost service exits with another code than 0 (143 in the test), the row reads `partial`, and
  the app's `up`, repeated by hand, does not bring the service back.
- **Workaround, reproduced**: with `COMPOSE_PROFILES=debug` in the project's `.env`, Restart keeps the service.
- **Note**: no label on the containers names the profiles, and ADR-0002 (line 41) removes the inherited
  `COMPOSE_PROFILES` on purpose. This needs a decision: a `profiles` key in the pin file, starting the
  services that were running before the stop, or documenting the `.env` way.

### 🟡 F03 — "Start failed" on a stack that started

- **Where**: `src/main/domain/compose-args.ts:45-48`, `src/main/controller/service-controller.ts:375-383`
- **Reproduced**: with a `web` service and an independent `init` job that exits 0 at once, Restart shows
  `on` together with "Restart failed: … container oneshot3-init-1 exited (0)".
- **Command**: `up -d --wait` exited 1 in 12 runs of 12. With
  `depends_on: {init: {condition: service_completed_successfully}}` it exited 0 in 12 of 12. With a job
  lasting 1 s it is a race: 0 failures in a series of 12, one failure seen in an earlier run.
- **Contradicts**: spec §3 counts such a container as *done*. ADR-0002 (line 58) and ADR-0005 (line 45) left
  this behaviour to verify; it was not.
- **Fix idea**: after a non-zero exit, decide from the containers, not from the row status: no failure when each one
  runs or exited 0. Read them again first, since the snapshot can lag behind the command (#87), and a `healthUrl` gate
  makes the row `starting` at that moment.

### 🟡 F04 — A plain Start does not check that the folder still exists

- **Where**: `src/main/controller/service-controller.ts:389-429` (`canUp` runs for the second step of a Restart only)
- **Reproduced**: folder moved while the service was `off`. The row stayed `off` with Start enabled; the click
  gave "Start failed: spawn docker ENOENT", which points at Docker, and only then `missing`.
- **Contradicts**: spec UC3 (line 121: "checked at each resync and before each start") and the note of diagram 12
  ("Like a plain Start, no `up` once … the folder … is missing").

### 🟡 F05 — A crashed renderer is never recovered

- **Where**: `src/main/index.ts:47-91`; there is no `render-process-gone` handler
- **Reproduced**: after `Page.crash`, "Open dashboard" shows the same dead page. The tray process keeps
  running, so only Quit and relaunch helps.
- **Related**: #86 is the same function with a destroyed window. One fix can cover both. The log
  stream is also left open by a crash (read).

### 🟡 F06 — A busy log cannot be read back

- **Where**: `src/renderer/src/components/LogPanel.tsx:38-42,79`, `src/main/domain/log-lines.ts:36`
- **Reproduced**: scrolled up in a full buffer at 20 lines/s, `scrollTop` stayed at 2000 while the first visible
  line went from tick 790 to tick 870 in 4 s.
- **Cause**: the 500-line cap removes lines at the top and the panel replaces the whole text, so a fixed scroll
  position shows newer lines.
- **Reproduced, second case**: with a stopped container and the panel scrolled to the very top, Reopen shows the 500
  lines from the oldest one (`scrollTop` 0 of 8794). `reopen()` (lines 44-46) never resets `following`; choosing
  another container goes through the same function (read). This is the symptom of #64.
- **Fix idea**: follow again on Reopen and on a container change. Hold the visible text while the reader is scrolled
  up, with a "N new lines" control to resume.

### 🟡 F07 — Status changes are not announced (WCAG 4.1.3)

- **Where**: `src/renderer/src/components/ServiceRow.tsx:61`, `src/renderer/src/components/LogPanel.tsx:63`
- **Reproduced**: a Stop that reached `off` caused 0 changes in any live region. Among service events, only
  failures are announced (`FailureAnnouncer`, #85); Docker outages and pin errors have their own alert.
- **Read**: the end of a log stream is also outside any live region.
- **Limit**: observed in the DOM. What Orca says must be confirmed in a real session (section 8).

### 🟡 F08 — Keyboard focus is lost after Start, Stop and Restart

- **Where**: `src/renderer/src/components/ServiceRow.tsx:69-77`
- **Reproduced** with Start: the pressed button becomes `disabled` and `document.activeElement` is `BODY`.
  Stop and Restart use the same pattern (read).
- **Fix idea**: move the focus to the row's next enabled button, or use `aria-disabled` for every refused action.
  Doing it only while the operation is pending is not enough: Start stays refused once the service is `on`.

### 🟡 F09 — A first start that has to build or download is killed after 200 s

- **Where**: `src/main/adapters/compose-runner.ts:26-27,120-129`
- **Command**: `--wait-timeout` does not cover the build. With `--wait-timeout=3` and a build of 12 s, `up` exited 0
  after 13 s.
- **Read**: the app stops the whole command after 200 s, a value chosen as "longer than `--wait-timeout=180`". A
  pinned project whose images take longer to build or pull therefore ends with "timed out after 200 s". The kill itself
  was not triggered.
- **Fix idea**: a longer limit for `up`, or a separate `pull` / `build` step with its own limit.

### 🟡 F10 — A service that stopped with code 0 leaves the project `on`

- **Where**: `src/main/domain/derive-status.ts:21-23,60`, spec §3
- **Reproduced**: with two long-running services, stopping one from a terminal (exit code 0) left the row `on`.
- **Cause**: the spec counts every container that exited 0 as a finished job while another one runs. The app
  follows the spec; the rule is too wide.
- **Fix idea**: owner decision. Options: show "1 of 2 running" next to the status, or use the restart policy and the
  `depends_on` label to tell jobs from services.

### 🟡 F11 — The tests never meet a real Docker

- **Where**: `e2e/smoke.mjs` (no service action); `src/main/index.ts` is excluded from coverage (`vitest.config.ts`)
- **Evidence**: 659 tests and the smoke pass with F01 to F04 present. F05 and #86 sit in the excluded file.
- **Mutations**: 16 faults were put into a scratch copy, one at a time. Two survived: the log panel always
  jumping to the end (`LogPanel.tsx:41`; `isFollowing` is tested, its use is not), and the removal of
  the "port scan failed" console line (`background-monitor.ts:23`, minor).
- **Fix idea**: a small opt-in suite against real Compose projects (env file, one-shot job, profile, missing
  folder), skipped when Docker is absent, plus one scroll test for the panel.

### 🔵 Nice

| # | Finding | Where | Evidence |
|---|---|---|---|
| F12 | A failed port scan reads "No listening port."; the error goes to the console only. Diagram 09 says a failed scan is "said in words". Same family as #91 | `background-monitor.ts:19-24`, `RunningTab.tsx:67-68` | Reproduced, `ss` absent |
| F13 | `aria-controls` of the inactive tab points to an element that does not exist | `App.tsx:112,126` | Reproduced |
| F14 | Compose output is decoded chunk by chunk, so a multibyte character split between two chunks is garbled | `compose-runner.ts:101` | Read |
| F15 | The Engine API version is fixed at `/v1.47`; an older daemon refuses a newer version. README gives no minimum | `docker-observer.ts:7`, `README.md:12` | Read |
| F16 | Each recomputation runs `stat` on every service. On a hung mount the chain waits up to 2 s, but the `stat` is not cancelled and keeps its libuv thread. After a few recomputations the pool (4 threads by default) could be full, and healthy services would read `missing` too | `file-probe.ts:6-16`, `with-timeout.ts`, `service-controller.ts:284-293` | Read |
| F17 | `.banners:empty { display: none }` hides the alert region until its first message, which some screen readers then miss | `global.css:157-159`, `Banners.tsx:18` | Read, needs Orca |
| F18 | Top-level navigation and new windows are blocked, but not navigation inside a sub-frame (`will-frame-navigate`), which rests on the CSP alone. Defence in depth, no exploit known | `src/main/index.ts:61-64` | Read |
| F19 | Quitting during a Restart skips the `up`, so the stack stays stopped with no notice. Deliberate and tested, but undocumented for the user | `service-controller.ts:386,419` | Read |

## 4. Architecture

The layers of diagram 03 hold: the domain is pure, adapters are injected, the renderer sends only ids and group names,
and the status is one pure function. Three points for the next refactor, none urgent:

- `service-controller.ts` is 529 lines in a single closure. It holds commands, name resolution, health gates,
  crash notices and publishing. #41, #87 and F01 to F04 all touch it.
- `log-session.ts:1` imports a runtime constant (`STREAM_ENDED`) from an adapter. The other controller imports
  from adapters are types only, and lint has no rule for this layer (`eslint.config.mjs` covers domain and adapters).
- `src/shared/ipc.ts:4` takes its types from `src/main/domain/types`, so the contract depends on the main process.

The 11 ADRs still describe the product, with these exceptions: ADR-0002 line 52 says the timeout cause comes
"ahead of the CLI output", while the code puts it last since #85; ADR-0002 line 14 and
ADR-0004 line 34 say `execFile`, the code uses `spawn`; ADR-0002 lines 20-21 run a never-started pin without
`--project-name`, the code always passes it; ADR-0004 lines 22-24 pin electron-vite 5 and Vite 7 at most, the project
uses 6 and 8; ADR-0001 line 28 announces about 150 MB of memory (section 5).

## 5. Security and performance

**Security: no exploitable defect found.** Checked in the code: `contextIsolation`, `sandbox`, no Node
integration, permissions denied, exact trusted-sender check on every IPC call, strict CSP, `app://` confined to the
renderer folder, no shell, `http(s)` URLs only. The smoke confirms the 404 on path traversal and the disabled
`file:` fuse. Electron is 44.9.3, one major behind: PR #119 is open. F18 is the only addition.

| Measure (Xvfb) | Value |
|---|---|
| First rows visible after launch | about 0.43 s |
| Main process, idle | about 0 % CPU |
| Log at 20 lines/s | about 5 % main, 8 % renderer |
| Log bursts of 20 000 lines | about 7 % main; `getState` answers in 2.0 ms at worst |
| Memory, 8 services, dashboard open | 330 MiB PSS over 7 processes |
| `app.asar` | 9.7 MB, unchanged since October (#93) |

**Performance: no defect found.** The CPU figures are indicative (other processes ran on the same machine). The
memory figure was taken alone. It is close to October's (329 MiB, with 26 services) and twice what ADR-0001
announces, so the ADR should be corrected. Many services were not measured again: October covered 1000 pins.

## 6. Spec and diagrams against the code

**Spec** (`v1-spec.md`): F01, F03 and F04 are behaviour gaps, F10 is a rule to decide. Text to update: UC1 3a omits
the resolved `--project-name` the controller always passes; UC7 does not mention that logs resume after a restart
(diagram 16); R4 says `execFile` and not that the app makes no outbound request (#106); §4 and §10 P1 do not say
that Start is refused while the Compose name is unresolved; UC8 points to "UC1 3a" for a failure, which is 4a; the
ten acceptance boxes of §7 are still unticked although V1 was accepted.

| Diagram | State | Difference |
|---|---|---|
| launcher 01 use case | ✅ | |
| launcher 02 start service | ⚠️ | `execFile` is `spawn`; a never-started pin does receive `--project-name`; the observer sends whole snapshots, not `containerChanged` |
| launcher 03 component | ⚠️ | API note lacks restart, groups and logs; log frames are an adapter (`docker-frames.ts`), not domain; `execFile`; the monitor reads containers from the controller, not from the observer; no autostart adapter, `app://` or session hardening |
| launcher 04 state | ✅ | |
| launcher 05 domain class | ⚠️ | `Controls` lacks `restart`; `PinEntry` lacks `groups` (#110); crash and log-line functions absent |
| launcher 06 Docker sync | ✅ | |
| launcher 07 controller class | ⚠️ | `containersOf`, `onRecompute`, `refresh`, `now` and `sinceMs` missing; dev sender check described as a prefix, the code compares origins |
| launcher 08 pin file change | ✅ | |
| launcher 09 dashboard | ⚠️ | "Stream ended" is "Log stream ended"; `LogPanel` to `format.ts` link and `restart(id)` missing; "no side stripe" but `global.css:165` draws one; failed scan not in words (F12); #110 |
| launcher 10 deployment | ✅ | |
| launcher 11 startup | ⚠️ | session hardening missing (#106); context says the first recomputation waits on `docker compose config`, now outside the chain (diagrams 07 and 08) |
| launcher 12 restart | ⚠️ | `execFile`; "like a plain Start" is not true (F04) |
| launcher 13 crash notification | ✅ | |
| launcher 14 logs | ⚠️ | "No reconnect … comes next (PR 4)" is out of date since diagram 16; "Stream ended" as in 09 |
| launcher 15 dashboard load | ✅ | |
| launcher 16 log session | ✅ | |
| groups 01 use case | ⚠️ | a group whose folders are all missing "offers no action", but Start all stays enabled (#94) |
| groups 02 start group | ⚠️ | old button label (#110) |
| groups 03 class | ✅ | |

✅ means no contradiction found, not that every detail is drawn.

## 7. Slow logs (#64) and earlier findings

**The slow backlog of #64 was not reproduced.** A proxy delivered the 500-line backlog one frame at a time, at 5 ms per
line, 5 ms with wrapped lines, and 20 ms per line. The panel stayed at the bottom in every sample (327 in total), and a
real container gave the same result over 40 samples. Scrolling up during the backlog stops the following, and
returning to the end resumes it. The audit #136 had tested a fast backlog only.

The same symptom does appear by another path: Reopen from the top of the panel (F06).
**Proposal**: keep #64 open and rewrite it around F06, instead of looking further for a slow backlog.

| Earlier finding | State on `19b0a76` |
|---|---|
| #84, #95 | Fixed, asserted by the smoke |
| #85, #90 | Fixed in the code |
| #82, #86, #89, #91, #92, #93, #112 | Still present in the code |
| #88 | Point 1 (summary) present; point 2 (Groups menu) obsolete since #98 |
| #94 | Partly present |
| #87, #127, #144 | Not tested here |
| #132 | Not tested here; PR #147 is open |

The table covers the October QA and the audit #136. The review follow-ups #57, #59, #63, #78 and #80 were not
rechecked one by one.

## 8. To do on the owner's machine

These need a real GNOME session or local services:

- [ ] Orca: failures, status changes, end of a log, first banner after a start (F07, F08, F17)
- [ ] Tray icon and menu under Wayland, light and dark top bar
- [ ] Start at login after a real logout, and the crash notification
- [ ] Text scaling at 125 % and 200 %, fractional display scaling, high contrast
- [ ] Installed `.deb`: AppArmor profile and Chromium sandbox
- [ ] #64: open the logs of a busy container, then Reopen from the top, and check which line shows
- [ ] F01 on real projects: `docker ps -a --format '{{.Names}} {{.Label "com.docker.compose.project.environment_file"}}'`
  shows a path after the name of each affected container
- [ ] F02 on real projects: look for `profiles:` in the Compose files
- [ ] Rootless Docker, if used
- [ ] `just gate` with SonarQube, and the nightly timer

## 9. Proposed issues (not created)

In suggested order:

| # | Title | Covers | Severity |
|---|---|---|---|
| 1 | `fix(compose): keep the project's --env-file on Start and Restart` | F01 | Must |
| 2 | `fix(compose): do not lose profile services on Restart` | F02 | Must |
| 3 | `fix(compose): do not report a failed start when a one-shot job exited 0` | F03 | Should |
| 4 | `test(compose): run the lifecycle against a real Docker when present` | F11 | Should |
| 5 | `fix(controller): check the folder and files before a plain Start` | F04 | Should |
| 6 | `fix(main): recover the dashboard after a renderer crash` (with #86) | F05 | Should |
| 7 | `fix(compose): do not kill a first start that builds or pulls images` | F09 | Should |
| 8 | `feat(status): tell a finished job from a service that stopped with code 0` | F10 | Should |
| 9 | `fix(a11y): announce status changes and keep the focus after an action` | F07, F08, F13, F17 | Should |
| 10 | `docs(architecture): align the spec, the ADRs and 10 diagrams with the code` (with #106 and the diagram part of #110) | ADR notes of section 4, sections 5 and 6 | Should |
| 11 | `chore: Nice findings from the 2026-12-27 audit` | F14 to F16, F18, F19, refactor points of section 4 | Nice |

Existing issues: rewrite #64 around F06, strike point 2 of #88, handle F12 with #91.

Items 1 to 7 do not depend on the redesign (#134) and can go first. Items 8 and 9, and #64, change the interface:
their rules (what is announced, where the focus goes, how a log pauses) belong in the redesign specification (#142),
unless the owner wants them sooner.
