import type { Photo } from './store'
import { detectFace, type Face } from './face'

// Large enough to look sharp full screen, small enough to stay well under
// mobile GPU texture limits.
const MAX_SIDE = 2048
const THUMB_SIDE = 400

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))),
      'image/jpeg',
      quality,
    )
  })
}

// Decodes an uploaded file, applies its EXIF rotation, and makes a
// downscaled full image plus a square thumbnail for the gallery.
export async function processFile(file: File): Promise<Photo> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)

    const full = document.createElement('canvas')
    full.width = width
    full.height = height
    full.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)

    // Center-cropped square, like the Photos app grid.
    const crop = Math.min(bitmap.width, bitmap.height)
    const thumb = document.createElement('canvas')
    thumb.width = THUMB_SIDE
    thumb.height = THUMB_SIDE
    thumb
      .getContext('2d')!
      .drawImage(
        bitmap,
        (bitmap.width - crop) / 2,
        (bitmap.height - crop) / 2,
        crop,
        crop,
        0,
        0,
        THUMB_SIDE,
        THUMB_SIDE,
      )

    // Filters center on the face. If detection errors (say the model can't
    // load offline), leave it unset so the viewer tries again later.
    let face: Face | null | undefined
    try {
      face = await detectFace(full)
    } catch (error) {
      console.warn('Face detection failed', error)
    }

    return {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      width,
      height,
      image: await canvasToBlob(full, 0.9),
      thumb: await canvasToBlob(thumb, 0.8),
      face,
    }
  } finally {
    bitmap.close()
  }
}
