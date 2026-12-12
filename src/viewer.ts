import type { Photo } from './store'

// Full screen view of one photo. Tapping the close button returns to the grid.
export function openViewer(photo: Photo) {
  const url = URL.createObjectURL(photo.image)
  const viewer = document.createElement('div')
  viewer.className = 'viewer'
  viewer.innerHTML = `
    <img class="viewer__image" src="${url}" alt="" />
    <button class="viewer__close" type="button" aria-label="Close">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>`

  const close = () => {
    viewer.classList.add('viewer--closing')
    viewer.addEventListener(
      'animationend',
      () => {
        viewer.remove()
        URL.revokeObjectURL(url)
      },
      { once: true },
    )
  }
  viewer.querySelector('.viewer__close')!.addEventListener('click', close)
  document.body.append(viewer)
}
