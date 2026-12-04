// The game's rules and state, with no drawing and no browser in it: the ship and
// its drift, the orbiting worlds and their anomalies, asteroids, solar flares,
// fuel, hull, credits, the mission log and the win/lose conditions. step()
// advances one fixed step and returns what happened as bit flags, so the caller
// can react (sounds, announcements) without the world knowing about screens.

import {
  ANCHORAGE,
  ASTEROID,
  FLARE,
  HEAT,
  SHIP,
  SIGNAL,
  STAR,
  START,
  TUG,
  WORLD,
  WORLDS,
} from './config.js';
import { range } from './random.js';

export const EVENT_SCAN_DONE = 1;
export const EVENT_HIT = 2;
export const EVENT_OVER = 4;
export const EVENT_WIN = 8;
export const EVENT_DOCK = 16;
export const EVENT_UNDOCK = 32;
export const EVENT_FLARE_WARN = 64;
export const EVENT_FLARE_START = 128;
export const EVENT_TUG = 256;
export const EVENT_LOW_FUEL = 512;
export const EVENT_SCAN_TICK = 1024;

export const TOTAL_ANOMALIES = WORLDS.reduce((n, w) => n + w.anomalies.length, 0);

const PARTICLE_POOL = 260;

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createWorld(random) {
  const ship = { x: 0, y: 0, vx: 0, vy: 0, angle: 0, invulnerable: 0 };
  const worlds = WORLDS.map((def) => ({
    def,
    angle: def.angle,
    moonAngle: def.moonAngle ?? 0,
    x: 0,
    y: 0,
    anomalies: def.anomalies.map((a) => ({ ...a, scanned: false, x: 0, y: 0 })),
  }));
  const asteroids = [];
  for (let i = 0; i < ASTEROID.count; i += 1) {
    const inBelt = i < ASTEROID.count - 4;
    asteroids.push({
      orbit: inBelt
        ? ASTEROID.beltRadius + range(random, -ASTEROID.beltWidth / 2, ASTEROID.beltWidth / 2)
        : range(random, 700, 2000),
      angle: random() * Math.PI * 2,
      speed: range(random, 0.004, 0.012) * (random() < 0.5 ? 1 : -1),
      radius: range(random, ASTEROID.minRadius, ASTEROID.maxRadius),
      spin: random() * Math.PI * 2,
      spinSpeed: range(random, -0.6, 0.6),
      x: 0,
      y: 0,
    });
  }
  const particles = [];
  for (let i = 0; i < PARTICLE_POOL; i += 1) {
    particles.push({ active: false, ring: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, color: '#fff' });
  }
  const state = {
    ship,
    worlds,
    asteroids,
    particles,
    fuel: START.fuel,
    hull: START.hull,
    credits: START.credits,
    scanned: 0,
    elapsed: 0,
    log: [],
    navTarget: null,
    scanTarget: null,
    scanProgress: 0,
    docked: false,
    signalRevealed: false,
    signalScanned: false,
    outcome: null, // 'won' | 'lost' | null
    flarePhase: 'calm',
    flareTimer: 0,
    heatWarning: false,
    flareWarning: false,
    shake: 0,
    thrustLevel: 0,
    tugCalled: 0,
    creditsEarned: 0,
  };

  function addLog(text) {
    state.log.push({ t: state.elapsed, text });
    if (state.log.length > 40) state.log.shift();
  }

  function freeParticle() {
    for (let i = 0; i < particles.length; i += 1) if (!particles[i].active) return particles[i];
    return null;
  }

  function spawnParticle(x, y, vx, vy, life, size, color, ring = false) {
    const p = freeParticle();
    if (!p) return;
    p.active = true;
    p.ring = ring;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.max = life;
    p.life = life;
    p.size = size;
    p.color = color;
  }

  function burst(x, y, color, count, speed, size) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * Math.PI * 2;
      const v = speed * (0.3 + random() * 0.7);
      spawnParticle(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.5 + random() * 0.6, size * (0.6 + random() * 0.8), color);
    }
  }

  function ring(x, y, color) {
    spawnParticle(x, y, 0, 0, 0.9, 10, color, true);
  }

  function worldById(id) {
    return worlds.find((w) => w.def.id === id);
  }

  function placeBodies() {
    for (const w of worlds) {
      if (w.def.moonOf) {
        const parent = worldById(w.def.moonOf);
        w.x = parent.x + Math.cos(w.moonAngle) * w.def.moonOrbit;
        w.y = parent.y + Math.sin(w.moonAngle) * w.def.moonOrbit;
      } else {
        w.x = STAR.x + Math.cos(w.angle) * w.def.orbit;
        w.y = STAR.y + Math.sin(w.angle) * w.def.orbit;
      }
      for (const a of w.anomalies) {
        const d = w.def.radius + 58;
        a.x = w.x + Math.cos(a.offset) * d;
        a.y = w.y + Math.sin(a.offset) * d;
      }
    }
    for (const rock of asteroids) {
      rock.x = STAR.x + Math.cos(rock.angle) * rock.orbit;
      rock.y = STAR.y + Math.sin(rock.angle) * rock.orbit;
    }
  }

  function nearestUnscannedAnomaly(x, y, maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const w of worlds) {
      for (const a of w.anomalies) {
        if (a.scanned) continue;
        const d = dist(x, y, a.x, a.y);
        if (d < bestDist) {
          bestDist = d;
          best = a;
        }
      }
    }
    if (!best && state.signalRevealed && !state.signalScanned) {
      const d = dist(x, y, SIGNAL.x, SIGNAL.y);
      if (d < maxDist) best = { ...SIGNAL, x: SIGNAL.x, y: SIGNAL.y, isSignal: true };
    }
    return best;
  }

  function reset() {
    ship.x = ANCHORAGE.x - 190;
    ship.y = ANCHORAGE.y + 120;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.invulnerable = 0;
    for (const w of worlds) {
      w.angle = w.def.angle;
      w.moonAngle = w.def.moonAngle ?? 0;
      for (const a of w.anomalies) a.scanned = false;
    }
    for (const p of particles) p.active = false;
    state.fuel = START.fuel;
    state.hull = START.hull;
    state.credits = START.credits;
    state.scanned = 0;
    state.elapsed = 0;
    state.log.length = 0;
    state.navTarget = null;
    state.scanTarget = null;
    state.scanProgress = 0;
    state.docked = false;
    state.signalRevealed = false;
    state.signalScanned = false;
    state.outcome = null;
    state.flarePhase = 'calm';
    state.flareTimer = 0;
    state.heatWarning = false;
    state.flareWarning = false;
    state.shake = 0;
    state.thrustLevel = 0;
    state.tugCalled = 0;
    state.creditsEarned = 0;
    placeBodies();
    addLog('Survey ship Lantern, this is Anchorage control. The Kestrel Reach is yours to chart.');
    addLog('Mission: scan all 12 anomalies, one for each world — then follow what you find.');
    addLog('Dock at the Anchorage to refuel and repair. Watch your fuel gauge, pilot.');
  }

  /** Point the autopilot at a world position; it steers and thrusts until it arrives. */
  function setNavTarget(x, y) {
    state.navTarget = { x, y };
  }

  function clearNavTarget() {
    state.navTarget = null;
  }

  /** Begin scanning the nearest unscanned anomaly in range, if there is one. */
  function tryScan() {
    const found = nearestUnscannedAnomaly(ship.x, ship.y, SHIP.scanRange);
    if (found) {
      state.scanTarget = found;
      state.scanProgress = 0;
      return true;
    }
    return false;
  }

  function callTug() {
    if (state.fuel > 0 || state.outcome) return 0;
    const paid = Math.min(state.credits, TUG.price);
    state.credits -= paid;
    state.fuel = TUG.fuelGiven;
    ship.vx *= 0.2;
    ship.vy *= 0.2;
    state.tugCalled += 1;
    addLog(`Rescue tug answered the beacon — ${TUG.fuelGiven} fuel for ${paid} credits. That was close, pilot.`);
    burst(ship.x, ship.y, '#ffb347', 14, 90, 3);
    return EVENT_TUG;
  }

  function damage(amount, cause) {
    if (ship.invulnerable > 0 || state.outcome) return 0;
    state.hull = Math.max(0, state.hull - amount);
    ship.invulnerable = 1.5;
    state.shake = 1;
    burst(ship.x, ship.y, '#ff5d4d', 12, 120, 3);
    if (state.hull <= 0) {
      state.outcome = 'lost';
      addLog(`Hull breach — the Lantern is lost. ${cause}`);
      return EVENT_OVER;
    }
    return EVENT_HIT;
  }

  function completeScan(target) {
    target.scanned = true;
    state.scanTarget = null;
    state.scanProgress = 0;
    state.credits += target.credits;
    state.creditsEarned += target.credits;
    if (target.fuel) state.fuel = Math.min(100, state.fuel + target.fuel);
    ring(target.x, target.y, '#59f2d0');
    burst(target.x, target.y, '#59f2d0', 22, 130, 3);
    if (target.isSignal) {
      state.signalScanned = true;
      state.outcome = 'won';
      addLog(target.text);
      addLog('Mission complete. The Lantern turns for home with the answer in her hold.');
      return EVENT_SCAN_DONE | EVENT_WIN;
    }
    state.scanned += 1;
    addLog(`${target.name}: ${target.text}`);
    if (target.fuel) addLog(`Salvaged ${target.fuel} fuel from the site.`);
    if (state.scanned === TOTAL_ANOMALIES) {
      state.signalRevealed = true;
      addLog('All twelve anomalies logged. Wait — a thirteenth reading, faint, at the edge of the system.');
      addLog('A signal. Old, patient, and aimed straight at us. Plot a course — this is what the Reach was hiding.');
      ring(SIGNAL.x, SIGNAL.y, '#c58cff');
    }
    return EVENT_SCAN_DONE;
  }

  /**
   * One fixed step. `controls` is { turn, thrust, brake } from the keyboard, plus
   * `scan` when the player just asked to scan. The autopilot flies when a nav
   * target is set and no manual control is given. `harmless` runs the backdrop
   * for the title screen: worlds turn, nothing can be hurt.
   */
  function step(dt, controls, harmless) {
    let events = 0;
    if (state.outcome) return 0;
    state.elapsed += dt;

    // Worlds and rocks keep their orbits.
    for (const w of worlds) {
      if (!w.def.moonOf) w.angle += w.def.speed * dt;
      else w.moonAngle += w.def.moonSpeed * dt;
    }
    for (const rock of asteroids) {
      rock.angle += rock.speed * dt;
      rock.spin += rock.spinSpeed * dt;
    }
    placeBodies();

    // Solar flare cycle: calm, warning, burning, then calm again.
    const prevFlare = state.flarePhase;
    state.flareTimer += dt;
    if (state.flareTimer < FLARE.period - FLARE.warnSeconds) state.flarePhase = 'calm';
    else if (state.flareTimer < FLARE.period) state.flarePhase = 'warn';
    else if (state.flareTimer < FLARE.period + FLARE.activeSeconds) state.flarePhase = 'active';
    else {
      state.flareTimer = 0;
      state.flarePhase = 'calm';
    }
    if (state.flarePhase !== prevFlare) {
      if (state.flarePhase === 'warn') {
        events |= EVENT_FLARE_WARN;
        if (!harmless) addLog('WARNING: solar flare building. Keep clear of the star.');
      } else if (state.flarePhase === 'active') {
        events |= EVENT_FLARE_START;
      }
    }

    const manual = controls.turn !== 0 || controls.thrust || controls.brake;
    if (manual) state.navTarget = null;

    // Autopilot: turn toward the target and fly at a speed that fits the
    // distance — fast across the system, creeping in close, so it can dock
    // instead of overshooting and circling.
    let turn = controls.turn;
    let thrust = controls.thrust;
    let brake = controls.brake;
    if (state.navTarget && !manual) {
      const dx = state.navTarget.x - ship.x;
      const dy = state.navTarget.y - ship.y;
      const distance = Math.hypot(dx, dy);
      const speed = Math.hypot(ship.vx, ship.vy);
      if (distance < 40 && speed < 30) {
        state.navTarget = null;
      } else {
        const want = Math.atan2(dy, dx);
        const diff = angleDiff(want, ship.angle);
        turn = diff > 0.08 ? 1 : diff < -0.08 ? -1 : 0;
        const desired = Math.min(240, Math.max(25, distance * 0.55));
        if (speed > desired + 15) brake = true;
        else if (speed < desired) thrust = Math.abs(diff) < 0.7;
      }
    }

    if (turn !== 0) ship.angle += turn * SHIP.turn * dt;
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // Docking: slow and close to the Anchorage, services run on their own.
    const dockDist = dist(ship.x, ship.y, ANCHORAGE.x, ANCHORAGE.y);
    const speed = Math.hypot(ship.vx, ship.vy);
    const wasDocked = state.docked;
    state.docked = dockDist < ANCHORAGE.dockRange && speed < 70 && !harmless;
    if (state.docked && !wasDocked) {
      events |= EVENT_DOCK;
      addLog('Docked at Lantern Anchorage. Refuelling and repairs underway.');
    } else if (!state.docked && wasDocked) {
      events |= EVENT_UNDOCK;
      addLog('Undocked. The Reach is waiting, pilot.');
    }
    if (state.docked) {
      ship.vx *= Math.max(0, 1 - 3 * dt);
      ship.vy *= Math.max(0, 1 - 3 * dt);
      const fuelWant = Math.min(ANCHORAGE.refuelRate * dt, 100 - state.fuel);
      const fuelBuy = Math.min(fuelWant, state.credits / ANCHORAGE.refuelPrice);
      state.fuel += fuelBuy;
      state.credits -= fuelBuy * ANCHORAGE.refuelPrice;
      const hullWant = Math.min(ANCHORAGE.repairRate * dt, 100 - state.hull);
      const hullBuy = Math.min(hullWant, state.credits / ANCHORAGE.repairPrice);
      state.hull += hullBuy;
      state.credits -= hullBuy * ANCHORAGE.repairPrice;
    }

    // Thrust burns fuel; with an empty tank the ship only drifts. The title
    // screen's backdrop flies without burning any. Thrust also breaks a dock:
    // the ship pulls away from the station and services stop on their own.
    const canThrust = harmless || state.fuel > 0;
    if (thrust && canThrust) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
      if (!harmless) {
        state.fuel = Math.max(0, state.fuel - SHIP.fuelBurn * dt);
        if (state.fuel === 0) {
          events |= EVENT_LOW_FUEL;
          addLog('Fuel empty. The Lantern drifts. Press B to call the rescue tug.');
        }
      }
      state.thrustLevel = 1;
      const tailX = ship.x - Math.cos(ship.angle) * 16;
      const tailY = ship.y - Math.sin(ship.angle) * 16;
      spawnParticle(
        tailX, tailY,
        -Math.cos(ship.angle) * 90 + range(random, -25, 25),
        -Math.sin(ship.angle) * 90 + range(random, -25, 25),
        0.35, 3, '#ffb347',
      );
    } else {
      state.thrustLevel = 0;
    }
    if (brake && canThrust) {
      const sp = Math.hypot(ship.vx, ship.vy);
      if (sp > 1) {
        const cut = Math.min(sp, SHIP.brake * dt);
        ship.vx -= (ship.vx / sp) * cut;
        ship.vy -= (ship.vy / sp) * cut;
      }
    }

    // Gentle drag, then clamp the speed.
    const damp = Math.max(0, 1 - SHIP.damping * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    const sp2 = Math.hypot(ship.vx, ship.vy);
    if (sp2 > SHIP.maxSpeed) {
      ship.vx = (ship.vx / sp2) * SHIP.maxSpeed;
      ship.vy = (ship.vy / sp2) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    // The system edge pushes the ship back: the Reach is only so big.
    const margin = 60;
    if (ship.x < margin || ship.x > WORLD.width - margin || ship.y < margin || ship.y > WORLD.height - margin) {
      ship.x = Math.min(WORLD.width - margin, Math.max(margin, ship.x));
      ship.y = Math.min(WORLD.height - margin, Math.max(margin, ship.y));
      ship.vx *= -0.4;
      ship.vy *= -0.4;
    }

    // Scanning: a started scan advances while the ship stays in range.
    if (controls.scan && !state.scanTarget && !harmless) tryScan();
    if (state.scanTarget) {
      const target = state.scanTarget;
      const inRange = dist(ship.x, ship.y, target.x, target.y) <= SHIP.scanRange;
      if (!inRange) {
        state.scanProgress = Math.max(0, state.scanProgress - dt * 0.5);
        if (state.scanProgress === 0) state.scanTarget = null;
      } else {
        const before = state.scanProgress;
        state.scanProgress += dt / SHIP.scanSeconds;
        if (Math.floor(state.scanProgress * 4) !== Math.floor(before * 4)) events |= EVENT_SCAN_TICK;
        if (state.scanProgress >= 1) events |= completeScan(target);
      }
    }

    if (!harmless) {
      // Heat near the star, and the flare's burning wave.
      const starDist = dist(ship.x, ship.y, STAR.x, STAR.y);
      state.heatWarning = starDist < STAR.heatRadius;
      if (state.heatWarning) {
        state.hull = Math.max(0, state.hull - HEAT.damagePerSecond * dt);
        if (state.hull <= 0) {
          state.outcome = 'lost';
          addLog('The Lantern cooked in the star’s glare. Hull lost.');
          events |= EVENT_OVER;
        }
      }
      state.flareWarning = state.flarePhase !== 'calm';
      if (state.flarePhase === 'active' && starDist < STAR.flareRadius) {
        state.hull = Math.max(0, state.hull - FLARE.damagePerSecond * dt);
        if (state.hull <= 0) {
          state.outcome = 'lost';
          addLog('Caught in the flare. The Lantern is lost.');
          events |= EVENT_OVER;
        }
      }
      // Asteroids: a hit costs hull and throws the ship aside.
      for (const rock of asteroids) {
        const d = dist(ship.x, ship.y, rock.x, rock.y);
        if (d < rock.radius + SHIP.radius) {
          const nx = (ship.x - rock.x) / Math.max(1, d);
          const ny = (ship.y - rock.y) / Math.max(1, d);
          const into = ship.vx * nx + ship.vy * ny;
          if (into < 0) {
            ship.vx -= 2 * into * nx;
            ship.vy -= 2 * into * ny;
          }
          ship.x = rock.x + nx * (rock.radius + SHIP.radius + 1);
          ship.y = rock.y + ny * (rock.radius + SHIP.radius + 1);
          const hit = damage(7 + Math.min(6, Math.abs(into) * 0.02), 'An asteroid tore the hull open.');
          events |= hit;
          if (events & EVENT_OVER) break;
        }
      }
    }

    // Particles age and drift.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!p.ring) {
        p.vx *= Math.max(0, 1 - 2 * dt);
        p.vy *= Math.max(0, 1 - 2 * dt);
      }
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.2);
    return events;
  }

  /** The world (if any) under a world-space point, for hover labels and clicks. */
  function worldAt(x, y) {
    if (dist(x, y, ANCHORAGE.x, ANCHORAGE.y) < ANCHORAGE.radius + 60) {
      return { name: ANCHORAGE.name, kind: 'home station', x: ANCHORAGE.x, y: ANCHORAGE.y, scanned: 0, total: 0, docked: state.docked };
    }
    for (const w of worlds) {
      if (dist(x, y, w.x, w.y) < w.def.radius + 70) {
        return {
          name: w.def.name,
          kind: w.def.kind,
          x: w.x,
          y: w.y,
          scanned: w.anomalies.filter((a) => a.scanned).length,
          total: w.anomalies.length,
          blurb: w.def.blurb,
        };
      }
    }
    if (state.signalRevealed && !state.signalScanned && dist(x, y, SIGNAL.x, SIGNAL.y) < 200) {
      return { name: SIGNAL.name, kind: 'unknown signal', x: SIGNAL.x, y: SIGNAL.y, scanned: 0, total: 1 };
    }
    return null;
  }

  /** What the HUD should hint at right now, or null. */
  function hint() {
    if (state.outcome) return null;
    if (state.docked) {
      if (state.fuel < 100 || state.hull < 100) return 'Docked — refuelling and repairing. Thrust to undock.';
      return 'Docked — tanks full, hull patched. Thrust to undock.';
    }
    if (state.fuel <= 0) return 'Stranded — press B to call the rescue tug (25 cr).';
    if (state.scanTarget) return 'Scanning… hold position.';
    if (state.navTarget) return 'Autopilot engaged — flying to the marked point.';
    const near = nearestUnscannedAnomaly(ship.x, ship.y, SHIP.scanRange);
    if (near) return `In range of ${near.name} — press E or click it to scan.`;
    if (state.signalRevealed && !state.signalScanned) return 'The Signal waits at the system’s edge — plot a course.';
    if (state.scanned === 0) return 'Fly to a world — click space to set a course, or steer with W A S D.';
    return 'Find an unscanned anomaly — the chart (M) shows where they hide.';
  }

  reset();
  return {
    state,
    reset,
    step,
    setNavTarget,
    clearNavTarget,
    tryScan,
    callTug,
    worldAt,
    hint,
    nearestUnscannedAnomaly,
    SIGNAL,
    TOTAL_ANOMALIES,
  };
}
