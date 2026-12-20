// A WebGL 2 context alone is not proof of a GPU. Some browsers accept the
// caveat flag even on software drivers. Inspect the renderer locally only.
const software = /swiftshader|llvmpipe|softpipe|lavapipe|swrast|software (?:rasterizer|renderer|adapter)|microsoft basic render driver|\bwarp\b/i;
// Only overrule a performance caveat when the driver actually identifies a GPU.
// A generic "WebKit WebGL" or "ANGLE" string is not enough in that case.
const hardware = /\b(?:Apple|AMD|ATI|Radeon|Intel|NVIDIA|GeForce|Adreno|Mali|PowerVR|Xclipse|VideoCore|Vivante)\b/i;
const room = { alpha: true, powerPreference: 'high-performance' };

// The local release check also plays the complete game under Mesa/Xvfb.
// A shared game URL must never be able to opt a visitor into CPU rendering.
const allowSoftware = ['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname) &&
  new URLSearchParams(location.search).get('software') === '1';

export function graphicsContext(canvas, options = room) {
  if (typeof WebAssembly !== 'object') return { error: 'wasm' };
  const attributes = { antialias: true, ...options, failIfMajorPerformanceCaveat: !allowSoftware };
  let gl = canvas.getContext('webgl2', attributes);
  if (!gl && attributes.failIfMajorPerformanceCaveat) {
    // The caveat is a performance prediction, not a test for software rendering.
    attributes.failIfMajorPerformanceCaveat = false;
    gl = canvas.getContext('webgl2', attributes);
  }
  if (!gl && attributes.powerPreference === 'high-performance') {
    attributes.powerPreference = 'default';
    gl = canvas.getContext('webgl2', attributes);
  }
  if (!gl) return { error: 'webgl' };
  if (gl.isContextLost()) return { error: 'reset' };
  if (!allowSoftware) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    const cpu = software.test(renderer);
    if (cpu || (!attributes.failIfMajorPerformanceCaveat && !hardware.test(renderer))) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return { error: cpu ? 'software' : 'unverified' };
    }
  }
  return { gl };
}
