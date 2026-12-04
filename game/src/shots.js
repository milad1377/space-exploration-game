// The screenshot scenes behind ?shot=start|play|discovery|end. Each one plays the
// real rules forward from a fresh world, steered by the same autopilot the mouse
// uses (fly to the nearest unscanned anomaly, scan it, refuel at the Anchorage
// when the tank runs low), so every frame is what a real game looks like and the
// same seed always gives the same frame.
import { ANCHORAGE, SHIP, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';

const PLAY_SECONDS = 75;
const LIMIT_SECONDS = 900;

/** Steer one step toward the next unscanned anomaly, scanning when in range. */
function pilotStep(world) {
  const state = world.state;
  if (state.outcome) return;
  if (state.fuel <= 0) {
    world.callTug();
    return;
  }
  if (state.scanTarget) return; // hold still while the scan runs
  if (state.docked) {
    // Wait for the tanks (and hull) to fill, then head out again: setting a
    // course thrusts the ship clear of the dock on its own.
    if (state.fuel < 92 || state.hull < 85) return;
  } else if (state.fuel < 38 || (state.hull < 40 && state.credits > 40)) {
    world.setNavTarget(ANCHORAGE.x, ANCHORAGE.y);
    return;
  }
  const next = world.nearestUnscannedAnomaly(state.ship.x, state.ship.y, Infinity);
  if (!next) return;
  const d = Math.hypot(next.x - state.ship.x, next.y - state.ship.y);
  if (d <= SHIP.scanRange * 0.8) world.tryScan();
  else world.setNavTarget(next.x, next.y);
}

function runFor(world, seconds, controls, harmless = false) {
  for (let i = 0; i < seconds / STEP; i += 1) {
    const events = world.step(STEP, controls, harmless);
    if (world.state.outcome) return events;
  }
  return 0;
}

function runPiloted(world, seconds, stopWhen) {
  const controls = { turn: 0, thrust: false, brake: false, scan: false };
  for (let i = 0; i < seconds / STEP; i += 1) {
    pilotStep(world);
    const target = world.state.scanTarget;
    controls.scan = !target && world.nearestUnscannedAnomaly(world.state.ship.x, world.state.ship.y, SHIP.scanRange) !== null;
    world.step(STEP, controls, false);
    if (world.state.outcome) break;
    if (stopWhen && stopWhen()) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best mission time to show. Retries a lost run once: a screenshot scene should
 * show the game, not a wreck.
 */
export function stageShot(name, world) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    world.reset();
    if (name === 'start' || (name !== 'play' && name !== 'discovery' && name !== 'end')) {
      // Title backdrop: fly toward Goliath, the banded giant, so the panel sits
      // over a living system instead of empty space.
      const goliath = world.state.worlds.find((w) => w.def.id === 'goliath');
      world.setNavTarget(goliath.x, goliath.y);
      runFor(world, 6, { turn: 0, thrust: false, brake: false, scan: false }, true);
      return { screen: SCREEN_TITLE, best: 0 };
    }
    if (name === 'play') {
      runPiloted(world, PLAY_SECONDS);
      const over = world.state.outcome === 'lost';
      if (!over) return { screen: SCREEN_PLAY, best: 0 };
      continue;
    }
    if (name === 'discovery') {
      // Fly the whole survey, stopping the moment the Signal is revealed, then
      // close on it and catch the scan halfway: the discovery moment itself.
      runPiloted(world, LIMIT_SECONDS, () => world.state.signalRevealed);
      if (world.state.outcome === 'lost') continue;
      if (!world.state.signalRevealed) return { screen: SCREEN_PLAY, best: 0 };
      const controls = { turn: 0, thrust: false, brake: false, scan: false };
      for (let i = 0; i < 300 / STEP; i += 1) {
        const s = world.state;
        if (s.outcome) break;
        if (s.fuel <= 0) world.callTug();
        else if (s.docked) {
          if (s.fuel >= 92 && s.hull >= 85) world.setNavTarget(world.SIGNAL.x, world.SIGNAL.y);
        } else if (s.fuel < 38 || (s.hull < 40 && s.credits > 40)) {
          world.setNavTarget(ANCHORAGE.x, ANCHORAGE.y);
        } else if (!s.scanTarget) {
          const d = Math.hypot(world.SIGNAL.x - s.ship.x, world.SIGNAL.y - s.ship.y);
          if (d > 110) world.setNavTarget(world.SIGNAL.x, world.SIGNAL.y);
          else world.tryScan();
        }
        world.step(STEP, controls, false);
        if (world.state.scanTarget && world.state.scanProgress > 0.45) break;
      }
      if (world.state.outcome === 'lost') continue;
      return { screen: SCREEN_PLAY, best: 0 };
    }
    // end: fly the whole mission, including the Signal, to the victory screen.
    runPiloted(world, LIMIT_SECONDS);
    if (world.state.outcome === 'won') return { screen: SCREEN_WON, best: world.state.elapsed };
    if (world.state.outcome === 'lost') continue;
    return { screen: SCREEN_OVER, best: 0 };
  }
  return { screen: SCREEN_OVER, best: 0 };
}
