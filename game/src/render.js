// Kestrel Reach — rendering.
// Everything the player sees is drawn here on one canvas: the starfield,
// the star and its orbits, the worlds and their anomalies, the belt, the
// ship and its exhaust, the station, and the whole HUD (resource bars,
// mission log, minimap) plus the title, chart, pause and end screens.

import { CANVAS_W, CANVAS_H, STAR_X, STAR_Y, STAR_RADIUS, STATION, LOG_LINES } from './config.js';
import { dist } from './world.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;

  // Camera: follows the ship, clamped to the world edges.
  function cameraFor(ship) {
    const x = clamp(ship.x - CANVAS_W / 2, 0, 4200 - CANVAS_W);
    const y = clamp(ship.y - CANVAS_H / 2, 0, 4200 - CANVAS_H);
    return { x, y };
  }

  function drawStarfield(sys, cam, time) {
    ctx.fillStyle = '#04060f';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    for (const s of sys.starfield) {
      const sx = s.x - cam.x;
      const sy = s.y - cam.y;
      if (sx < -4 || sx > CANVAS_W + 4 || sy < -4 || sy > CANVAS_H + 4) continue;
      const tw = 0.55 + 0.45 * Math.sin(time * 1.4 + s.twinkle);
      ctx.globalAlpha = tw;
      ctx.fillStyle = s.warm ? '#ffe9c4' : '#cfe4ff';
      ctx.fillRect(sx, sy, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawStar(sys, cam) {
    const sx = STAR_X - cam.x;
    const sy = STAR_Y - cam.y;
    const flare = sys.flareActive ? 1 : sys.flareWarn ? 0.45 : 0;
    // Glow halo.
    const glow = ctx.createRadialGradient(sx, sy, STAR_RADIUS * 0.4, sx, sy, STAR_RADIUS * (2.6 + flare * 1.4));
    glow.addColorStop(0, 'rgba(255, 214, 120, 0.55)');
    glow.addColorStop(0.5, 'rgba(255, 150, 60, 0.18)');
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, STAR_RADIUS * (2.6 + flare * 1.4), 0, Math.PI * 2);
    ctx.fill();
    // Body.
    const body = ctx.createRadialGradient(sx - 30, sy - 30, 10, sx, sy, STAR_RADIUS);
    body.addColorStop(0, '#fff7d6');
    body.addColorStop(0.55, '#ffd166');
    body.addColorStop(1, '#ff7b24');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(sx, sy, STAR_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    // Flare arcs while burning.
    if (sys.flareActive) {
      ctx.strokeStyle = 'rgba(255, 220, 130, 0.9)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + sys.time * 0.7;
        ctx.beginPath();
        ctx.arc(sx, sy, STAR_RADIUS + 14 + Math.sin(sys.time * 3 + i) * 8, a, a + 0.7);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#ffd166';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HELIOS', sx, sy + STAR_RADIUS + 22);
  }

  function drawOrbits(sys, cam) {
    ctx.strokeStyle = 'rgba(140, 170, 220, 0.14)';
    ctx.lineWidth = 1;
    for (const w of sys.worlds) {
      ctx.beginPath();
      ctx.arc(STAR_X - cam.x, STAR_Y - cam.y, w.orbitR, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Belt ring.
    ctx.strokeStyle = 'rgba(160, 140, 110, 0.20)';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(STAR_X - cam.x, STAR_Y - cam.y, 1865, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  function drawWorlds(sys, cam, time) {
    for (const w of sys.worlds) {
      const x = w.x - cam.x;
      const y = w.y - cam.y;
      if (x < -160 || x > CANVAS_W + 160 || y < -160 || y > CANVAS_H + 160) continue;
      // Glow.
      const glow = ctx.createRadialGradient(x, y, w.size * 0.5, x, y, w.size * 2.1);
      glow.addColorStop(0, w.glow + '55');
      glow.addColorStop(1, w.glow + '00');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, w.size * 2.1, 0, Math.PI * 2);
      ctx.fill();
      // Body with a terminator: lit half faces the star.
      const toStar = Math.atan2(STAR_Y - w.y, STAR_X - w.x);
      const grad = ctx.createLinearGradient(
        x + Math.cos(toStar) * w.size, y + Math.sin(toStar) * w.size,
        x - Math.cos(toStar) * w.size, y - Math.sin(toStar) * w.size,
      );
      grad.addColorStop(0, w.color);
      grad.addColorStop(1, '#0a0d18');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, w.size, 0, Math.PI * 2);
      ctx.fill();
      // Gas giant rings.
      if (w.id === 'goliath') {
        ctx.strokeStyle = 'rgba(232, 180, 120, 0.55)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.ellipse(x, y, w.size * 1.7, w.size * 0.45, -0.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(232, 180, 120, 0.3)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(x, y, w.size * 2.0, w.size * 0.55, -0.4, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Ice cap on the moon.
      if (w.id === 'frostfall') {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(x, y - w.size * 0.55, w.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
      // Surveyed tick.
      if (w.surveyed) {
        ctx.fillStyle = '#7fe0a8';
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('✓', x + w.size + 10, y - w.size - 4);
      }
      // Name.
      ctx.fillStyle = '#dfe8ff';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(w.name, x, y + w.size + 18);
      ctx.fillStyle = 'rgba(190, 205, 235, 0.75)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(w.kind, x, y + w.size + 33);
      // Its anomalies.
      for (const a of w.anomalies) {
        const ax = a.x - cam.x;
        const ay = a.y - cam.y;
        if (ax < -30 || ax > CANVAS_W + 30 || ay < -30 || ay > CANVAS_H + 30) continue;
        const pulse = 0.6 + 0.4 * Math.sin(time * 3 + a.x * 0.01);
        if (a.scanned) {
          ctx.fillStyle = '#7fe0a8';
          ctx.beginPath();
          ctx.arc(ax, ay, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0a0d18';
          ctx.font = '700 9px system-ui, sans-serif';
          ctx.fillText('✓', ax, ay + 3);
        } else {
          ctx.strokeStyle = `rgba(255, 214, 120, ${0.5 + pulse * 0.5})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(ax, ay, 10 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#ffd678';
          ctx.beginPath();
          ctx.arc(ax, ay, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawAsteroids(sys, cam) {
    ctx.fillStyle = '#8d8478';
    for (const rock of sys.asteroids) {
      const x = rock.x - cam.x;
      const y = rock.y - cam.y;
      if (x < -40 || x > CANVAS_W + 40 || y < -40 || y > CANVAS_H + 40) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rock.spinAngle);
      ctx.beginPath();
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = rock.size * (0.75 + 0.25 * Math.sin(i * 2.7 + rock.size));
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#7a7268';
      ctx.fill();
      ctx.strokeStyle = '#a89c88';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawStation(cam, time) {
    const x = STATION.x - cam.x;
    const y = STATION.y - cam.y;
    if (x < -160 || x > CANVAS_W + 160 || y < -160 || y > CANVAS_H + 160) return;
    // Rotating ring.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.15);
    ctx.strokeStyle = '#9fd8ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, STATION.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#cfeaff';
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * STATION.radius, Math.sin(a) * STATION.radius, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Core.
    ctx.fillStyle = '#1b2a44';
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9fd8ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#dfe8ff';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(STATION.name, x, y + STATION.radius + 20);
    ctx.fillStyle = 'rgba(190, 205, 235, 0.8)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('dock to refuel · repair', x, y + STATION.radius + 35);
  }

  function drawSignal(sys, cam, time) {
    if (!sys.signal.revealed) return;
    const x = sys.signal.x - cam.x;
    const y = sys.signal.y - cam.y;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    const r = 26 + pulse * 10;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r * 2.2);
    grad.addColorStop(0, 'rgba(190, 140, 255, 0.7)');
    grad.addColorStop(0.5, 'rgba(150, 90, 255, 0.25)');
    grad.addColorStop(1, 'rgba(150, 90, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(210, 170, 255, ${0.6 + pulse * 0.4})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    // Radiating rings.
    ctx.strokeStyle = 'rgba(210, 170, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r + 14 + ((time * 22) % 26), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e6d4ff';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sys.signal.scanned ? 'SIGNAL ✓' : 'THE SIGNAL', x, y - r - 12);
  }

  function drawParticles(particles, cam) {
    for (const p of particles) {
      const x = p.x - cam.x;
      const y = p.y - cam.y;
      if (x < -8 || x > CANVAS_W + 8 || y < -8 || y > CANVAS_H + 8) continue;
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawShip(ship, cam, time) {
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    // Exhaust flame while thrusting.
    if (ship.thrusting) {
      const flick = 0.7 + 0.3 * Math.sin(time * 40);
      const bx = x - Math.cos(ship.angle) * 16;
      const by = y - Math.sin(ship.angle) * 16;
      const grad = ctx.createRadialGradient(bx, by, 2, bx, by, 26 * flick);
      grad.addColorStop(0, 'rgba(255, 220, 130, 0.95)');
      grad.addColorStop(0.5, 'rgba(255, 140, 50, 0.6)');
      grad.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, 26 * flick, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ship.angle);
    // Hull: a dart with swept wings.
    ctx.fillStyle = '#e8eefc';
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7fa8d8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Cockpit.
    ctx.fillStyle = '#57c8ff';
    ctx.beginPath();
    ctx.arc(6, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Kestrel stripe.
    ctx.fillStyle = '#ff9a3d';
    ctx.fillRect(-8, -2, 8, 4);
    ctx.restore();
    // Scan beam while scanning.
    if (ship.scanning) {
      const t = ship.scanTarget;
      if (t) {
        const tx = t.x - cam.x;
        const ty = t.y - cam.y;
        ctx.strokeStyle = 'rgba(120, 255, 170, 0.7)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        // Progress ring on the target.
        ctx.strokeStyle = '#7fe0a8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tx, ty, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ship.scanProgress);
        ctx.stroke();
      }
    }
    // Autopilot course line.
    if (ship.autoTarget) {
      const tx = ship.autoTarget.x - cam.x;
      const ty = ship.autoTarget.y - cam.y;
      ctx.strokeStyle = 'rgba(160, 200, 255, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(160, 200, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(tx, ty, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function bar(x, y, w, h, frac, fill, label, text) {
    ctx.fillStyle = 'rgba(6, 10, 22, 0.72)';
    roundRect(ctx, x, y, w, h, 5);
    ctx.fill();
    ctx.fillStyle = fill;
    const inner = Math.max(0, Math.min(1, frac)) * (w - 4);
    if (inner > 0) {
      roundRect(ctx, x + 2, y + 2, inner, h - 4, 3);
      ctx.fill();
    }
    ctx.fillStyle = '#eaf1ff';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 8, y + h / 2 + 4);
    ctx.textAlign = 'right';
    ctx.fillText(text, x + w - 8, y + h / 2 + 4);
  }

  function drawHud(game) {
    const { ship, sys } = game;
    // Top-left: resources.
    bar(16, 14, 250, 22, ship.fuel / 100, '#f2a541', 'FUEL', `${Math.round(ship.fuel)}`);
    bar(16, 42, 250, 22, ship.hull / 100, ship.hull < 30 ? '#ff5a4e' : '#57c878', 'HULL', `${Math.round(ship.hull)}`);
    bar(16, 70, 250, 22, 1, '#5a7fd6', 'CREDITS', `${Math.floor(ship.credits)}`);
    // Mission progress.
    ctx.fillStyle = 'rgba(6, 10, 22, 0.72)';
    roundRect(ctx, 16, 100, 250, 64, 6);
    ctx.fill();
    ctx.fillStyle = '#eaf1ff';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`WORLDS  ${game.surveyedCount}/6`, 28, 122);
    ctx.fillText(`ANOMALIES  ${game.scannedCount}/12`, 28, 142);
    ctx.fillText(`SIGNAL  ${sys.signal.scanned ? 'FOUND ✓' : sys.signal.revealed ? 'REVEALED' : '···'}`, 28, 158);
    // Timer.
    ctx.fillStyle = '#eaf1ff';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    const t = Math.floor(game.elapsed);
    ctx.fillText(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, CANVAS_W - 16, 30);
    // Flare warning.
    if (sys.flareWarn || sys.flareActive) {
      const blink = sys.flareActive ? (Math.sin(game.elapsed * 10) > 0 ? 1 : 0.35) : 1;
      ctx.globalAlpha = blink;
      ctx.fillStyle = sys.flareActive ? '#ff5a4e' : '#ffb02e';
      ctx.font = '800 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sys.flareActive ? '☀ SOLAR FLARE — KEEP CLEAR OF THE STAR' : '⚠ SOLAR FLARE INCOMING', CANVAS_W / 2, 34);
      ctx.globalAlpha = 1;
    }
    // Dock prompt.
    if (game.docked) {
      ctx.fillStyle = 'rgba(6, 10, 22, 0.8)';
      roundRect(ctx, CANVAS_W / 2 - 190, CANVAS_H - 92, 380, 52, 8);
      ctx.fill();
      ctx.fillStyle = '#cfeaff';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DOCKED — Wayfarer Anchorage', CANVAS_W / 2, CANVAS_H - 68);
      ctx.fillStyle = '#9fd8ff';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('R refuel · T repair · (costs credits)', CANVAS_W / 2, CANVAS_H - 50);
    }
    // Stranded prompt.
    if (game.stranded) {
      ctx.fillStyle = 'rgba(60, 10, 10, 0.85)';
      roundRect(ctx, CANVAS_W / 2 - 210, CANVAS_H - 92, 420, 52, 8);
      ctx.fill();
      ctx.fillStyle = '#ffd7d0';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('STRANDED — fuel empty', CANVAS_W / 2, CANVAS_H - 68);
      ctx.fillStyle = '#ffb0a0';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(`Press B for the rescue tug (${20} credits)`, CANVAS_W / 2, CANVAS_H - 50);
    }
    // Log, bottom-left.
    ctx.fillStyle = 'rgba(6, 10, 22, 0.6)';
    const logH = LOG_LINES * 17 + 12;
    roundRect(ctx, 16, CANVAS_H - logH - 12, 430, logH, 6);
    ctx.fill();
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const lines = game.log.slice(-LOG_LINES);
    lines.forEach((line, i) => {
      ctx.fillStyle = line.hot ? '#ffd678' : 'rgba(220, 230, 250, 0.9)';
      ctx.fillText(line.text, 28, CANVAS_H - logH + 4 + (i + 1) * 17);
    });
    // Controls hint, bottom-right.
    ctx.fillStyle = 'rgba(6, 10, 22, 0.6)';
    roundRect(ctx, CANVAS_W - 330, CANVAS_H - 64, 314, 52, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(220, 230, 250, 0.9)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('WASD / arrows thrust · click to fly · E scan', CANVAS_W - 318, CANVAS_H - 44);
    ctx.fillText('M star chart · P pause · B rescue · X mute', CANVAS_W - 318, CANVAS_H - 26);
    drawMinimap(game);
  }

  function drawMinimap(game) {
    const { sys, ship } = game;
    const size = 150;
    const x0 = CANVAS_W - size - 16;
    const y0 = 100;
    const scale = size / 4200;
    ctx.fillStyle = 'rgba(6, 10, 22, 0.72)';
    roundRect(ctx, x0 - 6, y0 - 6, size + 12, size + 12, 6);
    ctx.fill();
    // Star.
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(x0 + STAR_X * scale, y0 + STAR_Y * scale, 5, 0, Math.PI * 2);
    ctx.fill();
    // Worlds.
    for (const w of sys.worlds) {
      ctx.fillStyle = w.color;
      ctx.beginPath();
      ctx.arc(x0 + w.x * scale, y0 + w.y * scale, 3.5, 0, Math.PI * 2);
      ctx.fill();
      for (const a of w.anomalies) {
        ctx.fillStyle = a.scanned ? '#7fe0a8' : '#ffd678';
        ctx.fillRect(x0 + a.x * scale - 1.5, y0 + a.y * scale - 1.5, 3, 3);
      }
    }
    // Station.
    ctx.fillStyle = '#9fd8ff';
    ctx.fillRect(x0 + STATION.x * scale - 2, y0 + STATION.y * scale - 2, 4, 4);
    // Signal.
    if (sys.signal.revealed) {
      ctx.fillStyle = '#c98aff';
      ctx.beginPath();
      ctx.arc(x0 + sys.signal.x * scale, y0 + sys.signal.y * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ship.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x0 + ship.x * scale, y0 + ship.y * scale, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x0 + ship.x * scale, y0 + ship.y * scale, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(220, 230, 250, 0.85)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('THE REACH', x0 - 2, y0 - 12);
  }

  function drawChart(game) {
    // Star chart overlay: the whole system at a glance.
    ctx.fillStyle = 'rgba(3, 5, 12, 0.88)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    const size = 560;
    const x0 = (CANVAS_W - size) / 2;
    const y0 = (CANVAS_H - size) / 2 - 10;
    const scale = size / 4200;
    ctx.strokeStyle = 'rgba(140, 170, 220, 0.25)';
    ctx.lineWidth = 1;
    for (const w of game.sys.worlds) {
      ctx.beginPath();
      ctx.arc(x0 + STAR_X * scale, y0 + STAR_Y * scale, w.orbitR * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(x0 + STAR_X * scale, y0 + STAR_Y * scale, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#eaf1ff';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STAR CHART — THE REACH', CANVAS_W / 2, y0 - 16);
    for (const w of game.sys.worlds) {
      const wx = x0 + w.x * scale;
      const wy = y0 + w.y * scale;
      ctx.fillStyle = w.color;
      ctx.beginPath();
      ctx.arc(wx, wy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eaf1ff';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(`${w.name} — ${w.surveyed ? 'surveyed ✓' : 'unsurveyed'}`, wx, wy - 14);
      for (const a of w.anomalies) {
        ctx.fillStyle = a.scanned ? '#7fe0a8' : '#ffd678';
        ctx.beginPath();
        ctx.arc(x0 + a.x * scale, y0 + a.y * scale, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#9fd8ff';
    ctx.fillRect(x0 + STATION.x * scale - 4, y0 + STATION.y * scale - 4, 8, 8);
    ctx.fillStyle = '#eaf1ff';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Wayfarer Anchorage', x0 + STATION.x * scale, y0 + STATION.y * scale + 22);
    if (game.sys.signal.revealed) {
      ctx.fillStyle = '#c98aff';
      ctx.beginPath();
      ctx.arc(x0 + game.sys.signal.x * scale, y0 + game.sys.signal.y * scale, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText('THE SIGNAL', x0 + game.sys.signal.x * scale, y0 + game.sys.signal.y * scale - 14);
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x0 + game.ship.x * scale, y0 + game.ship.y * scale, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(220, 230, 250, 0.9)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('M to close · click a world to fly there', CANVAS_W / 2, y0 + size + 24);
  }

  function overlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(3, 5, 12, 0.78)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = accent || '#ffd678';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, CANVAS_W / 2, 240);
    ctx.fillStyle = '#eaf1ff';
    ctx.font = '17px system-ui, sans-serif';
    lines.forEach((line, i) => {
      ctx.fillText(line, CANVAS_W / 2, 290 + i * 30);
    });
  }

  function drawTitle(game) {
    // A slow drift over the star field behind the title.
    const cam = { x: 1400 + Math.sin(game.elapsed * 0.05) * 300, y: 1400 };
    drawStarfield(game.sys, cam, game.elapsed);
    drawStar(game.sys, cam);
    ctx.fillStyle = 'rgba(3, 5, 12, 0.45)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#ffd678';
    ctx.font = '800 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KESTREL REACH', CANVAS_W / 2, 250);
    ctx.fillStyle = '#eaf1ff';
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('Pilot the survey ship Kestrel through a young star system.', CANVAS_W / 2, 300);
    ctx.fillText('Chart six worlds. Scan twelve anomalies. Find the Signal.', CANVAS_W / 2, 332);
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText('WASD / arrows to thrust · click to fly · E to scan · M star chart', CANVAS_W / 2, 400);
    const blink = 0.6 + 0.4 * Math.sin(game.elapsed * 3);
    ctx.globalAlpha = blink;
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText('CLICK OR PRESS ENTER TO LAUNCH', CANVAS_W / 2, 470);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(220, 230, 250, 0.75)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('Fuel and hull are precious. Dock at Wayfarer Anchorage to refuel and repair.', CANVAS_W / 2, 520);
  }

  return {
    render(game) {
      const { sys, ship } = game;
      if (game.phase === 'title') {
        drawTitle(game);
        return;
      }
      const cam = cameraFor(ship);
      drawStarfield(sys, cam, game.elapsed);
      drawOrbits(sys, cam);
      drawStar(sys, cam);
      drawAsteroids(sys, cam);
      drawWorlds(sys, cam, game.elapsed);
      drawStation(cam, game.elapsed);
      drawSignal(sys, cam, game.elapsed);
      drawParticles(game.particles, cam);
      drawShip(ship, cam, game.elapsed);
      drawHud(game);
      if (game.phase === 'chart') drawChart(game);
      if (game.phase === 'paused') {
        overlay('PAUSED', ['Press P to resume.', 'M star chart · X mute'], '#9fd8ff');
      }
      if (game.phase === 'won') {
        overlay('MISSION COMPLETE', [
          `The Signal is charted. The Reach is mapped.`,
          `Time ${game.winStats.time} · Hull ${game.winStats.hull} · Fuel ${game.winStats.fuel} · Credits ${game.winStats.credits}`,
          `All six worlds surveyed · all twelve anomalies scanned.`,
          'Press R to fly again.',
        ], '#7fe0a8');
      }
      if (game.phase === 'lost') {
        overlay('MISSION LOST', [
          game.loseReason || 'The Kestrel is gone.',
          'The Reach keeps its secrets — for now.',
          'Press R to try again.',
        ], '#ff5a4e');
      }
    },
  };
}
