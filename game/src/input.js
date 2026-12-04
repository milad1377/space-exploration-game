// Kestrel Reach — input.
// Keyboard steering, mouse click-to-fly, and the single-key commands.
// The module keeps no game state of its own: it records what the player
// is doing right now and the game reads it each frame.

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    keys,
    // Mouse position in canvas pixels, and the last click (canvas pixels).
    mouseX: 0,
    mouseY: 0,
    clickX: null,
    clickY: null,
    clicked: false,
    // True on the frame a key was pressed (edge), cleared by the game.
    pressed: new Set(),
  };

  function keyName(e) {
    // Normalize to lower case letters; arrows keep their names.
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    return k;
  }

  function onKeyDown(e) {
    const k = keyName(e);
    // Keep the page from scrolling on arrows and space.
    if (k === ' ' || k.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) {
      keys.add(k);
      input.pressed.add(k);
    }
  }

  function onKeyUp(e) {
    keys.delete(keyName(e));
  }

  function onMouseMove(e) {
    const r = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - r.left;
    input.mouseY = e.clientY - r.top;
  }

  function onClick(e) {
    const r = canvas.getBoundingClientRect();
    input.clickX = e.clientX - r.left;
    input.clickY = e.clientY - r.top;
    input.clicked = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('click', onClick);

  input.destroy = () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('click', onClick);
  };

  // Thrust intent: -1..1 on each axis from WASD / arrows.
  input.thrustVector = () => {
    let x = 0;
    let y = 0;
    if (keys.has('a') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('d') || keys.has('ArrowRight')) x += 1;
    if (keys.has('w') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('s') || keys.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.sqrt(2);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  };

  input.hasThrust = () => {
    const v = input.thrustVector();
    return v.x !== 0 || v.y !== 0;
  };

  // True if the key was pressed since the last clear.
  input.wasPressed = (k) => input.pressed.has(k);

  // The game calls this at the end of each frame.
  input.endFrame = () => {
    input.pressed.clear();
    input.clicked = false;
    input.clickX = null;
    input.clickY = null;
  };

  return input;
}
