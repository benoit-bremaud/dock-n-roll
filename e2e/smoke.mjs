// E2E smoke of the packaged app (ADR-0010, diagram 10): run under a display, e.g. `xvfb-run -a pnpm e2e:smoke`.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { FuseV1Options, FuseState, getCurrentFuseWire } from '@electron/fuses'
import { chromium } from 'playwright-core'

const BINARY = resolve(process.argv[2] ?? 'dist/linux-unpacked/dock-n-roll')
const DASHBOARD_URL = 'app://dashboard/index.html'
const TRAVERSAL_URL = 'app://dashboard/..%2f..%2fetc%2fpasswd'
const TIMEOUT_MS = 30_000
const DICTIONARY_WAIT_MS = 5_000
const NARROW_VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 }
]
// Hosts Chromium's spellchecker fetches its dictionary from (#95).
const GOOGLE_DICTIONARY_HOSTS = /gvt1\.com|dl\.google\.com/
const SMOKE_CONTAINERS = [
  {
    id: 'smoke-web',
    name: 'smoke-web-container-with-an-intentionally-long-name',
    image: 'registry.example.test/dock-n-roll/web-application-with-a-long-image-tag:latest'
  },
  {
    id: 'smoke-worker',
    name: 'smoke-background-worker-container-with-an-intentionally-long-name',
    image: 'registry.example.test/dock-n-roll/background-worker-with-a-long-image-tag:latest'
  },
  {
    id: 'smoke-database',
    name: 'smoke-primary-database-container-with-an-intentionally-long-name',
    image: 'registry.example.test/dock-n-roll/postgresql-database-with-a-long-image-tag:latest'
  }
]

/** A port free at the time of the call, for the CDP endpoint. */
function freePort() {
  return new Promise((done, fail) => {
    const server = createServer()
    server.once('error', fail)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => done(port))
    })
  })
}

/**
 * Serves a deterministic Docker Engine API on a private Unix socket for the packaged-app smoke.
 * A persistent events stream plus real list/inspect responses exercises the observer without
 * depending on the developer's Docker daemon or containers.
 */
async function startFakeDocker(socketPath) {
  const streams = new Set()
  const server = createHttpServer((request, response) => {
    const path = (request.url ?? '/').split('?', 1)[0]
    const json = (status, body) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }

    if (path === '/v1.47/events') {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.flushHeaders()
      streams.add(response)
      response.on('close', () => streams.delete(response))
      return
    }
    if (path === '/v1.47/containers/json') {
      json(200, SMOKE_CONTAINERS.map(({ id }) => ({ Id: id })))
      return
    }

    const id = /^\/v1\.47\/containers\/([^/]+)\/json$/.exec(path)?.[1]
    const container = SMOKE_CONTAINERS.find((candidate) => candidate.id === id)
    if (container === undefined) {
      json(404, { message: 'No such container' })
      return
    }
    json(200, {
      Id: container.id,
      Name: `/${container.name}`,
      Config: {
        Image: container.image,
        Labels: { 'com.docker.compose.project': 'smoke' }
      },
      State: { Status: 'running', ExitCode: 0, OOMKilled: false },
      NetworkSettings: { Ports: {} }
    })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(socketPath, resolve)
  })

  return async () => {
    for (const stream of streams) stream.end()
    streams.clear()
    await new Promise((resolve) => server.close(() => resolve()))
  }
}

function check(condition, message) {
  if (!condition) throw new Error(`smoke: ${message}`)
  console.log(`ok - ${message}`)
}

async function checkRunningTab(page, width, expectedLayout) {
  await page.getByRole('tab', { name: 'Running' }).click()
  const selector = '#panel-running table[aria-labelledby="running-containers"] tbody tr'
  await page.locator(selector).first().waitFor({ timeout: TIMEOUT_MS })

  const expectedNames = SMOKE_CONTAINERS.map(({ name }) => name)
  const running = await page.evaluate(() => {
    const panel = globalThis.document.querySelector('#panel-running')
    const app = globalThis.document.querySelector('.app')
    if (!(panel instanceof globalThis.HTMLElement) || !(app instanceof globalThis.HTMLElement)) return null
    const table = panel.querySelector('table[aria-labelledby="running-containers"]')
    if (!(table instanceof globalThis.HTMLElement)) return null

    const contentRight = app.getBoundingClientRect().right -
      Number.parseFloat(globalThis.getComputedStyle(app).paddingRight)
    const elements = [panel, ...panel.querySelectorAll('*')]
    const overflowing = elements.filter((element) => {
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && rect.right > contentRight + 1
    }).map((element) => `${element.tagName.toLowerCase()}.${String(element.className || '')}`)
    const containerNames = [...table.querySelectorAll('tbody tr')].map(
      (row) => row.querySelector('td')?.textContent?.trim() ?? ''
    )
    return {
      tableLayout: globalThis.getComputedStyle(table).tableLayout,
      containerNames,
      overflowing
    }
  })

  const missing = running === null ? expectedNames : expectedNames.filter((name) => !running.containerNames.includes(name))
  check(running !== null && missing.length === 0, `Running tab shows all fake Docker containers at ${width} px${missing.length ? `: missing ${missing.join(', ')}` : ''}`)
  check(running !== null && running.tableLayout === expectedLayout, `Running tab uses ${expectedLayout} table layout at ${width} px`)
  check(running !== null && running.overflowing.length === 0, `Running tab stays inside the content width at ${width} px${running?.overflowing.length ? `: ${running.overflowing.join(', ')}` : ''}`)
  await page.getByRole('tab', { name: 'Services' }).click()
}

/** Retries the CDP connection while the first instance starts. */
async function connect(endpoint) {
  const deadline = Date.now() + TIMEOUT_MS
  for (;;) {
    try {
      return await chromium.connectOverCDP(endpoint)
    } catch (error) {
      if (Date.now() > deadline) throw error
      await delay(250)
    }
  }
}

/** Stops a child process and waits for it, so its files are closed before cleanup. */
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const exited = once(child, 'exit')
  child.kill()
  await exited
}

/** Rejects as soon as the app exits, so a crash fails fast with its exit code. */
function failOnExit(child) {
  return once(child, 'exit').then(([code, signal]) => {
    throw new Error(`smoke: the app exited early (code ${code}, signal ${signal})`)
  })
}

async function main() {
  const fuses = await getCurrentFuseWire(BINARY)
  check(fuses[FuseV1Options.GrantFileProtocolExtraPrivileges] === FuseState.DISABLE, 'fuse GrantFileProtocolExtraPrivileges is off')

  const configHome = await mkdtemp(join(tmpdir(), 'dock-n-roll-smoke-'))
  // A pinned entry in a group: the pin file reaches the dashboard whether Docker runs or not (#77).
  // Its url adds `Open ↗`, shown only with a url: the reflow check below (#84) needs that
  // fifth action, the widest row, and fails if it is gone.
  await mkdir(join(configHome, 'dock-n-roll'))
  await writeFile(join(configHome, 'dock-n-roll', 'services.yaml'), 'services:\n  - workingDir: /nonexistent/smoke\n    url: http://localhost:9\n    pinned: true\n    groups: [QA]\n')
  const dockerSocket = join(configHome, 'docker.sock')
  let stopDocker = async () => {}
  let browser
  let first
  let second
  try {
    stopDocker = await startFakeDocker(dockerSocket)
    const env = {
      ...process.env,
      XDG_CONFIG_HOME: configHome,
      DOCKER_HOST: `unix://${dockerSocket}`
    }
    const port = await freePort()
    const netLog = join(configHome, 'net-log.json')
    first = spawn(BINARY, [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', `--log-net-log=${netLog}`], { env, stdio: 'inherit' })
    const crashed = failOnExit(first)
    crashed.catch(() => undefined)
    browser = await Promise.race([connect(`http://127.0.0.1:${port}`), crashed])
    const context = browser.contexts()[0]
    const opened = context.waitForEvent('page', { timeout: TIMEOUT_MS })
    // A second launch hits the single-instance lock: the first one opens the dashboard.
    second = spawn(BINARY, [], { env, stdio: 'inherit' })
    const page = await Promise.race([opened, crashed])

    const errors = []
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('pageerror', (error) => errors.push(error.message))
    // Reload with the listeners attached so load-time errors (CSP included) are caught.
    await page.reload({ waitUntil: 'load' })

    check(page.url() === DASHBOARD_URL, `page URL is ${DASHBOARD_URL}`)
    check((await page.title()) === 'dock-n-roll', 'title is dock-n-roll')
    await page.locator('#root > *').first().waitFor({ timeout: TIMEOUT_MS })
    console.log('ok - React root renders')
    const state = await page.evaluate(() => window.dockNRoll.getState().then(() => 'answered'))
    check(state === 'answered', 'window.dockNRoll.getState() answers')
    await page.waitForFunction(
      () => globalThis.window.dockNRoll.getState().then((current) => current.dockerAvailable),
      null,
      { timeout: TIMEOUT_MS }
    )
    check(true, 'the fake Docker daemon is connected before the Running tab test')
    await page.locator('details.group', { hasText: 'QA' }).locator('.service').first().waitFor({ timeout: TIMEOUT_MS })
    console.log('ok - the pin file group shows as a section holding its member (#98)')
    // Keep content-sized columns at the default width; fix table layout only below 360 px.
    await page.setViewportSize({ width: 720, height: 520 })
    await checkRunningTab(page, 720, 'auto')

    // WCAG 1.4.10 Reflow (#84): 320 px wide is also a 640 px window at 200 % zoom. The viewport
    // is emulated over CDP; a clipped button would not widen the page, so each is checked too.
    for (const { width, height } of NARROW_VIEWPORTS) {
      await page.setViewportSize({ width, height })
      const { overflow, fits } = await page.evaluate(() => {
        const root = globalThis.document.documentElement
        const buttons = root.querySelectorAll('details.group .service__actions button')
        // Both edges: without wrapping, right-aligned buttons slip off the left one.
        const fits = [...buttons].map((button) => {
          const { left, right } = button.getBoundingClientRect()
          return left >= 0 && right <= root.clientWidth
        })
        return { overflow: root.scrollWidth - root.clientWidth, fits }
      })
      check(overflow <= 0, `no horizontal scroll at ${width} px (#84)${overflow > 0 ? `: ${overflow} px over` : ''}`)
      check(fits.length === 5 && fits.every(Boolean), `the five actions fit at ${width} px (#84)`)
      await checkRunningTab(page, width, width < 360 ? 'fixed' : 'auto')
    }
    // Checked before the 404 probe, which Chromium logs as a failed resource.
    check(errors.length === 0, `no console or CSP error${errors.length ? `: ${errors.join(' | ')}` : ''}`)
    const statusOf = (url) => page.evaluate((target) => fetch(target).then((response) => response.status), url)
    // A served page answering 200 proves the 404 below comes from the handler, not a failed fetch.
    check((await statusOf(DASHBOARD_URL)) === 200, `${DASHBOARD_URL} answers 200`)
    check((await statusOf(TRAVERSAL_URL)) === 404, `${TRAVERSAL_URL} answers 404`)
    // Chromium requested its spellcheck dictionary from a Google host about 3 s after launch (#95).
    // The net log records the request itself, so a blocked or slow download cannot hide it.
    await delay(DICTIONARY_WAIT_MS)
    await stop(second)
    await stop(first)
    // A log cut short by an unclean exit is not valid JSON: it must not pass as a clean one.
    const log = await readFile(netLog, 'utf8')
    check(Array.isArray(JSON.parse(log).events), 'the net log was flushed on exit')
    check(!GOOGLE_DICTIONARY_HOSTS.test(log), 'no request to a Google dictionary host (#95)')
  } finally {
    await browser?.close().catch(() => undefined)
    // The app writes to its config dir until it exits: remove it afterwards.
    await stop(second)
    await stop(first)
    await stopDocker()
    await rm(configHome, { recursive: true, force: true })
  }
}

// A hang anywhere (evaluate, reload) fails the job instead of blocking the gate.
setTimeout(() => {
  console.error('smoke: global timeout')
  process.exit(1)
}, 3 * TIMEOUT_MS).unref()
await main()
