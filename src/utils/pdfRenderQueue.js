const MAX_CONCURRENT_RENDERS = 1;

let activeRenders = 0;
let sequence = 0;
const pendingRenders = [];

function cancelledError() {
  const error = new Error('PDF render cancelled');
  error.name = 'RenderingCancelledException';
  return error;
}

function drainQueue() {
  if (activeRenders >= MAX_CONCURRENT_RENDERS || pendingRenders.length === 0) {
    return;
  }

  pendingRenders.sort((left, right) => (
    right.priority - left.priority || left.sequence - right.sequence
  ));

  const entry = pendingRenders.shift();
  if (entry.cancelled) {
    entry.reject(cancelledError());
    queueMicrotask(drainQueue);
    return;
  }

  activeRenders += 1;
  entry.started = true;

  Promise.resolve()
    .then(() => {
      if (entry.cancelled) throw cancelledError();
      entry.renderTask = entry.start();
      if (entry.cancelled) entry.renderTask?.cancel();
      return entry.renderTask?.promise;
    })
    .then(entry.resolve, entry.reject)
    .finally(() => {
      activeRenders -= 1;
      drainQueue();
    });
}

export function schedulePdfRender(start, priority = 0) {
  let resolvePromise;
  let rejectPromise;
  const promise = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  const entry = {
    start,
    priority,
    sequence: sequence += 1,
    started: false,
    cancelled: false,
    renderTask: null,
    resolve: resolvePromise,
    reject: rejectPromise
  };

  pendingRenders.push(entry);
  drainQueue();

  return {
    promise,
    cancel() {
      if (entry.cancelled) return;
      entry.cancelled = true;
      if (entry.started) {
        entry.renderTask?.cancel();
      } else {
        const index = pendingRenders.indexOf(entry);
        if (index >= 0) pendingRenders.splice(index, 1);
        entry.reject(cancelledError());
      }
    }
  };
}

export function releaseCanvas(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}
