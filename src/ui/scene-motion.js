const BOAT_BASE_ROCK_DEGREES = 0.3;
const BOAT_BASE_BOB_PIXELS = 1.5;
const BOAT_MOTION_CYCLES = 3;
const BOAT_MOTION_MAX_MULTIPLIER = 2;

export const BOAT_MOTION_DURATION_SECONDS = 17.4;

export function createBoatMotionProfile(seed = 1) {
  const multipliers = spreadAcrossMotionRange(
    seededUnitValues(seed, BOAT_MOTION_CYCLES),
  );
  const style = {
    "--boat-motion-duration": `${BOAT_MOTION_DURATION_SECONDS}s`,
  };

  multipliers.forEach((multiplier, index) => {
    const phase = index + 1;
    style[`--boat-rock-left-${phase}`] = cssValue(
      -BOAT_BASE_ROCK_DEGREES * multiplier,
      "deg",
    );
    style[`--boat-rock-right-${phase}`] = cssValue(
      BOAT_BASE_ROCK_DEGREES * multiplier,
      "deg",
    );
    style[`--boat-bob-rise-${phase}`] = cssValue(
      -BOAT_BASE_BOB_PIXELS * multiplier,
      "px",
    );
  });

  return Object.freeze({
    multipliers: Object.freeze(multipliers),
    style: Object.freeze(style),
  });
}

function seededUnitValues(seed, count) {
  let cursor = (Number(seed) >>> 0) || 1;
  return Array.from({ length: count }, () => {
    cursor = (Math.imul(cursor, 1664525) + 1013904223) >>> 0;
    return cursor / 4294967296;
  });
}

function spreadAcrossMotionRange(values) {
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const range = maximum - minimum;

  if (range < Number.EPSILON) {
    return [1, 1.5, BOAT_MOTION_MAX_MULTIPLIER];
  }

  return values.map(
    (value) =>
      1 + ((value - minimum) / range) * (BOAT_MOTION_MAX_MULTIPLIER - 1),
  );
}

function cssValue(value, unit) {
  return `${Number(value.toFixed(3))}${unit}`;
}
