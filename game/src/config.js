// Kestrel Reach — configuration and content data.
// Every number that tunes the game lives here so the rest of the code
// reads like the rules of the Reach, not a pile of magic constants.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// The star system is a square patch of space; the star sits at its centre.
export const WORLD_W = 4200;
export const WORLD_H = 4200;
export const STAR_X = WORLD_W / 2;
export const STAR_Y = WORLD_H / 2;
export const STAR_RADIUS = 150;

// Ship handling.
export const SHIP_RADIUS = 14;
export const SHIP_THRUST = 260; // acceleration, units / s^2
export const SHIP_MAX_SPEED = 360; // units / s
export const SHIP_DRAG = 0.22; // velocity damping per second
export const SHIP_TURN = 5.2; // radians / s when steering with keys

// Resources.
export const FUEL_MAX = 100;
export const FUEL_THRUST_DRAIN = 1.5; // per second at full thrust
export const FUEL_IDLE_DRAIN = 0.04; // per second, life support
export const HULL_MAX = 100;
export const CREDITS_START = 40;
export const SCAN_CREDIT = 25; // paid per anomaly scanned
export const SIGNAL_CREDIT = 100; // paid for scanning the Signal
export const REFUEL_RATE = 0.5; // credits per unit of fuel bought
export const REPAIR_RATE = 0.8; // credits per unit of hull repaired
export const RESCUE_COST = 20; // credits for the rescue tug

// Scanning.
export const SCAN_RANGE = 110; // how close the ship must be to scan
export const SCAN_TIME = 1.2; // seconds of channel to finish a scan
export const SIGNAL_SCAN_TIME = 2.0;
export const SURVEY_RANGE = 170; // distance past a world's edge that surveys it

// Hazards.
export const FLARE_PERIOD = 55; // seconds between solar flares
export const FLARE_WARN = 5; // seconds of warning before a flare
export const FLARE_DURATION = 6; // seconds a flare burns
export const FLARE_DANGER = 720; // distance from the star a flare hurts
export const FLARE_DPS = 2.5; // hull per second inside the flare danger zone
export const STAR_HEAT_RADIUS = 300; // closer than this the star itself burns
export const STAR_HEAT_DPS = 3.0;
export const ASTEROID_DAMAGE = 6; // hull lost on a rock impact
export const WORLD_BUMP_DAMAGE = 3; // hull lost on clipping a world

// The home station. Fixed position, above the star, clear of the orbits.
export const STATION = {
  name: 'Wayfarer Anchorage',
  x: STAR_X,
  y: 620,
  radius: 64,
  dockRange: 130,
};

// The six worlds of the Reach. Each carries two anomalies to scan.
// orbitR: distance from the star. period: seconds for one full orbit.
// angle0: where the world starts (radians). size: drawn radius.
export const WORLDS = [
  {
    id: 'ember',
    name: 'Ember',
    kind: 'Lava world',
    color: '#ff6b35',
    glow: '#ff9a3d',
    orbitR: 520,
    period: 95,
    angle0: 0.6,
    size: 46,
    anomalies: [
      { id: 'magma-falls', name: 'Magma Falls', dx: 120, dy: -70 },
      { id: 'ashen-spire', name: 'Ashen Spire', dx: -130, dy: 60 },
    ],
  },
  {
    id: 'verdant',
    name: 'Verdant',
    kind: 'Ocean world',
    color: '#2fae6e',
    glow: '#7fe0a8',
    orbitR: 780,
    period: 135,
    angle0: 2.4,
    size: 52,
    anomalies: [
      { id: 'tide-gardens', name: 'Tide Gardens', dx: 140, dy: 40 },
      { id: 'storm-eye', name: 'Storm Eye', dx: -110, dy: -110 },
    ],
  },
  {
    id: 'cinder',
    name: 'Cinder',
    kind: 'Desert world',
    color: '#d9a05b',
    glow: '#f2c98a',
    orbitR: 1040,
    period: 175,
    angle0: 4.1,
    size: 44,
    anomalies: [
      { id: 'buried-ruins', name: 'Buried Ruins', dx: 130, dy: 80 },
      { id: 'glass-dunes', name: 'Glass Dunes', dx: -140, dy: -50 },
    ],
  },
  {
    id: 'goliath',
    name: 'Goliath',
    kind: 'Gas giant',
    color: '#c98f4e',
    glow: '#e8b478',
    orbitR: 1330,
    period: 225,
    angle0: 1.2,
    size: 84,
    anomalies: [
      { id: 'great-storm', name: 'Great Storm', dx: 170, dy: -30 },
      { id: 'ring-shepherds', name: 'Ring Shepherds', dx: -180, dy: 90 },
    ],
  },
  {
    id: 'frostfall',
    name: 'Frostfall',
    kind: 'Ice moon',
    color: '#a8d8ea',
    glow: '#d8f0fa',
    orbitR: 1600,
    period: 275,
    angle0: 5.3,
    size: 38,
    anomalies: [
      { id: 'frozen-sea', name: 'Frozen Sea', dx: 120, dy: 90 },
      { id: 'ice-caves', name: 'Ice Caves', dx: -120, dy: -80 },
    ],
  },
  {
    id: 'hollow',
    name: 'The Hollow',
    kind: 'Shattered belt',
    color: '#9a8f7a',
    glow: '#c9bda6',
    orbitR: 1860,
    period: 325,
    angle0: 3.0,
    size: 30,
    anomalies: [
      { id: 'wayfarer-9', name: 'Wayfarer-9 Derelict', dx: 150, dy: -40 },
      { id: 'ore-field', name: 'Ore Field', dx: -140, dy: 110 },
    ],
  },
];

// The asteroid belt rings the Hollow's orbit.
export const BELT = {
  innerR: 1750,
  outerR: 1980,
  count: 70,
  minSize: 8,
  maxSize: 22,
};

// The Signal waits at the edge of the Reach until all twelve anomalies
// are scanned. angle: direction from the star. orbitR: how far out.
export const SIGNAL = {
  angle: 3.6,
  orbitR: 2050,
  scanRange: 120,
};

// Background starfield.
export const STARFIELD_COUNT = 320;

// Mission log keeps this many lines on screen.
export const LOG_LINES = 7;
