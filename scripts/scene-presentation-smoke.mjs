import assert from "node:assert/strict";
import {
  characterDepartureClass,
  deriveLifeboatScenePresentation,
} from "../src/ui/scene-presentation.js";
import {
  BOAT_MOTION_DURATION_SECONDS,
  createBoatMotionProfile,
} from "../src/ui/scene-motion.js";

const crisis = deriveLifeboatScenePresentation({
  boat: {
    storm_level: 2,
    hull_damage: 70,
    water_ingress: 6,
  },
  logs: [{ eventId: "emergency_repair" }],
});
assert(crisis.classNames.includes("scene-storm"));
assert(crisis.classNames.includes("scene-hull-critical"));
assert(crisis.classNames.includes("scene-flooded"));
assert(crisis.classNames.includes("scene-repair"));
assert.equal(crisis.labelKey, "scene.state.repair");
assert.equal(crisis.floodLevel, 0.6);

const capsized = deriveLifeboatScenePresentation({
  boat: { end_reason: "capsize", water_ingress: 10 },
  logs: [{ eventId: "capsize" }],
});
assert(capsized.classNames.includes("scene-capsized"));
assert.equal(capsized.labelKey, "scene.state.capsized");
assert.equal(characterDepartureClass({ alive: false, death_reason: "exiled" }), "departure-exiled");
assert.equal(characterDepartureClass({ alive: true }), "");

const sacrificeAfterDeathLog = deriveLifeboatScenePresentation({
  boat: { hull_damage: 70 },
  logs: [{ eventId: "death", tags: ["death", "sacrifice"] }],
});
assert(sacrificeAfterDeathLog.classNames.includes("scene-sacrifice"));
assert.equal(sacrificeAfterDeathLog.labelKey, "scene.state.sacrifice");

const motionProfile = createBoatMotionProfile(927413);
assert.deepEqual(motionProfile, createBoatMotionProfile(927413));
assert.notDeepEqual(motionProfile, createBoatMotionProfile(927414));
assert.equal(motionProfile.multipliers.length, 3);
assert.equal(Math.min(...motionProfile.multipliers), 1);
assert.equal(Math.max(...motionProfile.multipliers), 2);
assert.equal(
  motionProfile.style["--boat-motion-duration"],
  `${BOAT_MOTION_DURATION_SECONDS}s`,
);
motionProfile.multipliers.forEach((multiplier, index) => {
  const phase = index + 1;
  assert(multiplier >= 1 && multiplier <= 2);
  assert(Math.abs(parseFloat(motionProfile.style[`--boat-rock-left-${phase}`])) <= 0.6);
  assert(Math.abs(parseFloat(motionProfile.style[`--boat-rock-right-${phase}`])) <= 0.6);
  assert(Math.abs(parseFloat(motionProfile.style[`--boat-bob-rise-${phase}`])) <= 3);
});

console.log("Scene presentation smoke test passed.");
