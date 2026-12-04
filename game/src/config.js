// All tuning numbers, colours and world definitions in one place.
// KESTREL REACH is a 4200 x 4200 star system. The renderer shows a 1280 x 720
// window onto it and the camera follows the ship; nothing here depends on
// screen size.

export const FIELD = { width: 1280, height: 720 };
export const WORLD = { width: 4200, height: 4200, cx: 2100, cy: 2100 };
export const STEP = 1 / 60;

export const SHIP = {
  radius: 14,
  thrust: 260, // px / s^2
  turn: 3.4, // rad / s
  brake: 300, // retro thrust px / s^2
  damping: 0.10, // gentle drag per second, keeps drift controllable
  maxSpeed: 430,
  fuelBurn: 3.2, // fuel per second of thrust
  scanRange: 170,
  scanSeconds: 1.8,
};

export const START = { fuel: 100, hull: 100, credits: 150 };

export const STAR = { x: WORLD.cx, y: WORLD.cy, radius: 130, heatRadius: 520, flareRadius: 680 };

/** A solar flare every FLARE_PERIOD seconds: warning, then a burning wave. */
export const FLARE = { period: 55, warnSeconds: 5, activeSeconds: 6, damagePerSecond: 7 };
export const HEAT = { damagePerSecond: 4 };

export const ASTEROID = { beltRadius: 1900, beltWidth: 260, count: 26, minRadius: 10, maxRadius: 26 };

/** The home station: docking here refuels and repairs, for credits. */
export const ANCHORAGE = {
  name: 'Lantern Anchorage',
  x: 2900,
  y: 1500,
  radius: 46,
  dockRange: 120,
  refuelRate: 14, // fuel per second while docked
  refuelPrice: 1 / 3, // credits per unit of fuel
  repairRate: 9, // hull per second while docked
  repairPrice: 1, // credits per unit of hull
};

export const TUG = { price: 25, fuelGiven: 45 };

// Worlds of the Reach. `orbit` is the distance from the star, `speed` the angular
// speed in rad/s, `angle` the starting angle. Each world hides two anomalies.
export const WORLDS = [
  {
    id: 'ember',
    name: 'Ember',
    kind: 'lava world',
    orbit: 520,
    speed: 0.021,
    angle: 0.6,
    radius: 34,
    colors: ['#ff7a2f', '#e63e1f', '#ffb347'],
    blurb: 'A young lava world, still cooling from its birth.',
    anomalies: [
      { id: 'ember-falls', name: 'Magma Falls', offset: 0.4, credits: 30, fuel: 0, text: 'Rivers of molten rock pour off a basalt shelf. Heat readings off the scale — and rich in rare earths.' },
      { id: 'ember-spire', name: 'Ashen Spire', offset: 3.6, credits: 25, fuel: 10, text: 'A black glass tower rises from the ash plains. Something venting from its base reads as refined fuel.' },
    ],
  },
  {
    id: 'verdant',
    name: 'Verdant',
    kind: 'ocean world',
    orbit: 880,
    speed: 0.015,
    angle: 2.4,
    radius: 46,
    colors: ['#2fae7d', '#1f7a5c', '#7fe0b2'],
    blurb: 'One unbroken ocean under a green sky.',
    anomalies: [
      { id: 'verdant-gardens', name: 'Tide Gardens', offset: 1.2, credits: 35, fuel: 0, text: 'Vast kelp forests sway in the shallows, glowing faintly. Life, unmistakably, and nothing like ours.' },
      { id: 'verdant-storm', name: 'Storm Eye', offset: 4.4, credits: 30, fuel: 0, text: 'A hurricane that has spun for a century. Its eye is calm, and its winds carry charged particles worth harvesting.' },
    ],
  },
  {
    id: 'cinder',
    name: 'Cinder',
    kind: 'desert world',
    orbit: 1180,
    speed: 0.011,
    angle: 4.2,
    radius: 40,
    colors: ['#d9a05b', '#a8763e', '#f2d492'],
    blurb: 'Dunes of glass sand over something older.',
    anomalies: [
      { id: 'cinder-ruins', name: 'Buried Ruins', offset: 2.0, credits: 40, fuel: 0, text: 'Right angles under the sand. A city, or a machine, buried a long time ago. It hums when scanned.' },
      { id: 'cinder-dunes', name: 'Glass Dunes', offset: 5.2, credits: 30, fuel: 0, text: 'The dunes here fused into glass by an ancient blast. The glass holds starlight like a battery.' },
    ],
  },
  {
    id: 'goliath',
    name: 'Goliath',
    kind: 'gas giant',
    orbit: 1560,
    speed: 0.008,
    angle: 5.5,
    radius: 78,
    colors: ['#c98a4b', '#8a5a2b', '#e8b878'],
    blurb: 'A banded giant, big enough to swallow the rest of the system.',
    anomalies: [
      { id: 'goliath-storm', name: 'Great Storm', offset: 1.0, credits: 45, fuel: 0, text: 'A storm wider than Verdant, spinning for a thousand years. Lightning the size of cities.' },
      { id: 'goliath-rings', name: 'Ring Shepherds', offset: 4.0, credits: 35, fuel: 15, text: 'Small moons herd the ring ice into lanes. The ice is laced with helium-3 — good fuel, once refined.' },
    ],
  },
  {
    id: 'frostfall',
    name: 'Frostfall',
    kind: 'ice moon',
    orbit: 1560,
    speed: 0.008,
    angle: 5.5,
    radius: 22,
    moonOf: 'goliath',
    moonOrbit: 165,
    moonSpeed: 0.05,
    moonAngle: 1.1,
    colors: ['#a8d8ea', '#6fa8c8', '#e8f6ff'],
    blurb: 'Goliath’s frozen moon, cracked like an eggshell.',
    anomalies: [
      { id: 'frostfall-sea', name: 'Frozen Sea', offset: 0.8, credits: 35, fuel: 0, text: 'A sea frozen solid, with something moving under the ice. Slow, patient, and very large.' },
      { id: 'frostfall-caves', name: 'Ice Caves', offset: 3.9, credits: 30, fuel: 0, text: 'Blue caves sing when the wind passes through them. The song repeats every 11 minutes.' },
    ],
  },
  {
    id: 'hollow',
    name: 'The Hollow',
    kind: 'shattered belt',
    orbit: 1900,
    speed: 0.005,
    angle: 1.9,
    radius: 30,
    colors: ['#9a8f7a', '#6b6252', '#c9bda6'],
    blurb: 'A broken world, and the derelict that broke it.',
    anomalies: [
      { id: 'hollow-derelict', name: 'Wayfarer-9 Derelict', offset: 2.6, credits: 50, fuel: 0, text: 'A colony ship, dead a hundred years, its log still broadcasting on loop: “Do not follow the Signal.”' },
      { id: 'hollow-ore', name: 'Ore Field', offset: 5.6, credits: 40, fuel: 20, text: 'The belt’s richest seam: nickel, platinum, and veins of frozen fuel. A prospector’s dream.' },
    ],
  },
];

/** The final discovery, revealed once all twelve anomalies are logged. */
export const SIGNAL = {
  id: 'signal',
  name: 'The Signal',
  x: 3920,
  y: 320,
  credits: 100,
  text: 'A probe, older than the Reach itself, beaming one word home on a loop: “Found.”',
};

export const PALETTE = {
  backdrop: '#05070f',
  sky: '#0a0e1e',
  panel: 'rgba(10, 16, 34, 0.88)',
  panelEdge: '#2a3a5f',
  text: '#eef1f5',
  muted: '#93a0b8',
  dim: '#5c6a86',
  fuel: '#4fc3f7',
  hull: '#7ee081',
  credits: '#f2c94c',
  data: '#c58cff',
  danger: '#ff5d4d',
  warn: '#ffb347',
  scan: '#59f2d0',
  ship: '#e8ecf4',
  accent: '#59f2d0',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best mission result is kept between visits (this browser only). */
export const BEST_KEY = 'kestrel-reach.best';
