// Keeps the app in portrait on phones.
//
// iOS ignores orientation locks for web apps, so when the phone turns
// sideways the browser rotates the page. We rotate it straight back, which
// keeps the layout fixed to the phone like a portrait-only native app.
// style.css does the rotating based on the data-rotate attribute set here.

const phone = matchMedia('(pointer: coarse)')

// Degrees the phone is turned counterclockwise from portrait: 0, 90, 180 or
// 270. iOS documents window.orientation as 90 for counterclockwise and -90
// for clockwise, so prefer it and fall back to the newer API.
function screenAngle(): number {
  const legacy = (window as { orientation?: number }).orientation
  const angle = typeof legacy === 'number' ? legacy : (screen.orientation?.angle ?? 0)
  return ((angle % 360) + 360) % 360
}

// How far the browser has rotated the page that we have not undone, in
// degrees. Always 0 on phones, where the page is kept in portrait.
export function uncorrectedAngle(): number {
  return document.documentElement.dataset.rotate === '0' ? screenAngle() : 0
}

function apply() {
  const angle = screenAngle()
  const rotate = phone.matches && (angle === 90 || angle === 270) ? angle : 0
  const root = document.documentElement
  root.dataset.rotate = String(rotate)
  // The app's portrait size: the screen's height becomes its width.
  const [width, height] = rotate ? [innerHeight, innerWidth] : [innerWidth, innerHeight]
  root.style.setProperty('--app-width', `${width}px`)
  root.style.setProperty('--app-height', `${height}px`)
}

export function lockPortrait() {
  apply()
  screen.orientation?.addEventListener('change', apply)
  window.addEventListener('resize', apply)
}
