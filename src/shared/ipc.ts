// Contract between the main process and the preload / renderer (class diagram 07): types plus
// the `IPC` channel names. Main-process code is only reached through `import type`, so none of
// it ends up in the preload or renderer bundles.
import type { BackgroundPort, Controls, ServiceStatus } from '../main/domain/types'

/** A failed command: which one, and the last lines of its Compose output (one per line). */
export interface CommandFailure {
  readonly operation: keyof Controls
  readonly message: string
  /** Counts failures across the controller: a repeat of the same text is still a new failure. */
  readonly occurrence: number
}

/** One dashboard / tray row. The renderer only ever sends `id` back. */
export interface ServiceView {
  readonly id: string
  readonly displayName: string
  readonly workingDir: string
  readonly status: ServiceStatus
  readonly controls: Controls
  /** The pin has a validated `url` (spec UC5); the URL itself never leaves the main process. */
  readonly hasUrl: boolean
  /** What the row must explain: invalid labels, conflict, missing folder or unresolved name. */
  readonly reason: string | null
  /** The last Start, Stop or Restart that failed (#85), cleared by the next one; `null` otherwise. */
  readonly failure: CommandFailure | null
  /** The pin's groups (issue #77), empty without one: the list is laid out by group (#98). */
  readonly groups: readonly string[]
}

/** The services with the Docker and pin-file status, shared by the dashboard and the tray, pushed whole. Plain data only: it crosses IPC and is compared as JSON. */
export interface ControllerState {
  /** `false` while Docker cannot be reached (and before the first snapshot): every control is off (spec §4). */
  readonly dockerAvailable: boolean
  /** The observer's message while unavailable, `null` otherwise. */
  readonly dockerReason: string | null
  /** Pin-file problems, shown as a banner; the last valid pins stay in use. */
  readonly pinErrors: readonly string[]
  readonly services: readonly ServiceView[]
  /** Groups declared by the listed services' pins (issue #77), sorted; empty → no group control. */
  readonly groups: readonly string[]
  /** The user's home folder, so the sandboxed renderer can show paths as `~/…`. */
  readonly homeDir: string
}

/** UC4 container row. */
export interface ContainerRow {
  readonly name: string
  readonly image: string
  readonly state: string
  readonly health: string | null
  readonly project: string | null
}

/** UC4: every container and every listening TCP port, read on demand. `ports` is empty when the port scan failed. */
export interface BackgroundView {
  readonly containers: readonly ContainerRow[]
  readonly ports: readonly BackgroundPort[]
}

/** A container the logs panel can follow (UC7). */
export interface LogContainer {
  readonly id: string
  readonly name: string
}

/** The open logs panel (UC7, diagram 14), pushed whole. */
export interface LogsState {
  readonly serviceId: string
  /** The followed container; `null` when the service has none yet. */
  readonly containerId: string | null
  /** The service's containers, for the picker. */
  readonly containers: readonly LogContainer[]
  /** Clean text lines, the last ones only (`MAX_LOG_LINES`). */
  readonly lines: readonly string[]
  /** Why the stream is not (or no longer) followed; `null` while it is. */
  readonly ended: string | null
}

/**
 * What the preload script exposes on `window.dockNRoll`. Subscribe with `onStateChanged`
 * before calling `getState`, or a push in between is missed. `start` / `stop` / `restart` resolve once the
 * command ends, also when refused: the outcome is only in the next pushed state.
 */
export interface DockNRollApi {
  /** `null` when the main process refuses the caller (not the dashboard frame). */
  getState(): Promise<ControllerState | null>
  start(id: string): Promise<void>
  stop(id: string): Promise<void>
  restart(id: string): Promise<void>
  /**
   * UC8 / UC9: start / stop every listed member of the group. Resolves once all settle; an
   * unknown name is a no-op and a member's failure shows on its own row, never as a rejection.
   */
  startGroup(name: string): Promise<void>
  stopGroup(name: string): Promise<void>
  openUrl(id: string): Promise<void>
  /** `null` when the main process refuses the caller. */
  listBackground(): Promise<BackgroundView | null>
  /** Returns the unsubscribe function. */
  onStateChanged(callback: (state: ControllerState) => void): () => void
  /**
   * UC7: follows a container of the service (`containerId` only if it belongs to it, else the
   * first running one, else the first). Subscribe with `onLogsChanged` first: the state only comes as a push.
   */
  openLogs(serviceId: string, containerId: string | null): Promise<void>
  closeLogs(): Promise<void>
  /** `null` once the panel is closed. Returns the unsubscribe function. */
  onLogsChanged(callback: (state: LogsState | null) => void): () => void
}

/** Channel names. `stateChanged` and `logsChanged` are pushes to the renderer; the others are calls it makes. */
export const IPC = {
  getState: 'dock-n-roll:get-state',
  start: 'dock-n-roll:start',
  stop: 'dock-n-roll:stop',
  restart: 'dock-n-roll:restart',
  startGroup: 'dock-n-roll:start-group',
  stopGroup: 'dock-n-roll:stop-group',
  openUrl: 'dock-n-roll:open-url',
  listBackground: 'dock-n-roll:list-background',
  stateChanged: 'dock-n-roll:state-changed',
  openLogs: 'dock-n-roll:open-logs',
  closeLogs: 'dock-n-roll:close-logs',
  logsChanged: 'dock-n-roll:logs-changed'
} as const
