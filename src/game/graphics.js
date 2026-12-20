// A WebGL 2 context alone is not proof of a GPU. Some browsers accept the
// caveat flag even on software drivers. Inspect the renderer locally only.
const software = /swiftshader|llvmpipe|softpipe|lavapipe|software (?:rasterizer|renderer)|microsoft basic render driver|\bwarp\b/i;

// The local release check also plays the complete game under Mesa/Xvfb.
// A shared game URL must never be able to opt a visitor into CPU rendering.
const allowSoftware = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
  new URLSearchParams(location.search).get('software') === '1';

export function graphicsContext(canvas, options) {
  if (typeof WebAssembly !== 'object') return null;
  const gl = canvas.getContext('webgl2', { antialias: true, failIfMajorPerformanceCaveat: !allowSoftware, ...options });
  if (!gl || gl.isContextLost()) return null;
  if (!allowSoftware) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    if (software.test(renderer)) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
  }
  return gl;
}
