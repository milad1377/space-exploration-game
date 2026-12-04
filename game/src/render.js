// Drawing only: the world's state and the current screen in, pixels out. The
// camera follows the ship across the 4200 x 4200 system; the HUD shows fuel,
// hull, credits, survey data and the mission log; M opens the full star chart.
// Planets are drawn with seeded surface detail, so the same seed always paints
// the same worlds.
import { ANCHORAGE, FIELD, FONT, PALETTE, SHIP, SIGNAL, STAR, WORLD } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WON = 'won';

const LOG_SHOWN = 6;
const CHART_SIZE = 190;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function fmtTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: WORLD.cx, y: WORLD.cy, zoom: 1 };
  const random = createRandom(987654321);

  // The starfield: three parallax layers of stars spread over the whole system.
  const starLayers = [[], [], []];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = [320, 200, 100][layer];
    for (let i = 0; i < count; i += 1) {
      starLayers[layer].push({
        x: random() * WORLD.width,
        y: random() * WORLD.height,
        r: 0.6 + random() * (layer === 2 ? 1.6 : 1.0),
        tw: random() * Math.PI * 2,
      });
    }
  }
  // Irregular asteroid outlines, one per rock, fixed at first sight.
  const rockShapes = new Map();
  function rockShape(index, radius) {
    if (!rockShapes.has(index)) {
      const shapeRandom = createRandom(5000 + index * 97);
      const points = [];
      const n = 8;
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2;
        const r = radius * (0.72 + shapeRandom() * 0.5);
        points.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      rockShapes.set(index, points);
    }
    return rockShapes.get(index);
  }
  // Crater dots per world, fixed by the world's id.
  const craterCache = new Map();
  function craters(id, count, radius) {
    if (!craterCache.has(id)) {
      const shapeRandom = createRandom([...id].reduce((a, c) => a + c.charCodeAt(0), 7));
      const list = [];
      for (let i = 0; i < count; i += 1) {
        const a = shapeRandom() * Math.PI * 2;
        const d = Math.sqrt(shapeRandom()) * radius * 0.82;
        list.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: radius * (0.06 + shapeRandom() * 0.12) });
      }
      craterCache.set(id, list);
    }
    return craterCache.get(id);
  }

  const fonts = new Map();
  function font(size, weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? weight + ' ' : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Screen CSS pixels -> field coordinates (1280 x 720 space), for HUD hits. */
  function screenToField(sx, sy) {
    const ratio = window.devicePixelRatio || 1;
    return { x: (sx * ratio - view.x) / view.scale, y: (sy * ratio - view.y) / view.scale };
  }

  /** Screen CSS pixels -> world coordinates, for clicks and hover labels. */
  function screenToWorld(sx, sy) {
    const ratio = window.devicePixelRatio || 1;
    const fx = (sx * ratio - view.x) / view.scale;
    const fy = (sy * ratio - view.y) / view.scale;
    const left = camera.x - FIELD.width / 2 / camera.zoom;
    const top = camera.y - FIELD.height / 2 / camera.zoom;
    return { x: left + fx / camera.zoom, y: top + fy / camera.zoom };
  }

  /** World coordinates -> screen CSS pixels, for hover hit tests. */
  function worldToScreen(wx, wy) {
    const ratio = window.devicePixelRatio || 1;
    const left = camera.x - FIELD.width / 2 / camera.zoom;
    const top = camera.y - FIELD.height / 2 / camera.zoom;
    const fx = (wx - left) * camera.zoom;
    const fy = (wy - top) * camera.zoom;
    return { x: (fx * view.scale + view.x) / ratio, y: (fy * view.scale + view.y) / ratio };
  }

  function text(value, x, y, size, color, align = 'left', weight = '') {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function updateCamera(state, now) {
    const ship = state.ship;
    camera.x = clamp(ship.x, FIELD.width / 2 / camera.zoom, WORLD.width - FIELD.width / 2 / camera.zoom);
    camera.y = clamp(ship.y, FIELD.height / 2 / camera.zoom, WORLD.height - FIELD.height / 2 / camera.zoom);
    if (state.shake > 0) {
      const mag = state.shake * 7;
      camera.x += (Math.sin(now * 0.09) + Math.sin(now * 0.041)) * mag * 0.5;
      camera.y += (Math.cos(now * 0.07) + Math.sin(now * 0.053)) * mag * 0.5;
    }
  }

  function drawStarfield(now) {
    context.fillStyle = PALETTE.sky;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (let layer = 0; layer < 3; layer += 1) {
      const parallax = [0.25, 0.5, 0.8][layer];
      const left = camera.x - FIELD.width / 2 / camera.zoom;
      const top = camera.y - FIELD.height / 2 / camera.zoom;
      const ox = (left * parallax) % WORLD.width;
      const oy = (top * parallax) % WORLD.height;
      for (const star of starLayers[layer]) {
        let sx = star.x - ox;
        let sy = star.y - oy;
        if (sx < 0) sx += WORLD.width;
        if (sy < 0) sy += WORLD.height;
        // Only stars inside the camera's view are painted.
        if (sx < left || sx > left + FIELD.width / camera.zoom) continue;
        if (sy < top || sy > top + FIELD.height / camera.zoom) continue;
        const alpha = 0.35 + 0.65 * Math.abs(Math.sin(now * 0.001 + star.tw));
        context.globalAlpha = alpha * (0.45 + layer * 0.25);
        context.fillStyle = layer === 2 ? '#cfe4ff' : '#ffffff';
        context.beginPath();
        context.arc(sx, sy, star.r, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function drawStar(now, flarePhase) {
    const pulse = 1 + Math.sin(now * 0.002) * 0.03;
    const glow = context.createRadialGradient(STAR.x, STAR.y, STAR.radius * 0.4, STAR.x, STAR.y, STAR.radius * 3.2);
    const glowColor = flarePhase === 'active' ? 'rgba(255, 90, 40, 0.5)' : 'rgba(255, 190, 90, 0.4)';
    glow.addColorStop(0, glowColor);
    glow.addColorStop(0.4, 'rgba(255, 160, 60, 0.12)');
    glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(STAR.x, STAR.y, STAR.radius * 3.2, 0, Math.PI * 2);
    context.fill();
    const body = context.createRadialGradient(
      STAR.x - STAR.radius * 0.25, STAR.y - STAR.radius * 0.25, 4,
      STAR.x, STAR.y, STAR.radius * pulse,
    );
    body.addColorStop(0, '#fff7d6');
    body.addColorStop(0.55, '#ffd34d');
    body.addColorStop(1, '#ff7a2f');
    context.fillStyle = body;
    context.beginPath();
    context.arc(STAR.x, STAR.y, STAR.radius * pulse, 0, Math.PI * 2);
    context.fill();
    // Flare warning ring.
    if (flarePhase === 'warn') {
      const blink = 0.35 + 0.35 * Math.sin(now * 0.012);
      context.globalAlpha = blink;
      context.strokeStyle = '#ff5d4d';
      context.lineWidth = 4;
      context.beginPath();
      context.arc(STAR.x, STAR.y, STAR.radius + 26, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
    if (flarePhase === 'active') {
      const t = (now % 900) / 900;
      context.globalAlpha = 0.5 * (1 - t);
      context.strokeStyle = '#ff8a3d';
      context.lineWidth = 10;
      context.beginPath();
      context.arc(STAR.x, STAR.y, STAR.radius + t * 560, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
  }

  function drawOrbitLines(state) {
    context.strokeStyle = 'rgba(120, 150, 220, 0.14)';
    context.lineWidth = 1;
    for (const w of state.worlds) {
      if (w.def.moonOf) continue;
      context.beginPath();
      context.arc(STAR.x, STAR.y, w.def.orbit, 0, Math.PI * 2);
      context.stroke();
    }
    context.strokeStyle = 'rgba(120, 150, 220, 0.10)';
    context.beginPath();
    context.arc(STAR.x, STAR.y, 1900, 0, Math.PI * 2);
    context.stroke();
  }

  function drawPlanet(w, now) {
    const def = w.def;
    // Atmosphere halo.
    const halo = context.createRadialGradient(w.x, w.y, def.radius * 0.7, w.x, w.y, def.radius * 1.9);
    halo.addColorStop(0, def.colors[2] + '44');
    halo.addColorStop(1, def.colors[2] + '00');
    context.fillStyle = halo;
    context.beginPath();
    context.arc(w.x, w.y, def.radius * 1.9, 0, Math.PI * 2);
    context.fill();
    // Body.
    const body = context.createRadialGradient(
      w.x - def.radius * 0.35, w.y - def.radius * 0.35, def.radius * 0.1,
      w.x, w.y, def.radius,
    );
    body.addColorStop(0, def.colors[2]);
    body.addColorStop(0.55, def.colors[0]);
    body.addColorStop(1, def.colors[1]);
    context.fillStyle = body;
    context.beginPath();
    context.arc(w.x, w.y, def.radius, 0, Math.PI * 2);
    context.fill();
    // Surface detail: bands for the gas giant, craters for the rest.
    context.save();
    context.beginPath();
    context.arc(w.x, w.y, def.radius, 0, Math.PI * 2);
    context.clip();
    if (def.id === 'goliath') {
      for (let i = 0; i < 7; i += 1) {
        context.fillStyle = i % 2 === 0 ? 'rgba(255, 235, 200, 0.20)' : 'rgba(120, 70, 30, 0.22)';
        context.fillRect(w.x - def.radius, w.y - def.radius + (i * def.radius * 2) / 7, def.radius * 2, def.radius * 2 / 7);
      }
      context.fillStyle = 'rgba(230, 90, 60, 0.55)';
      context.beginPath();
      context.ellipse(w.x + def.radius * 0.25, w.y + def.radius * 0.35, def.radius * 0.3, def.radius * 0.16, 0, 0, Math.PI * 2);
      context.fill();
    } else if (def.id === 'verdant') {
      context.fillStyle = 'rgba(255, 255, 255, 0.25)';
      for (let i = 0; i < 4; i += 1) {
        const cx = w.x - def.radius * 0.6 + i * def.radius * 0.4;
        const cy = w.y + Math.sin(now * 0.0004 + i * 2.1) * def.radius * 0.25;
        context.beginPath();
        context.ellipse(cx, cy, def.radius * 0.34, def.radius * 0.1, 0.3, 0, Math.PI * 2);
        context.fill();
      }
    } else if (def.id === 'ember') {
      context.strokeStyle = 'rgba(255, 220, 120, 0.7)';
      context.lineWidth = 2;
      for (let i = 0; i < 4; i += 1) {
        context.beginPath();
        const y0 = w.y - def.radius * 0.6 + i * def.radius * 0.45;
        context.moveTo(w.x - def.radius * 0.8, y0);
        context.bezierCurveTo(w.x - def.radius * 0.2, y0 + 8, w.x + def.radius * 0.2, y0 - 8, w.x + def.radius * 0.85, y0 + 4);
        context.stroke();
      }
    } else {
      for (const c of craters(def.id, def.id === 'frostfall' ? 7 : 9, def.radius)) {
        context.fillStyle = 'rgba(0, 0, 0, 0.18)';
        context.beginPath();
        context.arc(w.x + c.x, w.y + c.y, c.r, 0, Math.PI * 2);
        context.fill();
      }
    }
    // Night side shading.
    const shade = context.createLinearGradient(w.x - def.radius, w.y, w.x + def.radius, w.y);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,10,0.35)');
    context.fillStyle = shade;
    context.fillRect(w.x - def.radius, w.y - def.radius, def.radius * 2, def.radius * 2);
    context.restore();
    // Name label.
    text(def.name, w.x, w.y - def.radius - 12, 15, PALETTE.text, 'center', '600');
    // Anomaly markers: diamonds, filled once scanned.
    for (const a of w.anomalies) {
      const scanned = a.scanned;
      context.save();
      context.translate(a.x, a.y);
      context.rotate(Math.PI / 4);
      const size = scanned ? 7 : 9;
      context.fillStyle = scanned ? PALETTE.data : PALETTE.scan;
      if (!scanned) context.globalAlpha = 0.65 + 0.35 * Math.sin(now * 0.006);
      context.fillRect(-size / 2, -size / 2, size, size);
      context.restore();
      context.globalAlpha = 1;
    }
  }

  function drawStation(state, now) {
    const x = ANCHORAGE.x;
    const y = ANCHORAGE.y;
    context.save();
    context.translate(x, y);
    // Docking range ring.
    context.strokeStyle = 'rgba(89, 242, 208, 0.18)';
    context.lineWidth = 1.5;
    context.setLineDash([8, 8]);
    context.beginPath();
    context.arc(0, 0, ANCHORAGE.dockRange, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    // Station: hub, rotating ring, solar wings.
    context.rotate(now * 0.0004);
    context.strokeStyle = '#9fb4d8';
    context.lineWidth = 5;
    context.beginPath();
    context.arc(0, 0, 26, 0, Math.PI * 2);
    context.stroke();
    context.rotate(-now * 0.0004);
    context.fillStyle = '#c8d4ea';
    context.beginPath();
    context.arc(0, 0, 12, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#2a6db0';
    context.fillRect(-34, -4, 18, 8);
    context.fillRect(16, -4, 18, 8);
    context.fillStyle = state.docked ? '#59f2d0' : '#ffb347';
    context.beginPath();
    context.arc(0, 0, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
    text(ANCHORAGE.name, x, y - ANCHORAGE.radius - 14, 15, PALETTE.text, 'center', '600');
  }

  function drawAsteroids(state) {
    for (let i = 0; i < state.asteroids.length; i += 1) {
      const rock = state.asteroids[i];
      const shape = rockShape(i, rock.radius);
      context.save();
      context.translate(rock.x, rock.y);
      context.rotate(rock.spin);
      context.fillStyle = '#8a7f6a';
      context.beginPath();
      context.moveTo(shape[0][0], shape[0][1]);
      for (let j = 1; j < shape.length; j += 1) context.lineTo(shape[j][0], shape[j][1]);
      context.closePath();
      context.fill();
      context.strokeStyle = '#5d5344';
      context.lineWidth = 1.5;
      context.stroke();
      context.restore();
    }
  }

  function drawShip(state, now) {
    const ship = state.ship;
    const blink = Math.floor(now / 500) % 2 === 0;
    context.save();
    context.translate(ship.x, ship.y);
    // Engine flame while thrusting.
    if (state.thrustLevel > 0) {
      const flick = 14 + Math.sin(now * 0.05) * 5;
      const flame = context.createLinearGradient(-14, 0, -14 - flick, 0);
      flame.addColorStop(0, 'rgba(255, 200, 90, 0.9)');
      flame.addColorStop(1, 'rgba(255, 120, 40, 0)');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-12, -5);
      context.lineTo(-14 - flick, 0);
      context.lineTo(-12, 5);
      context.closePath();
      context.fill();
    }
    context.rotate(ship.angle);
    // Blink while invulnerable after a hit.
    if (ship.invulnerable === 0 || Math.floor(ship.invulnerable * 10) % 2 === 1) {
      context.fillStyle = PALETTE.ship;
      context.beginPath();
      context.moveTo(18, 0);
      context.lineTo(-10, -9);
      context.lineTo(-5, 0);
      context.lineTo(-10, 9);
      context.closePath();
      context.fill();
      context.fillStyle = '#2a6db0';
      context.beginPath();
      context.arc(6, 0, 4, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ff5d4d';
      context.fillRect(-12, -2, 3, 4);
    }
    context.restore();
    // Nav light.
    if (blink) {
      context.fillStyle = '#ff5d4d';
      context.beginPath();
      context.arc(ship.x, ship.y - 12, 2, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const lifeFrac = p.life / p.max;
      if (p.ring) {
        context.globalAlpha = lifeFrac * 0.8;
        context.strokeStyle = p.color;
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(p.x, p.y, p.size + (1 - lifeFrac) * 130, 0, Math.PI * 2);
        context.stroke();
      } else {
        context.globalAlpha = lifeFrac;
        context.fillStyle = p.color;
        context.beginPath();
        context.arc(p.x, p.y, p.size * lifeFrac + 0.5, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function drawNavTarget(state, now) {
    const target = state.navTarget;
    if (!target) return;
    const pulse = 5 + Math.sin(now * 0.006) * 2;
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.save();
    context.translate(target.x, target.y);
    context.rotate(Math.PI / 4);
    context.strokeRect(-pulse, -pulse, pulse * 2, pulse * 2);
    context.restore();
    context.setLineDash([6, 8]);
    context.strokeStyle = 'rgba(89, 242, 208, 0.35)';
    context.beginPath();
    context.moveTo(state.ship.x, state.ship.y);
    context.lineTo(target.x, target.y);
    context.stroke();
    context.setLineDash([]);
  }

  function drawScan(state, now) {
    const target = state.scanTarget;
    if (!target) return;
    const progress = state.scanProgress;
    context.strokeStyle = 'rgba(89, 242, 208, 0.25)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(target.x, target.y, SHIP.scanRange * 0.45, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = PALETTE.scan;
    context.lineWidth = 4;
    context.beginPath();
    context.arc(target.x, target.y, 30, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    context.stroke();
    const label = target.isSignal ? 'Scanning the Signal…' : `Scanning ${target.name}…`;
    text(label, target.x, target.y - 44, 14, PALETTE.scan, 'center', '600');
    const ringPhase = (now % 1200) / 1200;
    context.globalAlpha = 0.5 * (1 - ringPhase);
    context.strokeStyle = PALETTE.scan;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(target.x, target.y, 20 + ringPhase * 60, 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = 1;
  }

  function drawSignal(state, now) {
    if (!state.signalRevealed || state.signalScanned) return;
    const pulse = 0.6 + 0.4 * Math.sin(now * 0.005);
    const glow = context.createRadialGradient(SIGNAL.x, SIGNAL.y, 4, SIGNAL.x, SIGNAL.y, 90);
    glow.addColorStop(0, `rgba(197, 140, 255, ${0.5 * pulse})`);
    glow.addColorStop(1, 'rgba(197, 140, 255, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(SIGNAL.x, SIGNAL.y, 90, 0, Math.PI * 2);
    context.fill();
    context.save();
    context.translate(SIGNAL.x, SIGNAL.y);
    context.rotate(Math.PI / 4);
    context.fillStyle = '#c58cff';
    context.fillRect(-8, -8, 16, 16);
    context.restore();
    text(SIGNAL.name, SIGNAL.x, SIGNAL.y - 26, 15, '#c58cff', 'center', '600');
  }

  function bar(x, y, w, h, frac, color, label, valueText) {
    context.fillStyle = 'rgba(0, 0, 0, 0.45)';
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * clamp(frac, 0, 1)), h - 2);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x, y, w, h);
    text(label, x, y - 6, 12, PALETTE.muted, 'left', '600');
    text(valueText, x + w, y - 6, 12, PALETTE.text, 'right');
  }

  function drawHud(state, screen, best, muted, hintText, chartOpen = false) {
    // Top-left cluster: fuel, hull, credits, survey data.
    const x = 20;
    bar(x, 44, 210, 12, state.fuel / 100, state.fuel < 25 ? PALETTE.danger : PALETTE.fuel, 'FUEL', `${Math.floor(state.fuel)}`);
    bar(x, 84, 210, 12, state.hull / 100, state.hull < 30 ? PALETTE.danger : PALETTE.hull, 'HULL', `${Math.floor(state.hull)}`);
    text(`◈ ${Math.floor(state.credits)} cr`, x, 128, 16, PALETTE.credits, 'left', '600');
    text(`◆ Data ${state.scanned} / 12`, x + 130, 128, 16, PALETTE.data, 'left', '600');
    // Top-centre: mission clock and objective (hidden under the open chart).
    if (!chartOpen) {
      text(fmtTime(state.elapsed), FIELD.width / 2, 34, 22, PALETTE.text, 'center', '600');
      const objective = state.signalRevealed && !state.signalScanned
        ? 'Scan the Signal at the system’s edge'
        : state.scanned === 12
          ? 'All anomalies logged'
          : `Survey the Reach — ${12 - state.scanned} anomalies left`;
      text(objective, FIELD.width / 2, 58, 14, PALETTE.muted, 'center');
    }
    // Top-right: sound toggle and chart hint.
    text(muted ? '🔇 muted (X)' : '🔊 sound (X)', FIELD.width - 20, 34, 14, PALETTE.muted, 'right');
    text('M — star chart', FIELD.width - 20, 58, 14, PALETTE.muted, 'right');
    if (best > 0) text(`Best mission: ${fmtTime(best)}`, FIELD.width - 20, 82, 13, PALETTE.dim, 'right');

    // Warnings.
    let warnY = 96;
    if (state.flarePhase === 'warn') {
      text('⚠ SOLAR FLARE INCOMING — keep clear of the star', FIELD.width / 2, warnY, 17, PALETTE.warn, 'center', '700');
      warnY += 26;
    } else if (state.flarePhase === 'active') {
      text('☀ SOLAR FLARE — burning near the star', FIELD.width / 2, warnY, 17, PALETTE.danger, 'center', '700');
      warnY += 26;
    }
    if (state.heatWarning && state.flarePhase === 'calm') {
      text('⚠ HULL OVERHEATING — pull away from the star', FIELD.width / 2, warnY, 16, PALETTE.warn, 'center', '700');
      warnY += 26;
    }
    if (state.fuel <= 0) {
      text('FUEL EMPTY — press B to call the rescue tug (25 cr)', FIELD.width / 2, warnY, 16, PALETTE.danger, 'center', '700');
    }

    // Mission log, right side.
    const logX = FIELD.width - 300;
    const logY = 108;
    context.fillStyle = 'rgba(8, 12, 26, 0.72)';
    context.fillRect(logX, logY, 280, 30 + LOG_SHOWN * 22);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(logX, logY, 280, 30 + LOG_SHOWN * 22);
    text('MISSION LOG', logX + 12, logY + 21, 13, PALETTE.accent, 'left', '700');
    const entries = state.log.slice(-LOG_SHOWN);
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const line = `${fmtTime(entry.t)}  ${entry.text}`;
      text(line.length > 46 ? line.slice(0, 45) + '…' : line, logX + 12, logY + 46 + i * 22, 12.5, PALETTE.text);
    }

    // Minimap (star chart) bottom-left.
    const chartX = 20;
    const chartY = FIELD.height - CHART_SIZE - 16;
    drawMiniChart(state, chartX, chartY, CHART_SIZE);

    // Hint bar, bottom centre.
    if (screen === SCREEN_PLAY && hintText) {
      text(hintText, FIELD.width / 2, FIELD.height - 22, 15, PALETTE.text, 'center');
    }
  }

  function drawMiniChart(state, x, y, size) {
    const scale = size / WORLD.width;
    context.fillStyle = 'rgba(8, 12, 26, 0.72)';
    context.fillRect(x, y, size, size);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(x, y, size, size);
    text('KESTREL REACH', x + 8, y + 16, 11, PALETTE.muted, 'left', '700');
    // Star.
    context.fillStyle = '#ffd34d';
    context.beginPath();
    context.arc(x + STAR.x * scale, y + STAR.y * scale, 5, 0, Math.PI * 2);
    context.fill();
    // Worlds.
    for (const w of state.worlds) {
      context.fillStyle = w.def.colors[0];
      context.beginPath();
      context.arc(x + w.x * scale, y + w.y * scale, 3.5, 0, Math.PI * 2);
      context.fill();
      for (const a of w.anomalies) {
        if (a.scanned) continue;
        context.fillStyle = PALETTE.scan;
        context.fillRect(x + a.x * scale - 1.5, y + a.y * scale - 1.5, 3, 3);
      }
    }
    // Anchorage.
    context.fillStyle = '#59f2d0';
    context.fillRect(x + ANCHORAGE.x * scale - 2, y + ANCHORAGE.y * scale - 2, 4, 4);
    // Signal.
    if (state.signalRevealed && !state.signalScanned) {
      context.fillStyle = '#c58cff';
      context.beginPath();
      context.arc(x + SIGNAL.x * scale, y + SIGNAL.y * scale, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Nav target.
    if (state.navTarget) {
      context.strokeStyle = PALETTE.accent;
      context.strokeRect(x + state.navTarget.x * scale - 3, y + state.navTarget.y * scale - 3, 6, 6);
    }
    // Ship.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(x + state.ship.x * scale, y + state.ship.y * scale, 3, 0, Math.PI * 2);
    context.fill();
    // Viewport box.
    const vw = FIELD.width / camera.zoom * scale;
    const vh = FIELD.height / camera.zoom * scale;
    context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    context.strokeRect(
      x + (camera.x - FIELD.width / 2 / camera.zoom) * scale,
      y + (camera.y - FIELD.height / 2 / camera.zoom) * scale,
      vw, vh,
    );
  }

  function drawFullChart(state, now) {
    const size = 560;
    const x = (FIELD.width - size) / 2;
    const y = (FIELD.height - size) / 2 - 10;
    const scale = size / WORLD.width;
    context.fillStyle = 'rgba(4, 7, 16, 0.92)';
    context.fillRect(x - 16, y - 44, size + 32, size + 92);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(x - 16, y - 44, size + 32, size + 92);
    text('STAR CHART — KESTREL REACH', FIELD.width / 2, y - 18, 18, PALETTE.text, 'center', '700');
    // Star.
    const glow = context.createRadialGradient(x + STAR.x * scale, y + STAR.y * scale, 2, x + STAR.x * scale, y + STAR.y * scale, 40);
    glow.addColorStop(0, 'rgba(255, 211, 77, 0.8)');
    glow.addColorStop(1, 'rgba(255, 211, 77, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x + STAR.x * scale, y + STAR.y * scale, 40, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffd34d';
    context.beginPath();
    context.arc(x + STAR.x * scale, y + STAR.y * scale, 12, 0, Math.PI * 2);
    context.fill();
    text('Kestrel', x + STAR.x * scale - 18, y + STAR.y * scale + 4, 12, PALETTE.muted, 'right');
    // Orbit rings.
    context.strokeStyle = 'rgba(120, 150, 220, 0.18)';
    for (const w of state.worlds) {
      if (w.def.moonOf) continue;
      context.beginPath();
      context.arc(x + STAR.x * scale, y + STAR.y * scale, w.def.orbit * scale, 0, Math.PI * 2);
      context.stroke();
    }
    // Worlds and their anomalies.
    for (const w of state.worlds) {
      const wx = x + w.x * scale;
      const wy = y + w.y * scale;
      context.fillStyle = w.def.colors[0];
      context.beginPath();
      context.arc(wx, wy, Math.max(6, w.def.radius * scale * 2.2), 0, Math.PI * 2);
      context.fill();
      text(`${w.def.name}  ${w.anomalies.filter((a) => a.scanned).length}/${w.anomalies.length}`, wx, wy - 14, 12, PALETTE.text, 'center', '600');
      for (const a of w.anomalies) {
        context.fillStyle = a.scanned ? PALETTE.data : PALETTE.scan;
        const ax = x + a.x * scale;
        const ay = y + a.y * scale;
        context.save();
        context.translate(ax, ay);
        context.rotate(Math.PI / 4);
        context.fillRect(-3.5, -3.5, 7, 7);
        context.restore();
      }
    }
    // Anchorage, signal, nav target, ship.
    context.fillStyle = '#59f2d0';
    context.fillRect(x + ANCHORAGE.x * scale - 4, y + ANCHORAGE.y * scale - 4, 8, 8);
    text(ANCHORAGE.name, x + ANCHORAGE.x * scale, y + ANCHORAGE.y * scale + 20, 12, PALETTE.text, 'center');
    if (state.signalRevealed && !state.signalScanned) {
      const pulse = 5 + Math.sin(now * 0.006) * 2;
      context.fillStyle = '#c58cff';
      context.beginPath();
      context.arc(x + SIGNAL.x * scale, y + SIGNAL.y * scale, pulse, 0, Math.PI * 2);
      context.fill();
      text(SIGNAL.name, x + SIGNAL.x * scale, y + SIGNAL.y * scale - 12, 12, '#c58cff', 'center', '600');
    }
    if (state.navTarget) {
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 2;
      context.strokeRect(x + state.navTarget.x * scale - 5, y + state.navTarget.y * scale - 5, 10, 10);
    }
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(x + state.ship.x * scale, y + state.ship.y * scale, 5, 0, Math.PI * 2);
    context.fill();
    text('◆ unscanned anomaly    ◆ logged    M or click to close', FIELD.width / 2, y + size + 26, 13, PALETTE.muted, 'center');
  }

  function drawTooltip(hover) {
    if (!hover) return;
    const lines = [hover.name, hover.kind];
    if (hover.total > 0) lines.push(`Anomalies logged: ${hover.scanned}/${hover.total}`);
    if (hover.blurb) lines.push(hover.blurb);
    if (hover.docked) lines.push('Docked — refuelling & repairs');
    const width = 300;
    const height = 24 + lines.length * 20;
    const x = clamp(hover.screenX + 18, 8, FIELD.width - width - 8);
    const y = clamp(hover.screenY + 14, 8, FIELD.height - height - 8);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.strokeRect(x, y, width, height);
    lines.forEach((line, i) => {
      text(line, x + 12, y + 24 + i * 20, i === 0 ? 15 : 12.5, i === 0 ? PALETTE.text : PALETTE.muted, 'left', i === 0 ? '700' : '');
    });
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const lineHeight = 30;
    const height = 150 + lines.length * lineHeight + 66;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 66, 44, PALETTE.text, 'center', '700');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 118 + i * lineHeight, 19, i === 0 ? PALETTE.accent : PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 20, PALETTE.credits, 'center', '600');
  }

  function missionRating(state) {
    if (state.outcome !== 'won') return '';
    const hullBonus = state.hull / 100;
    const timeBonus = Math.max(0, 1 - state.elapsed / 900);
    const score = hullBonus * 0.5 + timeBonus * 0.5;
    if (score > 0.8) return 'S — Flawless survey';
    if (score > 0.6) return 'A — Fine flying';
    if (score > 0.4) return 'B — Solid work';
    return 'C — It counts. Barely.';
  }

  /** Paint one frame: the system, then the HUD or a panel for the screen. */
  function draw(state, screen, best, extras = {}) {
    const now = performance.now();
    const { chartOpen = false, hover = null, muted = false, hint = null } = extras;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    updateCamera(state, now);
    // World space: camera transform.
    const zoomScale = view.scale * camera.zoom;
    const left = camera.x - FIELD.width / 2 / camera.zoom;
    const top = camera.y - FIELD.height / 2 / camera.zoom;
    context.setTransform(zoomScale, 0, 0, zoomScale, view.x - left * zoomScale, view.y - top * zoomScale);
    drawStarfield(now);
    drawOrbitLines(state);
    drawStar(now, state.flarePhase);
    drawAsteroids(state);
    for (const w of state.worlds) drawPlanet(w, now);
    drawStation(state, now);
    drawSignal(state, now);
    drawParticles(state);
    drawNavTarget(state, now);
    drawScan(state, now);
    drawShip(state, now);
    // Screen space: HUD and panels.
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Chart six worlds. Log twelve anomalies. Find the Signal.',
        'W A S D — steer & thrust · Click space — set a course · E — scan',
        'Dock at Lantern Anchorage to refuel & repair · M — star chart',
        best > 0 ? `Best mission: ${fmtTime(best)}` : 'Your first survey awaits, pilot.',
      ];
      drawPanel('KESTREL REACH', lines, 'Press Space or click to launch');
      return;
    }
    drawHud(state, screen, best, muted, hint, chartOpen);
    if (chartOpen && screen === SCREEN_PLAY) drawFullChart(state, now);
    if (hover && screen === SCREEN_PLAY && !chartOpen) drawTooltip(hover);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The Reach will wait for you.', 'M — star chart · X — sound · R — restart'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const lines = [
        `Survey data: ${state.scanned} / 12 anomalies logged`,
        `Time in the Reach: ${fmtTime(state.elapsed)}`,
        `Credits earned: ${state.creditsEarned}`,
        best > 0 ? `Best mission: ${fmtTime(best)}` : '',
      ].filter((l) => l !== '');
      drawPanel('The Lantern is lost', lines, 'Press Space or click to fly again');
    } else if (screen === SCREEN_WON) {
      const lines = [
        missionRating(state),
        `All 12 anomalies logged — and the Signal answered.`,
        `Time: ${fmtTime(state.elapsed)} · Hull: ${Math.floor(state.hull)}% · Credits: ${Math.floor(state.credits)}`,
        best > 0 ? `Best mission: ${fmtTime(best)}` : '',
      ].filter((l) => l !== '');
      drawPanel('MISSION COMPLETE', lines, 'Press Space or click to survey again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToWorld, worldToScreen, screenToField };
}
