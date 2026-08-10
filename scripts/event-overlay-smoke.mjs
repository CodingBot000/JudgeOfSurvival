import assert from "node:assert/strict";
import { buildEventOverlayEvent, eventPresentationKey, isStrongOverlayEntry } from "../src/event-overlay/event-overlay-model.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";
import { COMMAND_TYPES, applyCommand, createInitialState } from "../src/survival-core/engine.js";

const scenario = getScenario();
let capsized = createInitialState(scenario, {
  seed: 8821,
  objectiveId: "preserve_order",
});
capsized.boat.stability = 0;
capsized = applyCommand(capsized, scenario, { type: COMMAND_TYPES.NEXT_TURN });
assert.equal(capsized.boat.end_reason, "capsize");
const capsizeOverlay = buildEventOverlayEvent(capsized, scenario);
assert.equal(capsizeOverlay.eventId, "capsize");
assert.equal(capsizeOverlay.presentationKey, "capsize");
assert.match(capsizeOverlay.subtitle, /\d+:\d{2}\s*\/\s*10:00/);
assert.ok(capsizeOverlay.slides[0].imageSrc.includes("ch_1.webp"));

const social = createInitialState(scenario, {
  seed: 8822,
  objectiveId: "reveal_greed",
});
social.logs.push({
  type: "narrative",
  id: "event.exile_vote",
  eventId: "exile_vote",
  intent: "exile",
  actorId: "chairman",
  targetId: "stowaway",
  elapsedSeconds: 240,
  variantSeed: 441,
  storyletId: "event.exile_vote",
  templateId: "event.exile_vote.1",
  tags: ["exile"],
  params: {},
});
const socialOverlay = buildEventOverlayEvent(social, scenario);
assert.equal(socialOverlay.presentationKey, "exile_vote");
assert.equal(socialOverlay.slides[0].characters.length, 2);
assert.ok(socialOverlay.slides[0].characters.every((character) => character.imageSrc.endsWith(".webp")));

assert.equal(eventPresentationKey("death", ["capsized"]), "capsize");
assert.equal(eventPresentationKey("death", ["sacrifice"]), "voluntary_sacrifice");
assert.equal(isStrongOverlayEntry({ eventId: "rescue_signal" }), true);
assert.equal(isStrongOverlayEntry({ eventId: "emergency_repair" }), true);

console.log("Event overlay smoke test passed.");
