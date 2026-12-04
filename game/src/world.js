// Kestrel Reach — the star system itself.
// Builds the Reach from a seed and advances it: worlds on their orbits,
// asteroids drifting in the belt, solar flares on their schedule, and the
// Signal waiting at the edge until the twelve anomalies are scanned.

import {
  STAR_X,
  STAR_Y,
  STAR_RADIUS,
  WORLDS,
  BELT,
  SIGNAL,
  FLARE_PERIOD,
  FLARE_WARN,
  FLARE_DURATION,
  STARFIELD_COUNT,
  WORLD_W,
  WORLD_H,
} from './config.js';
import { makeRng } from './random.js';

// Build a fresh system for the given seed. Nothing here touches the DOM;
// the same seed always builds the same Reach.
export function buildSystem(seed) {
  const rng = makeRng(seed);

  const worlds = WORLDS.map((def) => ({
    ...def,
    // Each world starts at its configured angle and drifts with its period.
    angle: def.angle0,
    // Anomalies ride with their world at a fixed offset.
    anomalies: def.anomalies.map((a) => ({
      ...a,
      scanned: false,
      x: 0,
      y: 0,
    })),
    surveyed: false,
    x: 0,
    y: 0,
  }));

  // The belt: rocks scattered around the Hollow's orbit, each with its own
  // slow drift so the field feels alive but never surprises the pilot.
  const asteroids = [];
  for (let i = 0; i < BELT.count; i++) {
    const angle = rng.angle();
    const r = rng.range(BELT.innerR, BELT.outerR);
    asteroids.push({
      angle,
      r,
      size: rng.range(BELT.minSize, BELT.maxSize),
      spin: rng.range(-0.6, 0.6),
      spinAngle: rng.angle(),
      // Orbital drift: rocks further out move slower, like real orbits.
      drift: (26 / r) * rng.range(0.7, 1.3),
      x: STAR_X + Math.cos(angle) * r,
      y: STAR_Y + Math.sin(angle) * r,
    });
  }

  // Background stars, fixed in world space so the camera pans across them.
  const starfield = [];
  for (let i = 0; i < STARFIELD_COUNT; i++) {
    starfield.push({
      x: rng.range(0, WORLD_W),
      y: rng.range(0, WORLD_H),
      size: rng.range(0.6, 2.2),
      twinkle: rng.range(0, Math.PI * 2),
      warm: rng.next() < 0.25,
    });
  }

  return {
    seed,
    time: 0,
    worlds,
    asteroids,
    starfield,
    // Flare clock: first flare comes late enough to learn the ropes.
    flareAt: FLARE_PERIOD + 12,
    flareActive: false,
    flareT: 0,
    flareWarn: false,
    signal: {
      revealed: false,
      scanned: false,
      x: STAR_X + Math.cos(SIGNAL.angle) * SIGNAL.orbitR,
      y: STAR_Y + Math.sin(SIGNAL.angle) * SIGNAL.orbitR,
    },
  };
}

// Where a world is right now, from its orbit angle.
export function worldPos(world) {
  return {
    x: STAR_X + Math.cos(world.angle) * world.orbitR,
    y: STAR_Y + Math.sin(world.angle) * world.orbitR,
  };
}

// Where an anomaly is right now: its world's position plus its offset,
// rotated slowly with the world so the site stays on the same face.
export function anomalyPos(world, anomaly) {
  const wp = worldPos(world);
  const rot = world.angle * 0.25;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return {
    x: wp.x + anomaly.dx * cos - anomaly.dy * sin,
    y: wp.y + anomaly.dx * sin + anomaly.dy * cos,
  };
}

// Advance the system by dt seconds: orbits, belt drift, flare schedule.
export function updateSystem(sys, dt) {
  sys.time += dt;

  for (const world of sys.worlds) {
    world.angle += (Math.PI * 2 / world.period) * dt;
    const p = worldPos(world);
    world.x = p.x;
    world.y = p.y;
    for (const a of world.anomalies) {
      const ap = anomalyPos(world, a);
      a.x = ap.x;
      a.y = ap.y;
    }
  }

  for (const rock of sys.asteroids) {
    rock.angle += rock.drift * dt;
    rock.spinAngle += rock.spin * dt;
    rock.x = STAR_X + Math.cos(rock.angle) * rock.r;
    rock.y = STAR_Y + Math.sin(rock.angle) * rock.r;
  }

  // Solar flare state machine: quiet -> warning -> burning -> quiet.
  const until = sys.flareAt - sys.time;
  sys.flareWarn = until > 0 && until <= FLARE_WARN;
  if (sys.time >= sys.flareAt) {
    sys.flareActive = true;
    sys.flareT = sys.time - sys.flareAt;
    if (sys.flareT >= FLARE_DURATION) {
      sys.flareActive = false;
      sys.flareWarn = false;
      sys.flareAt = sys.time + FLARE_PERIOD;
      sys.flareT = 0;
    }
  } else {
    sys.flareActive = false;
    sys.flareT = 0;
  }
}

// Distance between two points.
export function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

// Distance from the ship to the star.
export function distToStar(x, y) {
  return dist(x, y, STAR_X, STAR_Y);
}

export function starRadius() {
  return STAR_RADIUS;
}

// Reveal the Signal once every anomaly is scanned. Returns true on the
// moment it is revealed so the game can log and announce it.
export function maybeRevealSignal(sys) {
  if (sys.signal.revealed) return false;
  const done = sys.worlds.every((w) => w.anomalies.every((a) => a.scanned));
  if (!done) return false;
  sys.signal.revealed = true;
  return true;
}

// Count helpers for the HUD and the win check.
export function countSurveyed(sys) {
  return sys.worlds.filter((w) => w.surveyed).length;
}

export function countScanned(sys) {
  let n = 0;
  for (const w of sys.worlds) {
    for (const a of w.anomalies) if (a.scanned) n++;
  }
  return n;
}

export function totalAnomalies() {
  let n = 0;
  for (const w of WORLDS) n += w.anomalies.length;
  return n;
}
