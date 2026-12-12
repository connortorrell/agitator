import './style.css'
import { listPhotos, savePhoto, type Photo } from './store'
import { processFile } from './process'
import { faceOnly, setFaceOnly } from './settings'
import { openViewer } from './viewer'
import { lockPortrait } from './orientation'

lockPortrait()

const app = document.querySelector<HTMLDivElement>('#app')!

let photos: Photo[] = []
let pending = 0
const thumbUrls = new Map<string, string>()

const fileInput = document.createElement('input')
fileInput.type = 'file'
fileInput.accept = 'image/*'
fileInput.multiple = true
fileInput.hidden = true
document.body.append(fileInput)

fileInput.addEventListener('change', () => {
  const files = [...(fileInput.files ?? [])]
  fileInput.value = ''
  void addFiles(files)
})

function pickPhotos() {
  fileInput.click()
}

async function addFiles(files: File[]) {
  pending += files.length
  render()
  let failed = 0
  // Process one at a time so a big batch doesn't run the phone out of memory.
  for (const file of files) {
    try {
      const photo = await processFile(file)
      await savePhoto(photo)
      photos.unshift(photo)
    } catch (error) {
      console.error('Could not add photo', error)
      failed++
    } finally {
      pending--
      render()
    }
  }
  if (failed) showToast(`Couldn't add ${failed === 1 ? 'that photo' : `${failed} photos`}`)
}

function showToast(message: string) {
  const toast = document.createElement('div')
  toast.className = 'toast'
  toast.setAttribute('role', 'status')
  toast.textContent = message
  document.body.append(toast)
  window.setTimeout(() => {
    toast.classList.add('toast--out')
    toast.addEventListener('animationend', () => toast.remove(), { once: true })
  }, 2800)
}

function removePhoto(photo: Photo) {
  photos = photos.filter((p) => p.id !== photo.id)
  const url = thumbUrls.get(photo.id)
  if (url) URL.revokeObjectURL(url)
  thumbUrls.delete(photo.id)
  render()
}

function thumbUrl(photo: Photo): string {
  let url = thumbUrls.get(photo.id)
  if (!url) {
    url = URL.createObjectURL(photo.thumb)
    thumbUrls.set(photo.id, url)
  }
  return url
}

const PLUS_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg>`
const FACE_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M9 10v.01M15 10v.01M8.8 14.2c1.7 2 4.7 2 6.4 0" /></svg>`

function toggleFaceOnly(button: HTMLElement) {
  const on = !faceOnly()
  setFaceOnly(on)
  button.setAttribute('aria-pressed', String(on))
  showToast(on ? 'Face only: photos open as just the face' : 'Face only off: photos open whole')
}

function render() {
  if (photos.length === 0 && pending === 0) {
    app.innerHTML = `
      <main class="empty">
        <button class="add-big" type="button" aria-label="Add photos">${PLUS_ICON}</button>
      </main>`
    app.querySelector('.add-big')!.addEventListener('click', pickPhotos)
    return
  }

  const count = photos.length
  app.innerHTML = `
    <header class="top">
      <div>
        <h1>Agitator</h1>
        <p class="count">${count} ${count === 1 ? 'Photo' : 'Photos'}</p>
      </div>
      <div class="top__actions">
        <button class="face-toggle" type="button" aria-label="Face only" aria-pressed="${faceOnly()}">${FACE_ICON}</button>
        <button class="add-small" type="button" aria-label="Add photos">${PLUS_ICON}</button>
      </div>
    </header>
    <main class="grid"></main>`
  app.querySelector('.add-small')!.addEventListener('click', pickPhotos)
  const faceToggle = app.querySelector<HTMLElement>('.face-toggle')!
  faceToggle.addEventListener('click', () => toggleFaceOnly(faceToggle))

  const grid = app.querySelector('.grid')!
  for (let i = 0; i < pending; i++) {
    const tile = document.createElement('div')
    tile.className = 'tile tile--pending'
    grid.append(tile)
  }
  for (const photo of photos) {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'tile'
    tile.setAttribute('aria-label', 'Open photo')
    tile.innerHTML = `<img src="${thumbUrl(photo)}" alt="" decoding="async" />`
    tile.addEventListener('click', () => openViewer(photo, { onDelete: removePhoto }))
    grid.append(tile)
  }
}

render()
void listPhotos().then((stored) => {
  photos = stored
  render()
})
