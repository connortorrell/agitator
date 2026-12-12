// Finds the biggest face in a photo and cuts it out along the face outline,
// leaving everything else transparent (the viewer shows it as black).
import type { FaceLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'

// Google's face landmark model, downloaded the first time a photo is added.
// Only the model comes over the network; photos never leave the device.
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

// The outline follows the jaw and hairline; push it out a little so the cut
// doesn't clip cheeks and chin, then soften the edge.
const OUTLINE_GROWTH = 1.06
const FEATHER = 0.03 // of the face height
// Empty space around the face, so it sits in the middle of the screen with
// room for the filters to throw it around.
const PADDING = 0.3 // of the face's larger side
const MAX_SIDE = 1024

export class NoFaceError extends Error {
  constructor() {
    super('No face found')
  }
}

let landmarker: Promise<{ detector: FaceLandmarker; oval: number[] }> | null = null

function loadLandmarker() {
  landmarker ??= (async () => {
    // Loaded on demand: the library and model are big and only needed when
    // adding photos.
    const { FaceLandmarker } = await import('@mediapipe/tasks-vision')
    const detector = await FaceLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 5,
      },
    )
    return { detector, oval: outlineOrder(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL) }
  })().catch((error) => {
    landmarker = null // Probably offline; try again next time.
    throw error
  })
  return landmarker
}

// The face oval comes as unordered line segments; walk them into one loop.
function outlineOrder(connections: { start: number; end: number }[]): number[] {
  const next = new Map(connections.map(({ start, end }) => [start, end]))
  const first = connections[0].start
  const order = [first]
  for (let i = next.get(first)!; i !== first; i = next.get(i)!) order.push(i)
  return order
}

function area(points: [number, number][]): number {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))
}

// Returns the face on a transparent canvas, or throws NoFaceError.
export async function cutOutFace(source: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const { detector, oval } = await loadLandmarker()
  const faces = detector.detect(source).faceLandmarks
  if (faces.length === 0) throw new NoFaceError()

  const toPixels = (face: NormalizedLandmark[]) =>
    oval.map((i): [number, number] => [face[i].x * source.width, face[i].y * source.height])
  const outline = faces.map(toPixels).reduce((a, b) => (area(b) > area(a) ? b : a))

  const cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length
  const cy = outline.reduce((sum, p) => sum + p[1], 0) / outline.length
  const grown = outline.map(([x, y]): [number, number] => [
    cx + (x - cx) * OUTLINE_GROWTH,
    cy + (y - cy) * OUTLINE_GROWTH,
  ])

  const xs = grown.map((p) => p[0])
  const ys = grown.map((p) => p[1])
  const faceW = Math.max(...xs) - Math.min(...xs)
  const faceH = Math.max(...ys) - Math.min(...ys)
  const pad = PADDING * Math.max(faceW, faceH)
  const left = Math.min(...xs) - pad
  const top = Math.min(...ys) - pad
  const scale = Math.min(1, MAX_SIDE / (Math.max(faceW, faceH) + 2 * pad))

  const out = document.createElement('canvas')
  out.width = Math.round((faceW + 2 * pad) * scale)
  out.height = Math.round((faceH + 2 * pad) * scale)
  const ctx = out.getContext('2d')!

  // Soft-edged mask: draw the outline off canvas and let its blurred shadow
  // land in place (canvas `filter` blur isn't available in every Safari).
  const shift = out.width * 2
  ctx.shadowColor = '#000'
  ctx.shadowBlur = FEATHER * faceH * scale
  ctx.shadowOffsetX = shift
  ctx.beginPath()
  for (const [x, y] of grown) ctx.lineTo((x - left) * scale - shift, (y - top) * scale)
  ctx.closePath()
  ctx.fill()

  // Keep the photo only where the mask is.
  ctx.shadowColor = 'transparent'
  ctx.globalCompositeOperation = 'source-in'
  ctx.drawImage(source, -left * scale, -top * scale, source.width * scale, source.height * scale)
  return out
}
