// Kestrel Reach — the game itself.
// State machine, physics, scanning, resources, hazards, docking, the
// mission autopilot and the debug handle the verify script drives.
// The world (world.js) and the drawing (render.js) are separate; this
// file is the rules that join them.

import {
  CANVAS_W,
  CANVAS_H,
  WORLD_W,
  WORLD_H,
  STAR_X,
  STAR_Y,
  STAR_RADIUS,
  SHIP_RADIUS,
  SHIP_THRUST,
  SHIP_MAX_SPEED,
  SHIP_DRAG,
  FUEL_MAX,
  FUEL_THRUST_DRAIN,
  FUEL_IDLE_DRAIN,
  HULL_MAX,
  CREDITS_START,
  SCAN_CREDIT,
  SIGNAL_CREDIT,
  REFUEL_RATE,
  REPAIR_RATE,
  RESCUE_COST,
  SCAN_RANGE,
  SCAN_TIME,
  SIGNAL_SCAN_TIME,
  SURVEY_RANGE,
  FLARE_DANGER,
  FLARE_DPS,
  STAR_HEAT_RADIUS,
  STAR_HEAT_DPS,
  ASTEROID_DAMAGE,
  WORLD_BUMP_DAMAGE,
  STATION,
  SIGNAL,
  LOG_LINES,
} from './config.js';
import {
  buildSystem,
  updateSystem,
  dist,
  distToStar,
  maybeRevealSignal,
  countSurveyed,
  countScanned,
  totalAnomalies,
} from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { seedFromQuery, flagFromQuery } from './random.js';

const STEP = 1 / 60; // fixed physics step, seconds

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createGame(canvas, opts = {}) {
  const seed = opts.seed ?? seedFromQuery(window.location.search);
  const autoStart = opts.autopilot ?? flagFromQuery(window.location.search, 'autopilot');
  const sys = buildSystem(seed);
  const input = createInput(canvas);
  const audio = createAudio();
  const renderer = createRenderer(canvas);

  const game = {
    sys,
    seed,
    phase: 'title', // title | playing | chart | paused | won | lost
    elapsed: 0,
    timeScale: 1,
    log: [],
    particles: [],
    surveyedCount: 0,
    scannedCount: 0,
    docked: false,
    stranded: false,
    loseReason: '',
    winStats: null,
    ship: null,
    autoPlan: null, // mission autopilot queue
    autoTarget: null, // {x, y, kind, world?, anomaly?}
  };

  function resetShip() {
    game.ship = {
      x: STATION.x,
      y: STATION.y + 120,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      fuel: FUEL_MAX,
      hull: HULL_MAX,
      credits: CREDITS_START,
      thrusting: false,
      scanning: false,
      scanTarget: null,
      scanProgress: 0,
      scanTime: 0,
      invuln: 0,
      autoTarget: null,
    };
    game.autoTarget = null;
    game.autoPlan = null;
    game.docked = false;
    game.stranded = false;
    game.loseReason = '';
    game.winStats = null;
    game.particles = [];
  }

  resetShip();

  function addLog(text, hot = false) {
    game.log.push({ text, hot, t: game.elapsed });
    if (game.log.length > 40) game.log.splice(0, game.log.length - 40);
  }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      game.particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.5 + Math.random() * 0.5,
        maxLife: 1,
        size: 1.5 + Math.random() * 2.5,
        color,
      });
    }
  }

  function startMission() {
    game.phase = 'playing';
    game.elapsed = 0;
    addLog('Kestrel away from Wayfarer Anchorage. Good hunting, Captain.', true);
    addLog('Survey six worlds. Scan twelve anomalies. Find the Signal.');
    audio.unlock();
    if (autoStart) startMissionAutopilot();
  }

  // ---- mission autopilot -------------------------------------------------
  // A plan is a queue of steps. Each step is flown to, then done:
  //   survey <world> — arrive inside the world's survey ring
  //   scan <anomaly> — arrive in scan range and scan it
  //   station — dock, refuel and repair
  //   signal — fly out and scan the Signal
  function buildMissionPlan() {
    const plan = [];
    for (const w of sys.worlds) {
      plan.push({ kind: 'survey', world: w });
      for (const a of w.anomalies) plan.push({ kind: 'scan', world: w, anomaly: a });
    }
    plan.push({ kind: 'signal' });
    return plan;
  }

  function startMissionAutopilot() {
    game.autoPlan = buildMissionPlan();
    game.autoTarget = null;
    addLog('Autopilot engaged — full survey pattern.', true);
  }

  // Steer toward a point: desired velocity minus current velocity is the
  // thrust direction. Close in, the desired velocity is zero, so the ship
  // brakes to a hover instead of circling its target.
  function steerToward(tx, ty) {
    const ship = game.ship;
    const dx = tx - ship.x;
    const dy = ty - ship.y;
    const d = Math.hypot(dx, dy);
    if (d < 1) return { thrust: 0, angle: ship.angle, arrived: true };
    const cruise = d < 50 ? 0 : 300;
    const dvx = (dx / d) * cruise - ship.vx;
    const dvy = (dy / d) * cruise - ship.vy;
    const dv = Math.hypot(dvx, dvy);
    if (dv < 8) return { thrust: 0, angle: Math.atan2(dy, dx), arrived: d < 50 };
    return {
      thrust: Math.min(1, dv / 240),
      angle: Math.atan2(dvy, dvx),
      arrived: d < 50,
    };
  }

  function currentTargetPos() {
    const t = game.ship.autoTarget;
    if (!t) return null;
    if (t.kind === 'world') return { x: t.world.x, y: t.world.y };
    if (t.kind === 'anomaly') return { x: t.anomaly.x, y: t.anomaly.y };
    if (t.kind === 'signal') return { x: sys.signal.x, y: sys.signal.y };
    if (t.kind === 'station') return { x: STATION.x, y: STATION.y };
    return { x: t.x, y: t.y };
  }

  // Advance the mission autopilot one step. Called each physics step.
  function updateAutopilot() {
    const ship = game.ship;
    if (!game.autoPlan || game.autoPlan.length === 0) {
      ship.autoTarget = null;
      game.autoTarget = null;
      return;
    }
    // Refuel / repair detour: if fuel or hull is low and the next step is
    // far, go home first instead of risking the leg.
    if ((ship.fuel < 32 || ship.hull < 45) && !game.autoPlan[0].detour) {
      const next = game.autoPlan[0];
      const tp = targetPosOf(next);
      if (tp && dist(ship.x, ship.y, tp.x, tp.y) > 700) {
        game.autoPlan.unshift({ kind: 'station', detour: true });
        addLog('Low on fuel or hull — autopilot diverting to Wayfarer Anchorage.', true);
      }
    }
    const step = game.autoPlan[0];
    if (step.kind === 'survey') {
      const w = step.world;
      if (w.surveyed) {
        game.autoPlan.shift();
        return;
      }
      ship.autoTarget = { kind: 'world', world: w };
      const p = { x: w.x, y: w.y };
      const d = dist(ship.x, ship.y, p.x, p.y);
      if (d < w.size + SURVEY_RANGE) {
        game.autoPlan.shift();
      }
      return;
    }
    if (step.kind === 'scan') {
      const a = step.anomaly;
      if (a.scanned) {
        game.autoPlan.shift();
        return;
      }
      ship.autoTarget = { kind: 'anomaly', world: step.world, anomaly: a };
      if (!ship.scanning && dist(ship.x, ship.y, a.x, a.y) <= SCAN_RANGE) {
        beginScan(a, false);
      }
      return;
    }
    if (step.kind === 'station') {
      if (game.docked) {
        refuelShip();
        repairShip();
        game.autoPlan.shift();
        addLog('Tanks full, hull patched. Resuming survey.', true);
        return;
      }
      ship.autoTarget = { kind: 'station' };
      return;
    }
    if (step.kind === 'signal') {
      if (sys.signal.scanned) {
        game.autoPlan.shift();
        return;
      }
      ship.autoTarget = { kind: 'signal' };
      if (!ship.scanning && dist(ship.x, ship.y, sys.signal.x, sys.signal.y) <= SIGNAL.scanRange) {
        beginScan(null, true);
      }
      return;
    }
  }

  function targetPosOf(step) {
    if (step.kind === 'survey') return { x: step.world.x, y: step.world.y };
    if (step.kind === 'scan') return { x: step.anomaly.x, y: step.anomaly.y };
    if (step.kind === 'station') return { x: STATION.x, y: STATION.y };
    if (step.kind === 'signal') return { x: sys.signal.x, y: sys.signal.y };
    return null;
  }

  // ---- scanning -----------------------------------------------------------
  function nearestScannable() {
    const ship = game.ship;
    let best = null;
    let bestD = Infinity;
    for (const w of sys.worlds) {
      for (const a of w.anomalies) {
        if (a.scanned) continue;
        const d = dist(ship.x, ship.y, a.x, a.y);
        if (d <= SCAN_RANGE && d < bestD) {
          bestD = d;
          best = { anomaly: a, signal: false };
        }
      }
    }
    if (sys.signal.revealed && !sys.signal.scanned) {
      const d = dist(ship.x, ship.y, sys.signal.x, sys.signal.y);
      if (d <= SIGNAL.scanRange && d < bestD) {
        best = { anomaly: null, signal: true };
      }
    }
    return best;
  }

  function beginScan(anomaly, isSignal) {
    const ship = game.ship;
    if (ship.scanning) return;
    ship.scanning = true;
    ship.scanProgress = 0;
    ship.scanTime = isSignal ? SIGNAL_SCAN_TIME : SCAN_TIME;
    ship.scanTarget = isSignal ? { x: sys.signal.x, y: sys.signal.y, signal: true } : { x: anomaly.x, y: anomaly.y, anomaly };
    audio.scanStart();
  }

  function finishScan() {
    const ship = game.ship;
    const target = ship.scanTarget;
    ship.scanning = false;
    ship.scanProgress = 0;
    ship.scanTarget = null;
    if (!target) return;
    if (target.signal) {
      if (countSurveyed(sys) < sys.worlds.length) {
        addLog('The Signal hums — chart every world before you take it.', true);
        return;
      }
      sys.signal.scanned = true;
      ship.credits += SIGNAL_CREDIT;
      burst(sys.signal.x, sys.signal.y, '#c98aff', 40, 160);
      addLog('THE SIGNAL SCANNED — the Reach is mapped!', true);
      audio.signal();
      winMission();
      return;
    }
    const a = target.anomaly;
    a.scanned = true;
    ship.credits += SCAN_CREDIT;
    game.scannedCount = countScanned(sys);
    burst(a.x, a.y, '#7fe0a8', 26, 120);
    addLog(`Scanned ${a.name} (+${SCAN_CREDIT} cr). ${game.scannedCount}/${totalAnomalies()} anomalies.`, true);
    audio.scanDone();
    if (maybeRevealSignal(sys)) {
      addLog('Something is out there — THE SIGNAL has revealed itself!', true);
      audio.signal();
    }
  }

  // ---- docking / resources -----------------------------------------------
  function refuelShip() {
    const ship = game.ship;
    const need = FUEL_MAX - ship.fuel;
    if (need <= 0.5) return;
    const cost = need * REFUEL_RATE;
    if (ship.credits >= cost) {
      ship.credits -= cost;
      ship.fuel = FUEL_MAX;
      addLog(`Refuelled to full (−${cost.toFixed(0)} cr).`);
    } else if (ship.credits > 0) {
      const bought = ship.credits / REFUEL_RATE;
      ship.fuel += bought;
      addLog(`Refuelled ${bought.toFixed(0)} fuel — credits spent.`);
      ship.credits = 0;
    }
  }

  function repairShip() {
    const ship = game.ship;
    const need = HULL_MAX - ship.hull;
    if (need <= 0.5) return;
    const cost = need * REPAIR_RATE;
    if (ship.credits >= cost) {
      ship.credits -= cost;
      ship.hull = HULL_MAX;
      addLog(`Hull repaired to full (−${cost.toFixed(0)} cr).`);
    } else if (ship.credits > 0) {
      const fixed = ship.credits / REPAIR_RATE;
      ship.hull += fixed;
      addLog(`Hull patched ${fixed.toFixed(0)} — credits spent.`);
      ship.credits = 0;
    }
  }

  function winMission() {
    game.phase = 'won';
    const t = Math.floor(game.elapsed);
    game.winStats = {
      time: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`,
      hull: Math.round(game.ship.hull),
      fuel: Math.round(game.ship.fuel),
      credits: Math.floor(game.ship.credits),
    };
    audio.win();
  }

  function loseMission(reason) {
    if (game.phase === 'lost') return;
    game.phase = 'lost';
    game.loseReason = reason;
    burst(game.ship.x, game.ship.y, '#ff8a5c', 60, 220);
    audio.lose();
  }

  // ---- physics step -------------------------------------------------------
  function step(dt) {
    if (game.phase === 'title' || game.phase === 'won' || game.phase === 'lost') {
      // The title screen still drifts the system so it feels alive.
      if (game.phase === 'title') updateSystem(sys, dt);
      return;
    }
    if (game.phase === 'paused' || game.phase === 'chart') return;

    game.elapsed += dt;
    updateSystem(sys, dt);
    const ship = game.ship;
    if (ship.invuln > 0) ship.invuln -= dt;

    // --- steering ---------------------------------------------------------
    let thrust = 0;
    let desiredAngle = ship.angle;
    if (game.stranded) {
      thrust = 0;
    } else if (ship.autoTarget || (game.autoPlan && game.autoPlan.length > 0)) {
      // A mission plan drives the target; a manual click drives it directly.
      // Only advance the plan when one is actually running — a manual
      // click-to-fly target must survive without a plan behind it.
      if (game.autoPlan && game.autoPlan.length > 0) {
        updateAutopilot();
        if (game.autoPlan.length === 0) {
          ship.autoTarget = null;
          game.autoTarget = null;
        }
      }
      const tp = currentTargetPos();
      if (tp) {
        const s = steerToward(tp.x, tp.y);
        thrust = s.thrust;
        desiredAngle = s.angle;
      }
      // A manual point target clears itself on arrival.
      if (ship.autoTarget && ship.autoTarget.kind === 'point' && tp) {
        if (dist(ship.x, ship.y, tp.x, tp.y) < 50) {
          ship.autoTarget = null;
          game.autoTarget = null;
        }
      }
    } else {
      const tv = input.thrustVector();
      if (tv.x !== 0 || tv.y !== 0) {
        thrust = 1;
        desiredAngle = Math.atan2(tv.y, tv.x);
      }
    }
    // Turn toward the desired heading, limited so the ship feels weighty.
    let diff = desiredAngle - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = 5.2 * dt;
    ship.angle += clamp(diff, -maxTurn, maxTurn);

    // --- thrust and fuel ---------------------------------------------------
    ship.thrusting = thrust > 0 && ship.fuel > 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * SHIP_THRUST * thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP_THRUST * thrust * dt;
      ship.fuel -= FUEL_THRUST_DRAIN * thrust * dt;
      // Exhaust puffs.
      if (Math.random() < 0.6) {
        game.particles.push({
          x: ship.x - Math.cos(ship.angle) * 16,
          y: ship.y - Math.sin(ship.angle) * 16,
          vx: -Math.cos(ship.angle) * 60 + (Math.random() - 0.5) * 30,
          vy: -Math.sin(ship.angle) * 60 + (Math.random() - 0.5) * 30,
          life: 0.4,
          maxLife: 0.4,
          size: 2 + Math.random() * 2,
          color: '#ffb35c',
        });
      }
    }
    ship.fuel -= FUEL_IDLE_DRAIN * dt;
    if (ship.fuel <= 0) {
      ship.fuel = 0;
      if (!game.stranded) {
        game.stranded = true;
        game.autoPlan = null;
        ship.autoTarget = null;
        addLog('Fuel empty — stranded. Press B for the rescue tug.', true);
      }
    }

    // --- drag and speed cap ------------------------------------------------
    const drag = Math.max(0, 1 - SHIP_DRAG * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP_MAX_SPEED) {
      ship.vx = (ship.vx / speed) * SHIP_MAX_SPEED;
      ship.vy = (ship.vy / speed) * SHIP_MAX_SPEED;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    ship.x = clamp(ship.x, 40, WORLD_W - 40);
    ship.y = clamp(ship.y, 40, WORLD_H - 40);

    // --- docking ------------------------------------------------------------
    const dStation = dist(ship.x, ship.y, STATION.x, STATION.y);
    const wasDocked = game.docked;
    game.docked = dStation < STATION.dockRange && speed < 90;
    if (game.docked && !wasDocked) {
      addLog('Docked at Wayfarer Anchorage. R refuel · T repair.');
      audio.dock();
    }

    // --- surveying ----------------------------------------------------------
    for (const w of sys.worlds) {
      if (!w.surveyed && dist(ship.x, ship.y, w.x, w.y) < w.size + SURVEY_RANGE) {
        w.surveyed = true;
        game.surveyedCount = countSurveyed(sys);
        addLog(`Surveyed ${w.name} (${w.kind}) — ${game.surveyedCount}/6 worlds.`, true);
        audio.survey();
        burst(w.x, w.y, w.glow, 18, 90);
      }
    }

    // --- scanning -----------------------------------------------------------
    if (ship.scanning) {
      const t = ship.scanTarget;
      const inRange = t && (
        (t.signal && dist(ship.x, ship.y, sys.signal.x, sys.signal.y) <= SIGNAL.scanRange) ||
        (t.anomaly && dist(ship.x, ship.y, t.anomaly.x, t.anomaly.y) <= SCAN_RANGE)
      );
      if (!inRange) {
        ship.scanning = false;
        ship.scanProgress = 0;
        ship.scanTarget = null;
        addLog('Scan interrupted — out of range.');
      } else {
        ship.scanProgress += dt / ship.scanTime;
        if (Math.random() < 0.5) {
          game.particles.push({
            x: t.x + (Math.random() - 0.5) * 30,
            y: t.y + (Math.random() - 0.5) * 30,
            vx: 0, vy: -20,
            life: 0.5, maxLife: 0.5,
            size: 1.5,
            color: '#7fe0a8',
          });
        }
        if (ship.scanProgress >= 1) finishScan();
      }
    }

    // --- world collisions ---------------------------------------------------
    for (const w of sys.worlds) {
      const d = dist(ship.x, ship.y, w.x, w.y);
      const minD = w.size + SHIP_RADIUS;
      if (d < minD) {
        const nx = (ship.x - w.x) / (d || 1);
        const ny = (ship.y - w.y) / (d || 1);
        ship.x = w.x + nx * minD;
        ship.y = w.y + ny * minD;
        const vn = ship.vx * nx + ship.vy * ny;
        if (vn < 0) {
          ship.vx -= 2 * vn * nx;
          ship.vy -= 2 * vn * ny;
          ship.vx *= 0.6;
          ship.vy *= 0.6;
        }
        if (ship.invuln <= 0) {
          ship.hull -= WORLD_BUMP_DAMAGE;
          ship.invuln = 1;
          burst(ship.x, ship.y, '#ffb35c', 14, 120);
          audio.bump();
          addLog(`Clipped ${w.name} — hull ${Math.round(ship.hull)}.`);
        }
      }
    }

    // --- asteroid collisions ------------------------------------------------
    for (const rock of sys.asteroids) {
      const d = dist(ship.x, ship.y, rock.x, rock.y);
      const minD = rock.size + SHIP_RADIUS;
      if (d < minD) {
        const nx = (ship.x - rock.x) / (d || 1);
        const ny = (ship.y - rock.y) / (d || 1);
        ship.x = rock.x + nx * minD;
        ship.y = rock.y + ny * minD;
        const vn = ship.vx * nx + ship.vy * ny;
        if (vn < 0) {
          ship.vx -= 2 * vn * nx;
          ship.vy -= 2 * vn * ny;
          ship.vx *= 0.55;
          ship.vy *= 0.55;
        }
        if (ship.invuln <= 0) {
          ship.hull -= ASTEROID_DAMAGE;
          ship.invuln = 1;
          burst(ship.x, ship.y, '#c9bda6', 20, 150);
          audio.bump();
          addLog(`Asteroid impact — hull ${Math.round(ship.hull)}.`, true);
        }
      }
    }

    // --- star heat and flares ------------------------------------------------
    const dStar = distToStar(ship.x, ship.y);
    if (dStar < STAR_RADIUS + STAR_HEAT_RADIUS) {
      ship.hull -= STAR_HEAT_DPS * dt;
      if (Math.random() < 0.1) addLog('Too close to Helios — hull burning!');
    }
    if (sys.flareActive && dStar < FLARE_DANGER) {
      ship.hull -= FLARE_DPS * dt;
    }
    if (sys.flareWarn && !sys.flareWarned) {
      sys.flareWarned = true;
      addLog('⚠ Solar flare incoming — keep clear of the star!', true);
      audio.flareWarn();
    }
    if (!sys.flareWarn) sys.flareWarned = false;

    // --- particles -----------------------------------------------------------
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) game.particles.splice(i, 1);
    }

    // --- lose checks ---------------------------------------------------------
    if (ship.hull <= 0) {
      ship.hull = 0;
      loseMission('Hull breached — the Kestrel broke apart.');
    }

    audio.setThrust(ship.thrusting ? 1 : 0);
  }

  // ---- per-frame input (keys that act on press, clicks) --------------------
  function handleInput() {
    if (game.phase === 'title') {
      if (input.wasPressed('Enter') || input.clicked) {
        audio.unlock();
        startMission();
      }
      return;
    }
    if (input.wasPressed('x')) {
      audio.setMuted(!audio.isMuted());
      addLog(audio.isMuted() ? 'Sound muted.' : 'Sound on.');
    }
    if (game.phase === 'won' || game.phase === 'lost') {
      if (input.wasPressed('r')) {
        // Fresh run, same seed's system rebuilt.
        const fresh = buildSystem(game.seed);
        game.sys = fresh;
        game.elapsed = 0;
        game.log = [];
        game.surveyedCount = 0;
        game.scannedCount = 0;
        resetShip();
        game.phase = 'playing';
        addLog('Kestrel away again. Good hunting, Captain.', true);
        if (autoStart) startMissionAutopilot();
      }
      return;
    }
    if (input.wasPressed('p')) {
      game.phase = game.phase === 'paused' ? 'playing' : 'paused';
      return;
    }
    if (input.wasPressed('m')) {
      game.phase = game.phase === 'chart' ? 'playing' : 'chart';
      return;
    }
    if (game.phase !== 'playing') return;

    if (input.wasPressed('e') || input.wasPressed(' ')) {
      const target = nearestScannable();
      if (target && !game.ship.scanning) {
        beginScan(target.anomaly, target.signal);
      }
    }
    if (input.wasPressed('b') && game.stranded) {
      if (game.ship.credits >= RESCUE_COST) {
        game.ship.credits -= RESCUE_COST;
        game.ship.x = STATION.x;
        game.ship.y = STATION.y + 120;
        game.ship.vx = 0;
        game.ship.vy = 0;
        game.ship.fuel = 25;
        game.stranded = false;
        addLog(`Rescue tug towed you home (−${RESCUE_COST} cr). Fuel 25.`, true);
        audio.dock();
      } else {
        loseMission('Adrift with no credits for the tug.');
      }
    }
    if (game.docked) {
      if (input.wasPressed('r')) refuelShip();
      if (input.wasPressed('t')) repairShip();
    }
    // Click to fly: a world or anomaly near the click becomes the target.
    if (input.clicked && input.clickX !== null) {
      const cam = cameraForClick();
      const wx = input.clickX + cam.x;
      const wy = input.clickY + cam.y;
      let best = null;
      let bestD = 70;
      for (const w of sys.worlds) {
        const d = dist(wx, wy, w.x, w.y);
        if (d < w.size + 30 && d < bestD + w.size) {
          bestD = d;
          best = { kind: 'world', world: w };
        }
        for (const a of w.anomalies) {
          const da = dist(wx, wy, a.x, a.y);
          if (da < 34 && da < bestD) {
            bestD = da;
            best = { kind: 'anomaly', world: w, anomaly: a };
          }
        }
      }
      if (!best && sys.signal.revealed) {
        const d = dist(wx, wy, sys.signal.x, sys.signal.y);
        if (d < 60) best = { kind: 'signal' };
      }
      if (!best && dist(wx, wy, STATION.x, STATION.y) < STATION.radius + 40) {
        best = { kind: 'station' };
      }
      if (best) {
        game.autoPlan = null;
        game.ship.autoTarget = best;
        game.autoTarget = best;
        audio.click();
      } else {
        game.autoPlan = null;
        game.ship.autoTarget = { kind: 'point', x: wx, y: wy };
        game.autoTarget = game.ship.autoTarget;
        audio.click();
      }
    }
  }

  function cameraForClick() {
    const ship = game.ship;
    return {
      x: clamp(ship.x - CANVAS_W / 2, 0, WORLD_W - CANVAS_W),
      y: clamp(ship.y - CANVAS_H / 2, 0, WORLD_H - CANVAS_H),
    };
  }

  // ---- main loop ------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let running = false;

  function frame(now) {
    if (!running) return;
    const dtMs = Math.min(100, now - last);
    last = now;
    handleInput();
    // Fixed-step substeps. timeScale multiplies real time: at 6 the
    // mission plays six times faster (used by the headless verify).
    // Each substep is at most STEP so the physics stays stable.
    const gameDt = (dtMs / 1000) * game.timeScale;
    let remaining = gameDt;
    let guard = 0;
    while (remaining > 0 && guard < 60) {
      const s = Math.min(remaining, STEP);
      step(s);
      remaining -= s;
      guard++;
    }
    renderer.render(game);
    input.endFrame();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
    addLog('KESTREL REACH — survey ship Kestrel, seed ' + seed + '.');
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  // ---- debug handle (verify script and screenshot staging) ------------------
  const api = {
    game,
    start,
    stop,
    startMission,
    startMissionAutopilot,
    state() {
      return {
        phase: game.phase,
        elapsed: game.elapsed,
        surveyed: game.surveyedCount,
        scanned: game.scannedCount,
        signalRevealed: sys.signal.revealed,
        signalScanned: sys.signal.scanned,
        hull: game.ship.hull,
        fuel: game.ship.fuel,
        credits: game.ship.credits,
        x: game.ship.x,
        y: game.ship.y,
        stranded: game.stranded,
        docked: game.docked,
        winStats: game.winStats,
        loseReason: game.loseReason,
      };
    },
    setTimeScale(n) {
      game.timeScale = Math.max(1, Math.round(n));
    },
  };
  window.__kestrel = api;

  return api;
}
