// Keyboard, mouse and touch for Lanterndeep. Keys steer directly; a click
// asks main.js to pathfind to that corridor; a swipe sets a heading that
// lasts until the next swipe or key. Nothing here knows the rules.

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

/**
 * Wire input on the canvas. handlers: onAction(name) for enter/pause/restart/
 * mute, onClickCell(nx, ny) with normalised 0..1 canvas coordinates.
 * Returns a controller with direction() and consumeClick().
 */
export function createInput(canvas, handlers) {
  const held = new Set();
  let swipeDir = { x: 0, y: 0 };
  let touchStart = null;
  let lastClick = null;

  window.addEventListener('keydown', (event) => {
    if (KEY_DIRS[event.code]) {
      held.add(event.code);
      swipeDir = { x: 0, y: 0 };
      event.preventDefault();
    } else if (event.code === 'Enter' || event.code === 'Space') {
      handlers.onAction('confirm');
      event.preventDefault();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      handlers.onAction('pause');
    } else if (event.code === 'KeyR') {
      handlers.onAction('restart');
    } else if (event.code === 'KeyM') {
      handlers.onAction('mute');
    } else if (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3') {
      handlers.onAction(`difficulty:${Number(event.code.slice(-1)) - 1}`);
    } else if (event.code === 'KeyY') {
      handlers.onAction('daily');
    }
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    if (event.pointerType === 'touch') {
      touchStart = { x: event.clientX, y: event.clientY, nx, ny, at: performance.now() };
    } else {
      lastClick = { nx, ny };
      handlers.onClick(nx, ny);
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch' || !touchStart) return;
    const dx = event.clientX - touchStart.x;
    const dy = event.clientY - touchStart.y;
    if (Math.hypot(dx, dy) > 26) {
      // A real swipe: head that way until told otherwise.
      swipeDir = Math.abs(dx) > Math.abs(dy)
        ? { x: Math.sign(dx), y: 0 }
        : { x: 0, y: Math.sign(dy) };
      held.clear();
    } else {
      // A tap: same as a mouse click (confirm screens, or walk there).
      lastClick = { nx: touchStart.nx, ny: touchStart.ny };
      handlers.onClick(touchStart.nx, touchStart.ny);
    }
    touchStart = null;
  });

  return {
    /** Current desired direction from keys or the last swipe. */
    direction() {
      let x = swipeDir.x;
      let y = swipeDir.y;
      for (const code of held) {
        x += KEY_DIRS[code][0];
        y += KEY_DIRS[code][1];
      }
      return { x, y };
    },
    /** True while the player is steering by hand (cancels click-to-move). */
    steering() {
      return held.size > 0 || swipeDir.x !== 0 || swipeDir.y !== 0;
    },
    clearSwipe() { swipeDir = { x: 0, y: 0 }; },
    lastClick() { return lastClick; },
  };
}
