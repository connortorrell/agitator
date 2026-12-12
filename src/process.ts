import { savePhoto, type Photo } from './store'
import { cutOutFace, NoFaceError } from './face'

// Large enough to look sharp full screen, small enough to stay well under
// mobile GPU texture limits.
const MAX_SIDE = 2048
const THUMB_SIDE = 400

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))),
      type,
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

    return {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      width,
      height,
      image: await canvasToBlob(full, 'image/jpeg', 0.9),
      thumb: await canvasToBlob(thumb, 'image/jpeg', 0.8),
    }
  } finally {
    bitmap.close()
  }
}

// Cuts out the face the first time it's needed and saves it with the photo.
// Resolves to null when the photo has no face.
export async function faceFor(photo: Photo): Promise<Blob | null> {
  if (photo.face !== undefined) return photo.face
  const bitmap = await createImageBitmap(photo.image)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  try {
    photo.face = await canvasToBlob(await cutOutFace(canvas), 'image/png')
  } catch (error) {
    if (!(error instanceof NoFaceError)) throw error
    photo.face = null
  }
  await savePhoto(photo)
  return photo.face
}
