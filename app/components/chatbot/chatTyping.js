// # Presentation pacing is independent of network reads: keep consuming the real
// # stream immediately, then reveal buffered text without slowing the backend.
export function createTypingRenderer({ signal, onUpdate }) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let text = "";
  let visible = 0;
  let frame = null;
  let previousTime = performance.now();
  let characterBudget = 0;
  let waiter = null;
  let disposed = false;

  function settle() {
    if (visible === text.length && waiter) {
      waiter.resolve();
      waiter = null;
    }
  }

  function revealAll() {
    visible = text.length;
    onUpdate(text);
    settle();
  }

  function tick(now) {
    frame = null;
    if (disposed || signal.aborted) return;
    if (motion.matches || document.hidden) {
      revealAll();
      return;
    }
    // # Catch up faster when a provider delivers a large burst. This gives short
    // # replies a typing rhythm without adding a long delay to longer replies.
    const elapsed = Math.min((now - previousTime) / 1000, 0.1);
    previousTime = now;
    characterBudget += elapsed * Math.max(65, (text.length - visible) / 2);
    const count = Math.floor(characterBudget);
    if (count > 0) {
      // # Iterate code points so emoji/surrogate pairs are not cut in half.
      const next = Array.from(text.slice(visible)).slice(0, count).join("");
      visible += next.length;
      characterBudget -= count;
      onUpdate(text.slice(0, visible));
    }
    settle();
    if (visible < text.length) frame = requestAnimationFrame(tick);
  }

  function schedule() {
    if (frame === null && visible < text.length) {
      previousTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function onVisibilityChange() {
    // # Background tabs suspend animation frames; do not leave completion stuck
    // # behind an invisible animation or delay screen-reader announcements.
    if (!disposed && document.hidden) revealAll();
  }

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    waiter?.reject(new DOMException("Reply stopped", "AbortError"));
    waiter = null;
  }

  signal.addEventListener("abort", stop, { once: true });
  document.addEventListener("visibilitychange", onVisibilityChange);
  return {
    setText(value) {
      if (disposed || signal.aborted) return;
      text = value;
      if (motion.matches || document.hidden) revealAll();
      else schedule();
    },
    async finish() {
      if (signal.aborted) throw new DOMException("Reply stopped", "AbortError");
      if (visible === text.length) return;
      await new Promise((resolve, reject) => {
        waiter = { resolve, reject };
        schedule();
      });
    },
    dispose() {
      disposed = true;
      stop();
      signal.removeEventListener("abort", stop);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    },
  };
}
