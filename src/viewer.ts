import type { Photo } from './store'
import { FILTERS, randomFilter, type Filter } from './filters'
import { Renderer } from './renderer'
import { listenForGravity, listenForShakes, requestMotionAccess } from './motion'
import { deletePhoto } from './store'
import { faceFor } from './process'
import { faceOnly } from './settings'

// One WebGL context for the whole app; iOS limits how many a page can create.
let renderer: Renderer | null = null
let lastFilter: Filter | undefined

// Each shake raises intensity by this much, scaled up for harder shakes.
const STEP_MIN = 0.04
const STEP_MAX = 0.18
// Shaking wears off: after a short pause the boost drains at this rate per
// second, so a full meter empties in about seven seconds of rest.
const DECAY_DELAY_S = 1
const DECAY_RATE = 0.15

export interface ViewerOptions {
  // Called after the photo has been deleted from storage.
  onDelete?: (photo: Photo) => void
}

// Opens a photo full screen with a random filter, which can be changed from
// the filter name at the top. Must be called directly
// from a tap handler so the motion permission prompt is allowed.
export function openViewer(photo: Photo, options: ViewerOptions = {}) {
  const motionAccess = requestMotionAccess()

  // iOS can drop the WebGL context while the app is in the background; a lost
  // context never draws again, so start over with a fresh one.
  if (!renderer || renderer.isContextLost()) renderer = new Renderer()
  // The canvas is shared between viewers and still holds the last photo
  // drawn. iOS keeps showing that even after a resize, so hide the canvas
  // until this photo has drawn.
  renderer.canvas.style.visibility = 'hidden'
  let filter = randomFilter(lastFilter)
  lastFilter = filter

  const viewer = document.createElement('div')
  viewer.className = 'viewer'
  viewer.tabIndex = -1
  viewer.innerHTML = `
    <div class="viewer__stage"></div>
    <button class="viewer__close glass" type="button" aria-label="Close">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
    <button class="viewer__delete glass" type="button" aria-label="Delete photo">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
    </button>
    <button class="viewer__filter glass" type="button" aria-haspopup="menu" aria-expanded="false">
      <span class="viewer__filter-name">${filter.name}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
    </button>
    <div class="viewer__bottom">
      <p class="viewer__hint">Shake your phone</p>
      <button class="viewer__shake" type="button" hidden>Shake</button>
      <div class="viewer__meter"><div class="viewer__meter-fill"></div></div>
    </div>
    <div class="menu" hidden>
      <div class="menu__panel glass" role="menu" aria-label="Choose filter">
        ${FILTERS.map(
          (option) => `
          <button class="menu__item" type="button" role="menuitemradio" aria-checked="false" data-filter="${option.id}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            <span>${option.name}</span>
          </button>`,
        ).join('')}
      </div>
    </div>
    <div class="sheet sheet--delete" hidden>
      <div class="sheet__panel" role="dialog" aria-label="Delete photo">
        <div class="sheet__group">
          <p class="sheet__message">This photo will be deleted from Agitator.</p>
          <button class="sheet__action sheet__action--destructive" type="button">Delete Photo</button>
        </div>
        <button class="sheet__action sheet__action--cancel" type="button">Cancel</button>
      </div>
    </div>`
  viewer.querySelector('.viewer__stage')!.append(renderer.canvas)
  document.body.append(viewer)
  // Take focus off the thumbnail underneath, or Space would click it again
  // and open a second viewer on top of this one.
  viewer.focus({ preventScroll: true })

  const hint = viewer.querySelector<HTMLElement>('.viewer__hint')!
  const shakeButton = viewer.querySelector<HTMLButtonElement>('.viewer__shake')!
  const meterFill = viewer.querySelector<HTMLElement>('.viewer__meter-fill')!

  // Intensity has two parts: lasting progress, and a boost from shaking that
  // wears off. Filters that progress on their own (a melt can't un-melt)
  // put shakes into the lasting part instead.
  let auto = 0
  let boost = 0
  let sinceShake = 0
  let intensity = 0
  let pulse = 0
  let open = true
  let ready = false
  const seed = Math.random() * 1000
  const start = performance.now()
  let last = start

  const shake = (severity: number) => {
    const step = STEP_MIN + (STEP_MAX - STEP_MIN) * severity
    if (filter.autoRate) auto = Math.min(1, auto + step)
    else boost = Math.min(1, boost + step)
    sinceShake = 0
    pulse = Math.max(pulse, 0.4 + 0.6 * severity)
    hint.classList.add('viewer__hint--hidden')
  }
  const shakes = listenForShakes(shake)
  const gravity = listenForGravity()
  // Arrow keys tilt the "phone" on desktop.
  let keyGravity: [number, number] | null = null

  // Desktop browsers and denied permissions never send motion events; offer
  // a button (or the space bar) instead so the filters can still be tried.
  const showFallback = (message: string) => {
    hint.textContent = message
    shakeButton.hidden = false
  }
  // Only start the no-sensor timeout once permission is answered: the iOS
  // prompt can stay on screen much longer than the timeout.
  let fallbackTimer: number | undefined
  void motionAccess.then((granted) => {
    if (!open) return
    if (!granted) return showFallback('Motion access is off')
    fallbackTimer = window.setTimeout(() => {
      if (!shakes.hasSensor) showFallback('No motion sensor found')
    }, 1500)
  })
  shakeButton.addEventListener('click', () => shake(0.4 + Math.random() * 0.6))
  const onKey = (event: KeyboardEvent) => {
    // While a sheet is up, keys only dismiss it.
    const openSheet = sheets.find((s) => !s.hidden)
    if (openSheet) {
      if (event.key === 'Escape') openSheet.hidden = true
      return
    }
    // A focused button handles Space itself; anywhere else it shakes.
    if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault()
      shake(0.4 + Math.random() * 0.6)
    }
    if (event.key === 'Escape') close()
    const arrows: Record<string, [number, number]> = {
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }
    if (arrows[event.key]) keyGravity = arrows[event.key]
  }
  window.addEventListener('keydown', onKey)

  const frame = (now: number) => {
    if (!open) return
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    auto = Math.min(1, auto + (filter.autoRate ?? 0) * dt)
    sinceShake += dt
    if (sinceShake > DECAY_DELAY_S) boost = Math.max(0, boost - DECAY_RATE * dt)
    const target = Math.min(1, auto + boost)
    intensity += (target - intensity) * Math.min(1, dt * 6)
    pulse *= Math.exp(-dt * 5)
    meterFill.style.transform = `scaleX(${intensity})`
    if (ready) {
      renderer!.resize()
      renderer!.draw(filter, { intensity, pulse, time: (now - start) / 1000, seed, gravity: keyGravity ?? gravity.down })
      renderer!.canvas.style.visibility = ''
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)

  const showNote = (message: string) => {
    hint.textContent = message
    hint.classList.remove('viewer__hint--hidden')
  }
  // With Face only on, show just the face cut out on black. The cutout keeps
  // straight alpha: the shaders multiply by alpha themselves, which turns
  // everything around the face black. Otherwise show the whole photo.
  const loadImage = async (): Promise<ImageBitmap> => {
    if (faceOnly()) {
      try {
        const face = await faceFor(photo)
        if (face) return await createImageBitmap(face, { premultiplyAlpha: 'none' })
        showNote('No face found in this photo')
      } catch (error) {
        console.error('Could not cut out face', error)
        showNote('Could not load face detection')
      }
    }
    return createImageBitmap(photo.image)
  }
  void loadImage().then((bitmap) => {
    if (!open) return bitmap.close()
    renderer!.setImage(bitmap)
    bitmap.close()
    ready = true
  })

  function close() {
    if (!open) return
    open = false
    shakes.stop()
    gravity.stop()
    window.clearTimeout(fallbackTimer)
    window.removeEventListener('keydown', onKey)
    viewer.classList.add('viewer--closing')
    viewer.addEventListener('animationend', () => viewer.remove(), { once: true })
  }
  viewer.querySelector('.viewer__close')!.addEventListener('click', close)

  // Sheets and the filter menu close from Cancel or a tap outside them.
  const filterButton = viewer.querySelector<HTMLElement>('.viewer__filter')!
  const sheets = [...viewer.querySelectorAll<HTMLElement>('.sheet, .menu')]
  for (const s of sheets) {
    s.addEventListener('click', (event) => {
      if (event.target === s) s.hidden = true
    })
    s.querySelector('.sheet__action--cancel')?.addEventListener('click', () => {
      s.hidden = true
    })
  }

  // The filter name drops down a menu of every filter to switch to.
  const filterMenu = viewer.querySelector<HTMLElement>('.menu')!
  const filterName = viewer.querySelector<HTMLElement>('.viewer__filter-name')!
  const filterOptions = [...filterMenu.querySelectorAll<HTMLButtonElement>('.menu__item')]
  // Keeps the button's open state in step however the menu was closed.
  new MutationObserver(() => filterButton.setAttribute('aria-expanded', String(!filterMenu.hidden))).observe(filterMenu, {
    attributes: true,
    attributeFilter: ['hidden'],
  })
  filterButton.addEventListener('click', () => {
    if (!filterMenu.hidden) {
      filterMenu.hidden = true
      return
    }
    for (const option of filterOptions) option.setAttribute('aria-checked', String(option.dataset.filter === filter.id))
    filterMenu.hidden = false
    // Long lists scroll; start with the current filter in view.
    filterOptions.find((option) => option.dataset.filter === filter.id)?.scrollIntoView({ block: 'nearest' })
  })
  for (const option of filterOptions) {
    option.addEventListener('click', () => {
      filterMenu.hidden = true
      const chosen = FILTERS.find((f) => f.id === option.dataset.filter)
      if (!chosen || chosen === filter) return
      filter = chosen
      lastFilter = chosen
      filterName.textContent = chosen.name
      // Start the new filter fresh, so a melt begins melting again.
      auto = 0
      boost = 0
      intensity = 0
    })
  }

  // Delete asks first with an action sheet, like the Photos app.
  const sheet = viewer.querySelector<HTMLElement>('.sheet--delete')!
  const hideSheet = () => {
    sheet.hidden = true
  }
  viewer.querySelector('.viewer__delete')!.addEventListener('click', () => {
    sheet.hidden = false
  })
  sheet.querySelector('.sheet__action--destructive')!.addEventListener('click', async () => {
    try {
      await deletePhoto(photo.id)
    } catch (error) {
      console.error('Could not delete photo', error)
      hideSheet()
      return
    }
    close()
    options.onDelete?.(photo)
  })
}
