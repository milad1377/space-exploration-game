// Kestrel Reach — screenshot staging.
// Puts the game into a chosen scene so the four screenshots each show a
// real moment of play: the title, a mid-survey flight, the Signal scan,
// and the mission-complete screen. These only ever run in the browser
// while staging shots; they change nothing about how the game plays.

import { STATION, SIGNAL } from './config.js';
import { dist } from './world.js';

export function stageScene(api, name) {
  const game = api.game;
  const sys = game.sys;
  const ship = game.ship;

  if (name === 'start') {
    // Title screen over the drifting starfield.
    game.phase = 'title';
    game.elapsed = 12;
    return true;
  }

  if (name === 'play') {
    // Mid-survey: two worlds charted, three anomalies scanned, the ship
    // burning toward Verdant with its second anomaly in sight.
    game.phase = 'playing';
    game.elapsed = 64;
    const ember = sys.worlds[0];
    const verdant = sys.worlds[1];
    ember.surveyed = true;
    verdant.surveyed = true;
    game.surveyedCount = 2;
    ember.anomalies[0].scanned = true;
    ember.anomalies[1].scanned = true;
    verdant.anomalies[0].scanned = true;
    game.scannedCount = 3;
    ship.x = verdant.x - 260;
    ship.y = verdant.y + 180;
    ship.vx = 190;
    ship.vy = -60;
    ship.angle = Math.atan2(-60, 190);
    ship.fuel = 71;
    ship.hull = 88;
    ship.credits = 40 + 3 * 25;
    ship.thrusting = true;
    ship.autoTarget = { kind: 'anomaly', world: verdant, anomaly: verdant.anomalies[1] };
    game.autoTarget = ship.autoTarget;
    game.log.push(
      { text: 'Surveyed Ember (Lava world) — 1/6 worlds.', hot: true, t: 20 },
      { text: 'Scanned Magma Falls (+25 cr). 1/12 anomalies.', hot: true, t: 31 },
      { text: 'Scanned Ashen Spire (+25 cr). 2/12 anomalies.', hot: true, t: 44 },
      { text: 'Surveyed Verdant (Ocean world) — 2/6 worlds.', hot: true, t: 58 },
      { text: 'Scanned Tide Gardens (+25 cr). 3/12 anomalies.', hot: true, t: 63 },
    );
    return true;
  }

  if (name === 'discovery') {
    // The Signal revealed and being scanned at the edge of the Reach.
    game.phase = 'playing';
    game.elapsed = 148;
    for (const w of sys.worlds) {
      w.surveyed = true;
      for (const a of w.anomalies) a.scanned = true;
    }
    game.surveyedCount = 6;
    game.scannedCount = 12;
    sys.signal.revealed = true;
    const sx = sys.signal.x;
    const sy = sys.signal.y;
    ship.x = sx - 90;
    ship.y = sy + 40;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = Math.atan2(sy - ship.y, sx - ship.x);
    ship.fuel = 54;
    ship.hull = 96;
    ship.credits = 40 + 12 * 25;
    ship.scanning = true;
    ship.scanTarget = { x: sx, y: sy, signal: true };
    ship.scanProgress = 0.55;
    ship.scanTime = 2.0;
    ship.thrusting = false;
    game.log.push(
      { text: 'Scanned Ore Field (+25 cr). 12/12 anomalies.', hot: true, t: 131 },
      { text: 'Something is out there — THE SIGNAL has revealed itself!', hot: true, t: 132 },
      { text: 'Burning for the edge of the Reach…', hot: false, t: 140 },
    );
    return true;
  }

  if (name === 'end') {
    // Mission complete: every world charted, every anomaly scanned.
    game.phase = 'won';
    game.elapsed = 166;
    for (const w of sys.worlds) {
      w.surveyed = true;
      for (const a of w.anomalies) a.scanned = true;
    }
    game.surveyedCount = 6;
    game.scannedCount = 12;
    sys.signal.revealed = true;
    sys.signal.scanned = true;
    ship.x = sys.signal.x - 160;
    ship.y = sys.signal.y + 90;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -0.6;
    ship.fuel = 47;
    ship.hull = 96;
    ship.credits = 40 + 12 * 25 + 100;
    game.winStats = { time: '02:46', hull: 96, fuel: 47, credits: 440 };
    game.log.push(
      { text: 'THE SIGNAL SCANNED — the Reach is mapped!', hot: true, t: 166 },
    );
    return true;
  }

  return false;
}

// Distance helper kept local so staging never reaches into the sim.
export function sceneDistance(ax, ay, bx, by) {
  return dist(ax, ay, bx, by);
}

export { STATION, SIGNAL };
