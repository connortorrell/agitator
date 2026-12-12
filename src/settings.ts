// Settings, remembered on this device.

const FACE_ONLY_KEY = 'agitator:face-only'

// Face only shows just the face cut out on black instead of the whole photo.
// Off by default.
export function faceOnly(): boolean {
  return localStorage.getItem(FACE_ONLY_KEY) === 'on'
}

export function setFaceOnly(on: boolean) {
  localStorage.setItem(FACE_ONLY_KEY, on ? 'on' : 'off')
}
