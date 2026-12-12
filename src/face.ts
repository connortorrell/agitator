import type { FaceDetector } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'

// Where the main face is in a photo, as fractions of the image size.
export interface Face {
  x: number
  y: number
  width: number
  height: number
}

const MODEL_URL = '/models/blaze_face_short_range.tflite'

let detector: Promise<FaceDetector> | null = null

// MediaPipe's face detector runs a small model entirely on the device. It is
// loaded on first use, since its runtime is several megabytes.
function loadDetector(): Promise<FaceDetector> {
  detector ??= import('@mediapipe/tasks-vision')
    .then(({ FaceDetector }) =>
      FaceDetector.createFromOptions(
        { wasmLoaderPath, wasmBinaryPath },
        {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
          runningMode: 'IMAGE',
          minDetectionConfidence: 0.5,
        },
      ),
    )
    .catch((error) => {
      detector = null // Try again next time, e.g. after a network hiccup.
      throw error
    })
  return detector
}

// Finds the largest face in the image, or null if there isn't one.
export async function detectFace(image: HTMLCanvasElement | ImageBitmap): Promise<Face | null> {
  const { detections } = (await loadDetector()).detect(image)
  let best: Face | null = null
  for (const { boundingBox: box } of detections) {
    if (!box) continue
    const face = {
      x: box.originX / image.width,
      y: box.originY / image.height,
      width: box.width / image.width,
      height: box.height / image.height,
    }
    if (!best || face.width * face.height > best.width * best.height) best = face
  }
  return best
}
