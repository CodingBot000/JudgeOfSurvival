import assert from "node:assert/strict";
import {
  characterDepartureClass,
  deriveLifeboatScenePresentation,
} from "../src/ui/scene-presentation.js";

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

console.log("Scene presentation smoke test passed.");
