export function throwIfCancelled(signal) {
  if (signal?.aborted) {
    const error = new Error('Operation cancelled.');
    error.name = 'AbortError';
    throw error;
  }
}

// Permission prompts cannot be dismissed programmatically. Release any resource
// that arrives after the caller has already cancelled.
export function waitForResource(promise, signal, release) {
  return new Promise((resolve,reject) => {
    const abort = () => {
      try { throwIfCancelled(signal); } catch (error) { reject(error); }
    };
    signal.addEventListener('abort',abort,{once:true});
    if (signal.aborted) abort();
    promise.then(resource => {
      signal.removeEventListener('abort',abort);
      if (signal.aborted) release(resource);
      else resolve(resource);
    },error => {
      signal.removeEventListener('abort',abort);
      reject(error);
    });
  });
}
