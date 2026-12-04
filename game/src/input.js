// Keyboard and pointer input. Held keys give thrust, turning and braking; one-shot
// presses (start, pause, chart, scan, tug, mute, restart) are queued as bit flags
// and taken once by the loop, so a press between two frames is never lost and
// never counted twice. Pointer clicks are queued with their screen position: a
// click on empty space sets a nav target, a click on a world in scan range scans.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CHART = 4;
export const ACTION_SCAN = 8;
export const ACTION_TUG = 16;
export const ACTION_MUTE = 32;
export const ACTION_RESTART = 64;

const THRUST = new Set(['KeyW', 'ArrowUp']);
const BRAKE = new Set(['KeyS', 'ArrowDown']);
const TURN_LEFT = new Set(['KeyA', 'ArrowLeft']);
const TURN_RIGHT = new Set(['KeyD', 'ArrowRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const CHART = new Set(['KeyM', 'KeyC']);
const SCAN = new Set(['KeyE']);
const TUG = new Set(['KeyB']);
const MUTE = new Set(['KeyX']);
const RESTART = new Set(['KeyR']);

export function createInput(target) {
  let thrust = false;
  let brake = false;
  let turnLeft = false;
  let turnRight = false;
  let actions = 0;
  const clicks = [];
  let pointerX = 0;
  let pointerY = 0;
  let pointerIn = false;

  function releaseAll() {
    thrust = false;
    brake = false;
    turnLeft = false;
    turnRight = false;
  }

  function press(code, repeat) {
    if (THRUST.has(code)) thrust = true;
    else if (BRAKE.has(code)) brake = true;
    else if (TURN_LEFT.has(code)) turnLeft = true;
    else if (TURN_RIGHT.has(code)) turnRight = true;
    else if (repeat) return;
    else if (CONFIRM.has(code)) actions |= ACTION_CONFIRM;
    else if (PAUSE.has(code)) actions |= ACTION_PAUSE;
    else if (CHART.has(code)) actions |= ACTION_CHART;
    else if (SCAN.has(code)) actions |= ACTION_SCAN;
    else if (TUG.has(code)) actions |= ACTION_TUG;
    else if (MUTE.has(code)) actions |= ACTION_MUTE;
    else if (RESTART.has(code)) actions |= ACTION_RESTART;
    else return;
  }

  function isGameKey(code) {
    return THRUST.has(code) || BRAKE.has(code) || TURN_LEFT.has(code) || TURN_RIGHT.has(code)
      || CONFIRM.has(code) || PAUSE.has(code) || CHART.has(code) || SCAN.has(code)
      || TUG.has(code) || MUTE.has(code) || RESTART.has(code);
  }

  window.addEventListener('keydown', (event) => {
    if (!isGameKey(event.code)) return;
    press(event.code, event.repeat);
    // Space scrolls the page and arrows move it: never let the game keys do that.
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (THRUST.has(event.code)) thrust = false;
    else if (BRAKE.has(event.code)) brake = false;
    else if (TURN_LEFT.has(event.code)) turnLeft = false;
    else if (TURN_RIGHT.has(event.code)) turnRight = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything.
  window.addEventListener('blur', releaseAll);

  function recordPointer(event) {
    const rect = target.getBoundingClientRect();
    pointerX = event.clientX - rect.left;
    pointerY = event.clientY - rect.top;
    pointerIn = true;
  }
  target.addEventListener('pointermove', recordPointer);
  target.addEventListener('pointerleave', () => {
    pointerIn = false;
  });
  target.addEventListener('pointerdown', (event) => {
    recordPointer(event);
    clicks.push({ x: pointerX, y: pointerY, button: event.button });
    actions |= ACTION_CONFIRM;
  });

  return {
    /** -1, 0 or 1: which way the ship is turning this frame. */
    turn() {
      return (turnRight ? 1 : 0) - (turnLeft ? 1 : 0);
    },
    thrusting() {
      return thrust;
    },
    braking() {
      return brake;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Clicks since the last call, in CSS pixels relative to the canvas. */
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
    pointer() {
      return { x: pointerX, y: pointerY, inside: pointerIn };
    },
  };
}
