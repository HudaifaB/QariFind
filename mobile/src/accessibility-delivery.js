// A request is delivered only while it is the latest committed request and the
// app is active. If the app backgrounds before delivery, retry on foreground.
export function createAccessibilityDelivery({isEnabled,isActive,focus,announce}) {
  let latest = null;
  let delivered = null;
  return {
    request(message,target=null,announceAfterFocus=false) {
      latest = {message,target,announceAfterFocus};
      return latest;
    },
    clear() { latest = null; },
    async deliver(request,resolveTarget) {
      if (!request || request !== latest || request === delivered || !isActive()) return false;
      let enabled;
      try { enabled = await isEnabled(); } catch { return false; }
      if (request !== latest || request === delivered || !isActive()) return false;
      if (!enabled) { delivered = request; return false; }
      const node = request.target ? resolveTarget(request.target) : null;
      delivered = request;
      // A focused semantic element speaks its own label. Only use the explicit
      // announcement when a focus target is unavailable or no focus is requested.
      let focused = false;
      try { if (node) focused = focus(node); } catch { /* Fall back to the status announcement. */ }
      if (!focused || request.announceAfterFocus) {
        try { announce(request.message); } catch { return false; }
      }
      return true;
    }
  };
}
