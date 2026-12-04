// Kestrel Reach — deterministic randomness.
// The whole system is laid out from one seed so a mission can be replayed
// exactly, and so the verify script can win it on any seed it names.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A small helper that hands out the usual random shapes from one stream.
export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    // Float in [min, max).
    range(min, max) {
      return min + next() * (max - min);
    },
    // Integer in [min, max] inclusive.
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    // Pick one item from an array.
    pick(items) {
      return items[Math.floor(next() * items.length)];
    },
    // A random angle in radians.
    angle() {
      return next() * Math.PI * 2;
    },
  };
}

// Parse the seed out of a query string such as "?seed=7&autopilot=1".
// Falls back to 1 when nothing is given or the value is not a number.
export function seedFromQuery(search) {
  const params = new URLSearchParams(search || '');
  const raw = params.get('seed');
  const n = raw === null ? NaN : parseInt(raw, 10);
  return Number.isFinite(n) ? n : 1;
}

export function flagFromQuery(search, name) {
  const params = new URLSearchParams(search || '');
  return params.get(name) === '1' || params.get(name) === 'true';
}
