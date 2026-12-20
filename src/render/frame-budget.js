// Leave room for the CPU and GPU to overlap at any refresh rate. Once two
// frames are in flight, poll only the older one, once per requested redraw.
// The browser flushes WebGL after rAF; never wait for, or read back, pixels.
export function frameBudget(gl, onFailure) {
  let older, latest, failed = false;

  // A rejected fence will never become ready. Retire it and let the next
  // submission recover. A real context loss has its own restoration path.
  function failedSync() {
    if (gl.isContextLost()) return false;
    if (failed) {
      onFailure();
      return false;
    }
    failed = true;
    return true;
  }
  return {
    available() {
      if (!older) return true;
      const status = gl.clientWaitSync(older, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(older);
      older = null;
      if (status === gl.WAIT_FAILED) return failedSync();
      failed = false;
      return true;
    },
    submitted() {
      older = latest;
      latest = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!latest) failedSync();
    },
    lost() {
      // Handles from the lost context must not be used on its replacement.
      older = latest = null;
      failed = false;
    },
  };
}
