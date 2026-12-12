import type { Filter } from './filters'
import type { Face } from './face'

// Draws a photo full screen through one filter's fragment shader.
//
// Every filter is a GLSL function `vec4 effect(vec2 p, vec2 px)` where `p`
// is this pixel's position in image coordinates (0..1 inside the photo, may
// go outside it) and `px` is the pixel position on screen. Filters read the
// photo with `img(p)` and the uniforms below.

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

const PRELUDE = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec2 uCanvas;    // canvas size in device pixels
uniform vec2 uCenter;    // photo center on the canvas, device pixels
uniform vec2 uSize;      // displayed photo size, device pixels
uniform float uIntensity; // 0..1, raised by shaking
uniform float uPulse;     // spikes on each shake, then decays to 0
uniform float uTime;      // seconds since the viewer opened
uniform float uSeed;      // random per viewing
uniform vec2 uGravity;    // unit vector pointing down on screen (y down)
uniform vec4 uFace;       // face center (xy) and size (zw) in image coordinates
out vec4 outColor;

const float PI = 3.14159265;

float hash(float n) { return fract(sin(n) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec4 img(vec2 p) {
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return vec4(0.0);
  return texture(uImage, p);
}

// Face-centered coordinates with square units, where 1.0 is the photo's
// height. faceR() is roughly the face's radius in the same units. Photos
// without a face use the middle of the photo.
float aspect() { return uSize.x / uSize.y; }
vec2 toC(vec2 p) { return (p - uFace.xy) * vec2(aspect(), 1.0); }
vec2 fromC(vec2 c) { return c / vec2(aspect(), 1.0) + uFace.xy; }
float faceR() { return max(0.5 * max(uFace.z * aspect(), uFace.w), 0.1); }
`

const MAIN = `
void main() {
  vec2 px = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 p = (px - uCenter) / uSize + 0.5;
  vec4 c = effect(p, px);
  outColor = vec4(c.rgb * c.a, c.a);
}`

export interface FrameState {
  intensity: number
  pulse: number
  time: number
  seed: number
  gravity: [number, number]
  face: Face | null
}

interface Program {
  program: WebGLProgram
  uniforms: Record<string, WebGLUniformLocation | null>
}

// Without a face, effects center on the photo at their original size.
const NO_FACE: Face = { x: 0.15, y: 0.15, width: 0.7, height: 0.7 }

const UNIFORMS = ['uImage', 'uCanvas', 'uCenter', 'uSize', 'uIntensity', 'uPulse', 'uTime', 'uSeed', 'uGravity', 'uFace']

export class Renderer {
  readonly canvas = document.createElement('canvas')
  private gl: WebGL2RenderingContext
  private programs = new Map<string, Program>()
  private texture: WebGLTexture
  private imageSize: [number, number] = [1, 1]

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false })
    if (!gl) throw new Error('WebGL 2 is not available')
    this.gl = gl
    gl.bindVertexArray(gl.createVertexArray())
    this.texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  }

  setImage(image: ImageBitmap) {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.generateMipmap(gl.TEXTURE_2D)
    this.imageSize = [image.width, image.height]
  }

  isContextLost(): boolean {
    return this.gl.isContextLost()
  }

  // Matches the canvas resolution to its on-screen size.
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const width = Math.round(this.canvas.clientWidth * dpr)
    const height = Math.round(this.canvas.clientHeight * dpr)
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
  }

  draw(filter: Filter, state: FrameState) {
    const gl = this.gl
    const { program, uniforms } = this.program(filter)
    const [cw, ch] = [this.canvas.width, this.canvas.height]
    const [iw, ih] = this.imageSize
    const scale = Math.min(cw / iw, ch / ih)

    gl.viewport(0, 0, cw, ch)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.uniform1i(uniforms.uImage, 0)
    gl.uniform2f(uniforms.uCanvas, cw, ch)
    gl.uniform2f(uniforms.uCenter, cw / 2, ch / 2)
    gl.uniform2f(uniforms.uSize, iw * scale, ih * scale)
    gl.uniform1f(uniforms.uIntensity, state.intensity)
    gl.uniform1f(uniforms.uPulse, state.pulse)
    gl.uniform1f(uniforms.uTime, state.time)
    gl.uniform1f(uniforms.uSeed, state.seed)
    gl.uniform2f(uniforms.uGravity, state.gravity[0], state.gravity[1])
    const face = state.face ?? NO_FACE
    gl.uniform4f(uniforms.uFace, face.x + face.width / 2, face.y + face.height / 2, face.width, face.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private program(filter: Filter): Program {
    const cached = this.programs.get(filter.id)
    if (cached) return cached

    const gl = this.gl
    const program = gl.createProgram()!
    gl.attachShader(program, this.compile(gl.VERTEX_SHADER, VERTEX))
    gl.attachShader(program, this.compile(gl.FRAGMENT_SHADER, PRELUDE + filter.glsl + MAIN))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Filter "${filter.id}" failed to link: ${gl.getProgramInfoLog(program)}`)
    }
    const uniforms = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]))
    const entry = { program, uniforms }
    this.programs.set(filter.id, entry)
    return entry
  }

  private compile(type: number, source: string): WebGLShader {
    const gl = this.gl
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Shader failed to compile: ${gl.getShaderInfoLog(shader)}`)
    }
    return shader
  }
}
