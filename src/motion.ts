import { uncorrectedAngle } from './orientation'

// Phone motion: permission, and turning raw accelerometer data into shakes.

type PermissionRequest = () => Promise<PermissionState | 'granted' | 'denied'>

let access: Promise<boolean> | null = null

// iOS only lets a page read motion sensors after the user grants permission,
// and the request must start synchronously inside a tap handler. Call this
// first thing in the handler, before any await.
export function requestMotionAccess(): Promise<boolean> {
  if (access) return access
  if (typeof DeviceMotionEvent === 'undefined') return Promise.resolve(false)

  const requests = [DeviceMotionEvent, globalThis.DeviceOrientationEvent]
    .map((ctor) => (ctor as unknown as { requestPermission?: PermissionRequest })?.requestPermission?.bind(ctor))
    .filter((request): request is PermissionRequest => typeof request === 'function')

  // Android and desktop browsers have no permission step.
  if (requests.length === 0) return (access = Promise.resolve(true))

  access = Promise.all(requests.map((request) => request()))
    .then((results) => results.every((result) => result === 'granted'))
    .catch(() => {
      access = null // Not called from a tap; allow asking again later.
      return false
    })
  return access
}

// Values are m/s² with gravity removed. A casual wave of the phone peaks
// around 15, a hard shake goes past 40.
const START = 14
const HARDEST = 45
const WINDOW_MS = 140
const COOLDOWN_MS = 180

export interface ShakeListener {
  stop(): void
  // False until the first motion event arrives. Desktop browsers expose the
  // API but never send events.
  readonly hasSensor: boolean
}

// Calls onShake once per jolt with a severity from 0 (barely over the
// threshold) to 1 (as hard as people realistically shake a phone).
// Continuous shaking produces several jolts per second.
export function listenForShakes(onShake: (severity: number) => void): ShakeListener {
  let hasSensor = false
  let collecting = false
  let peak = 0
  let windowStart = 0
  let lastShake = -Infinity

  const onMotion = (event: DeviceMotionEvent) => {
    const magnitude = motionMagnitude(event)
    if (magnitude === null) return
    hasSensor = true
    const now = event.timeStamp

    if (!collecting) {
      if (magnitude > START && now - lastShake > COOLDOWN_MS) {
        collecting = true
        peak = magnitude
        windowStart = now
      }
      return
    }

    peak = Math.max(peak, magnitude)
    if (now - windowStart > WINDOW_MS || magnitude < START * 0.6) {
      collecting = false
      lastShake = now
      onShake(Math.min(1, (peak - START) / (HARDEST - START)))
    }
  }

  window.addEventListener('devicemotion', onMotion)
  return {
    stop: () => window.removeEventListener('devicemotion', onMotion),
    get hasSensor() {
      return hasSensor
    },
  }
}

function motionMagnitude(event: DeviceMotionEvent): number | null {
  const a = event.acceleration
  if (a && a.x !== null && a.y !== null && a.z !== null) return Math.hypot(a.x, a.y, a.z)
  // Some devices only report acceleration including gravity.
  const g = event.accelerationIncludingGravity
  if (g && g.x !== null && g.y !== null && g.z !== null) return Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81)
  return null
}

export interface GravityListener {
  stop(): void
  // Unit vector pointing toward the ground in screen coordinates (x right,
  // y down). Straight down the screen until a sensor reading arrives.
  readonly down: [number, number]
}

// Tracks which way is down on screen using the phone's orientation.
export function listenForGravity(): GravityListener {
  let down: [number, number] = [0, 1]

  const onOrientation = (event: DeviceOrientationEvent) => {
    if (event.beta === null || event.gamma === null) return
    const beta = (event.beta * Math.PI) / 180
    const gamma = (event.gamma * Math.PI) / 180
    // Gravity projected onto the screen in portrait, y down.
    let x = Math.cos(beta) * Math.sin(gamma)
    let y = Math.sin(beta)
    // Lying flat, "down" points into the screen; keep the last direction.
    if (Math.hypot(x, y) < 0.2) return
    // Undo any page rotation the browser applied that the portrait lock did
    // not (only possible off phones).
    const angle = (uncorrectedAngle() * Math.PI) / 180
    ;[x, y] = [x * Math.cos(angle) + y * Math.sin(angle), -x * Math.sin(angle) + y * Math.cos(angle)]
    // Smooth the direction so the melt sloshes instead of snapping.
    const sx = down[0] + (x - down[0]) * 0.15
    const sy = down[1] + (y - down[1]) * 0.15
    const length = Math.hypot(sx, sy) || 1
    down = [sx / length, sy / length]
  }

  window.addEventListener('deviceorientation', onOrientation)
  return {
    stop: () => window.removeEventListener('deviceorientation', onOrientation),
    get down() {
      return down
    },
  }
}
