// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play,
// paused, lost and mission complete. Clicks steer: empty space sets a course,
// a world sets a course to it, an anomaly in scan range starts a scan, and the
// minimap jumps the course there.
//
// ?seed=N fixes the star system. ?shot=start|play|discovery|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?selftest=1 runs the real rules forward
// with the screenshot autopilot and writes the result into #selftest.
import { ANCHORAGE, BEST_KEY, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createWorld, EVENT_DOCK, EVENT_FLARE_WARN, EVENT_HIT, EVENT_LOW_FUEL, EVENT_OVER, EVENT_SCAN_DONE, EVENT_SCAN_TICK, EVENT_TUG, EVENT_UNDOCK, EVENT_WIN } from './world.js';
import {
  ACTION_CHART,
  ACTION_CONFIRM,
  ACTION_MUTE,
  ACTION_PAUSE,
  ACTION_RESTART,
  ACTION_SCAN,
  ACTION_TUG,
  createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const CHART_SIZE = 190;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, { hint: world.hint() });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runSelftest() {
  // Drive the real rules with the screenshot autopilot and report what happened.
  const out = document.getElementById('selftest');
  const controls = { turn: 0, thrust: false, brake: false, scan: false };
  let steps = 0;
  let eventsSeen = 0;
  const maxSteps = 900 * 60;
  while (steps < maxSteps && !world.state.outcome) {
    const state = world.state;
    if (state.fuel <= 0) world.callTug();
    else if (state.docked) {
      if (state.fuel >= 92 && state.hull >= 85) {
        const next = world.nearestUnscannedAnomaly(state.ship.x, state.ship.y, Infinity);
        if (next) world.setNavTarget(next.x, next.y);
      }
    } else if (state.fuel < 38 || (state.hull < 40 && state.credits > 40)) world.setNavTarget(ANCHORAGE.x, ANCHORAGE.y);
    else if (!state.scanTarget) {
      const next = world.nearestUnscannedAnomaly(state.ship.x, state.ship.y, Infinity);
      if (next) {
        const d = Math.hypot(next.x - state.ship.x, next.y - state.ship.y);
        if (d <= 136) world.tryScan();
        else world.setNavTarget(next.x, next.y);
      }
    }
    controls.scan = !state.scanTarget && world.nearestUnscannedAnomaly(state.ship.x, state.ship.y, 170) !== null;
    eventsSeen |= world.step(STEP, controls, false);
    steps += 1;
  }
  const state = world.state;
  const result = {
    outcome: state.outcome,
    steps,
    seconds: Math.round(state.elapsed),
    scanned: state.scanned,
    fuel: Math.round(state.fuel),
    hull: Math.round(state.hull),
    credits: Math.round(state.credits),
    logEntries: state.log.length,
    tugCalls: state.tugCalled,
    signalRevealed: state.signalRevealed,
    signalScanned: state.signalScanned,
    eventsSeen,
  };
  const text = JSON.stringify(result);
  if (out) out.textContent = text;
  document.title = text;
  window.__selftest = result;
  renderer.draw(state, state.outcome === 'won' ? SCREEN_WON : SCREEN_OVER, 0, { hint: world.hint() });
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let chartOpen = false;
  let muted = false;
  let accumulator = 0;
  let last = performance.now();
  // The title screen's backdrop: the Lantern drifts out toward the Reach.
  world.setNavTarget(1400, 800);

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    chartOpen = false;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Survey the Reach: twelve anomalies, then the Signal.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WON : SCREEN_OVER;
    if (won && (best === 0 || world.state.elapsed < best)) {
      best = world.state.elapsed;
      saveBest(best);
    }
    announce(won
      ? `Mission complete in ${Math.floor(world.state.elapsed / 60)} minutes ${Math.floor(world.state.elapsed % 60)} seconds.`
      : `The Lantern is lost. ${world.state.scanned} of 12 anomalies logged.`);
  }

  function react(events) {
    if (events & EVENT_SCAN_TICK) audio.scanTick();
    if (events & EVENT_SCAN_DONE) {
      if (events & EVENT_WIN) audio.fanfare();
      else audio.discovered();
    }
    if (events & EVENT_HIT) audio.thud();
    if (events & EVENT_FLARE_WARN) audio.alarm();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_UNDOCK) audio.click();
    if (events & EVENT_TUG) audio.dock();
    if (events & EVENT_LOW_FUEL) audio.alarm();
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  /** Route one click: sound toggle, chart close, minimap course, scan, or course. */
  function routeClick(click) {
    const field = renderer.screenToField(click.x, click.y);
    const worldPoint = renderer.screenToWorld(click.x, click.y);
    // Sound toggle, top right.
    if (field.x > FIELD.width - 210 && field.y < 40) {
      muted = audio.toggleMute();
      return;
    }
    if (chartOpen) {
      chartOpen = false;
      return;
    }
    // Minimap: a click there plots a course to that part of the system.
    const chartX = 20;
    const chartY = FIELD.height - CHART_SIZE - 16;
    if (field.x >= chartX && field.x <= chartX + CHART_SIZE && field.y >= chartY && field.y <= chartY + CHART_SIZE) {
      const scale = CHART_SIZE / 4200;
      world.setNavTarget((field.x - chartX) / scale, (field.y - chartY) / scale);
      audio.click();
      return;
    }
    // An anomaly in scan range: start scanning it.
    const near = world.nearestUnscannedAnomaly(worldPoint.x, worldPoint.y, 170);
    if (near && Math.hypot(near.x - world.state.ship.x, near.y - world.state.ship.y) <= 170) {
      if (world.tryScan()) {
        audio.click();
        return;
      }
    }
    // A world: fly to it. Empty space: fly to the point.
    const hit = world.worldAt(worldPoint.x, worldPoint.y);
    if (hit) world.setNavTarget(hit.x, hit.y);
    else world.setNavTarget(worldPoint.x, worldPoint.y);
    audio.click();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & (ACTION_CONFIRM | ACTION_RESTART | ACTION_SCAN | ACTION_TUG | ACTION_CHART | ACTION_MUTE | ACTION_PAUSE)) {
      audio.unlock();
    }
    if (actions & ACTION_MUTE) {
      muted = audio.toggleMute();
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (screen === SCREEN_OVER || screen === SCREEN_WON) {
      if (actions & (ACTION_CONFIRM | ACTION_RESTART)) startGame();
      return;
    }
    if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_PAUSE || actions & ACTION_CONFIRM) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      } else if (actions & ACTION_RESTART) startGame();
      return;
    }
    // SCREEN_PLAY
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
      return;
    }
    if (actions & ACTION_CHART) {
      chartOpen = !chartOpen;
      return;
    }
    if (actions & ACTION_RESTART) {
      startGame();
      return;
    }
    if (actions & ACTION_TUG) {
      const events = world.callTug();
      react(events);
      return;
    }
    if (actions & (ACTION_CONFIRM | ACTION_SCAN)) {
      if (world.tryScan()) audio.click();
    }
    for (const click of input.takeClicks()) routeClick(click);
  }

  function hoverInfo() {
    const pointer = input.pointer();
    if (!pointer.inside) return null;
    const worldPoint = renderer.screenToWorld(pointer.x, pointer.y);
    const hit = world.worldAt(worldPoint.x, worldPoint.y);
    if (!hit) return null;
    const screenPoint = renderer.worldToScreen(hit.x, hit.y);
    return { ...hit, screenX: screenPoint.x, screenY: screenPoint.y };
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, thrust: false, brake: false, scan: false }, true);
      return;
    }
    const controls = {
      turn: input.turn(),
      thrust: input.thrusting(),
      brake: input.braking(),
      scan: false,
    };
    const events = world.step(STEP, controls, false);
    react(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.setThrust(screen === SCREEN_PLAY && !chartOpen ? world.state.thrustLevel : 0);
    renderer.draw(world.state, screen, best, {
      chartOpen,
      hover: hoverInfo(),
      muted,
      hint: screen === SCREEN_PLAY ? world.hint() : null,
    });
  }

  // Leaving the tab pauses a running game rather than letting it drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Kestrel Reach. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else if (selftest) runSelftest();
else runGame();
