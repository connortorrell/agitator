import './style.css'
import { listPhotos, savePhoto, type Photo } from './store'
import { processFile } from './process'
import { NoFaceError } from './face'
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
  let noFace = 0
  let failed = 0
  // Process one at a time so a big batch doesn't run the phone out of memory.
  for (const file of files) {
    try {
      const photo = await processFile(file)
      await savePhoto(photo)
      photos.unshift(photo)
    } catch (error) {
      console.error('Could not add photo', error)
      if (error instanceof NoFaceError) noFace++
      else failed++
    } finally {
      pending--
      render()
    }
  }
  const plural = (n: number) => (n === 1 ? 'that photo' : `${n} photos`)
  if (noFace) showToast(`Couldn't find a face in ${plural(noFace)}`)
  else if (failed) showToast(`Couldn't add ${plural(failed)}`)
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
      <button class="add-small" type="button" aria-label="Add photos">${PLUS_ICON}</button>
    </header>
    <main class="grid"></main>`
  app.querySelector('.add-small')!.addEventListener('click', pickPhotos)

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
