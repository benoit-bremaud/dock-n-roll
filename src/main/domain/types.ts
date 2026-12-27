// Pure domain types (class diagram 05-class-domain.md). No IO, no framework.

/** Docker `State.Status`. */
export type ContainerState =
  | 'created'
  | 'running'
  | 'paused'
  | 'restarting'
  | 'removing'
  | 'exited'
  | 'dead'

/** Docker `State.Health.Status`. */
export type Health = 'starting' | 'healthy' | 'unhealthy'

/** One container port published on the host. `hostIp` is as Docker reports it: empty or a wildcard means every address. */
export interface PortBinding {
  readonly hostIp: string
  readonly hostPort: number
  readonly containerPort: number
  readonly protocol: string
}

/** One container as of its last inspect, reduced to what the app uses; replaced whole, never updated. */
export interface ContainerSnapshot {
  readonly id: string
  readonly name: string
  readonly image: string
  readonly state: ContainerState
  readonly exitCode: number | null
  /** Docker `State.OOMKilled`: the kernel killed it for lack of memory. */
  readonly oomKilled: boolean
  /** `null` when the image has no HEALTHCHECK; only meaningful while running. */
  readonly health: Health | null
  readonly labels: Readonly<Record<string, string>>
  readonly publishedPorts: readonly PortBinding[]
}

/** The Compose project a container belongs to, from its labels once validated: valid name, absolute normalized paths. */
export interface ComposeProjectRef {
  readonly name: string
  readonly workingDir: string
  readonly configFiles: readonly string[]
}

/**
 * What a container's Compose labels say (spec §10 P2). `invalid` keeps the raw labels so the
 * project stays visible, flagged, instead of disappearing.
 */
export type ComposeLabels =
  | { readonly kind: 'none' }
  | { readonly kind: 'valid'; readonly ref: ComposeProjectRef }
  | { readonly kind: 'invalid'; readonly rawProject: string; readonly rawWorkingDir: string; readonly reason: string }

/** Project names resolved by Compose for never-started pins: `workingDir → name` (spec §10 P1). */
export type ResolvedNames = ReadonlyMap<string, string>

/** One validated entry of the pin file (spec §8); `workingDir` is normalized. */
export interface PinEntry {
  readonly workingDir: string
  /**
   * Ties the pin to this Compose project whatever dir runs it (#99); `workingDir` is then where
   * Start runs while no container of that project exists in any dir. Absent → applies to every
   * project of `workingDir`.
   */
  readonly project?: string
  readonly name?: string
  readonly url?: string
  readonly healthUrl?: string
  /** Groups (profiles) this entry belongs to, started or stopped together (issue #77). */
  readonly groups?: readonly string[]
  /** Pinned services come first, in pin-file order. */
  readonly pinned: boolean
  /** Hidden services are left out of the list. */
  readonly hidden: boolean
}

/** Outcome of reading the pin file: the valid entries stay usable whatever the errors. */
export interface PinFileResult {
  readonly entries: readonly PinEntry[]
  /** One human-readable message per rejected entry or field; never thrown. */
  readonly errors: readonly string[]
}

/** One row of the list: a discovered Compose project merged with its pin, or a pin with no container yet. */
export interface Service {
  /**
   * `workingDir + "\0" + projectName`; `workingDir` alone only for a never-started pin with no
   * `project` key. Such an id changes when the first container appears: callers that track
   * pending operations key them by `workingDir` + project name, not by id.
   */
  readonly id: string
  readonly projectName: string | null
  readonly workingDir: string
  readonly configFiles: readonly string[]
  /** Relevant containers only (one-off containers excluded). */
  readonly containers: readonly ContainerSnapshot[]
  /** For a pin naming a project, `pin.workingDir` may differ from `workingDir` (#99). */
  readonly pin: PinEntry | undefined
  readonly displayName: string
  /**
   * Other discovered working dirs using the same project name. For a never-started pin: the
   * discovered dirs using the name it would start under. Non-empty means `conflict` (ADR-0003).
   */
  readonly conflictingDirs: readonly string[]
  /** Why the project cannot be controlled safely; non-null means `invalid` (spec §10 P2). */
  readonly invalidReason: string | null
}

/** A command in progress on a service. A restart has no value of its own: it is a `stop`, then a `start`. */
export type PendingOperation = 'start' | 'stop'

/**
 * Spec §3: `none` = no `healthUrl` in the pin; `waiting` / `passed` = probe result. The gate is
 * ignored by `deriveStatus` when any running container has its own HEALTHCHECK.
 */
export type HealthGate = 'none' | 'waiting' | 'passed'

/** What makes a service `missing` (spec §4): its working dir, or one of its config files. */
export interface MissingPath {
  readonly kind: 'folder' | 'compose file'
  readonly path: string
}

/** Everything `deriveStatus` and `allowedControls` depend on: same inputs, same status and controls. */
export interface StatusInputs {
  readonly containers: readonly ContainerSnapshot[]
  readonly pending: PendingOperation | null
  /** Working dir and every config file exist — checked by the adapter (IO). */
  readonly filesExist: boolean
  /** Same as `Service.conflictingDirs.length > 0`. */
  readonly conflict: boolean
  /** Same as `Service.invalidReason !== null`. */
  readonly invalid: boolean
  readonly healthGate: HealthGate
}

/** The status shown for a service (spec §4), highest precedence first; `partial` is what is left. Computed by `deriveStatus`. */
export type ServiceStatus = 'invalid' | 'conflict' | 'missing' | 'stopping' | 'starting' | 'on' | 'off' | 'partial'

/** Which commands a service accepts now. Checked again by the controller before it acts, not only by the UI. */
export interface Controls {
  readonly start: boolean
  readonly stop: boolean
  /** UC6: a stop then an `up`, so never where `up` cannot run (`missing`). */
  readonly restart: boolean
}

/** A host process, as `ss` names it. */
export interface ProcessRef {
  readonly name: string
  readonly pid: number
}

/** One listening TCP socket reported by `ss`. `address` is raw: it may be a wildcard, bracketed or carry a `%zone`. */
export interface ListeningSocket {
  readonly address: string
  readonly port: number
  /** Absent when `ss` cannot see the owner (root-owned socket, spec R3). */
  readonly process?: ProcessRef
}

/** Who listens on a port: the process `ss` saw, else the container publishing it, else `unknown`. */
export type PortOwner =
  | { readonly kind: 'process'; readonly name: string; readonly pid: number }
  | { readonly kind: 'container'; readonly name: string }
  | { readonly kind: 'unknown' }

/** UC4 port row. IPv4 and IPv6 wildcard sockets of one port share a row, under the first address seen. */
export interface BackgroundPort {
  readonly address: string
  readonly port: number
  readonly owner: PortOwner
}
