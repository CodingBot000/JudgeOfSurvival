import assert from "node:assert/strict";
import {
  COMMAND_TYPES,
  applyCommand,
  createInitialState,
} from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";
import {
  EVIDENCE_AGENCY,
  EVIDENCE_KINDS,
  recordActionEvidenceMut,
} from "../src/scenarios/lifeboat-of-greed/evidence.js";

const scenario = getScenario();

function fixture(cardId, seed = 7001) {
  const state = createInitialState(scenario, {
    objectiveId: "prove_humanity",
    seed,
  });
  state.cards.hand = [cardId];
  state.cards.drawPile = [];
  state.cards.discardPile = [];
  return state;
}

let targetTest = fixture("card_whisper_fear");
const minorBeforeMissingTarget = targetTest.boat.minor_power;
targetTest = applyCommand(targetTest, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_whisper_fear",
});
assert.equal(targetTest.boat.minor_power, minorBeforeMissingTarget);
assert.equal(targetTest.cards.hand.includes("card_whisper_fear"), true);
assert.equal(targetTest.logs.at(-1).key, "log.card_target_required");

targetTest.characters.find((character) => character.id === "chairman").alive = false;
targetTest = applyCommand(targetTest, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_whisper_fear",
  targetId: "chairman",
});
assert.equal(targetTest.cards.hand.includes("card_whisper_fear"), true);

targetTest.characters.find((character) => character.id === "chairman").alive = true;
const nurseFearBefore = targetTest.characters.find(
  (character) => character.id === "nurse",
).fear;
const chairmanFearBefore = targetTest.characters.find(
  (character) => character.id === "chairman",
).fear;
targetTest = applyCommand(targetTest, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_whisper_fear",
  targetId: "nurse",
});
assert.equal(
  targetTest.characters.find((character) => character.id === "nurse").fear,
  nurseFearBefore + 5,
);
assert.equal(
  targetTest.characters.find((character) => character.id === "chairman").fear,
  chairmanFearBefore,
);

let shelter = fixture("card_shelter_one", 8123);
shelter.characters.find((character) => character.id === "elder").health = 45;
shelter = applyCommand(shelter, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_shelter_one",
  targetId: "elder",
});
const shelteredElder = shelter.characters.find(
  (character) => character.id === "elder",
);
assert.equal(shelteredElder.health, 55);
assert.ok(shelteredElder.protected_until_turn > shelter.boat.turn);
assert.equal(shelter.trial.pendingChoices.at(-1).kind, "protection_response");

let observed = fixture("card_observe_truth", 9234);
const hiddenEvidence = recordActionEvidenceMut(observed, {
  actorId: "chairman",
  kind: EVIDENCE_KINDS.HOARD,
  severity: 2,
  agency: EVIDENCE_AGENCY.AUTONOMOUS,
  observed: false,
  eventId: "test_hidden_action",
});
observed = applyCommand(observed, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_observe_truth",
  targetId: "chairman",
});
assert.equal(
  observed.actionEvidence.find((evidence) => evidence.id === hiddenEvidence.id).observed,
  true,
);

let repair = fixture("card_mend_hull", 10456);
repair.boat.hull_damage = 40;
repair.boat.water_ingress = 5;
repair.boat.stability = 45;
repair = applyCommand(repair, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_mend_hull",
});
assert.equal(repair.boat.hull_damage, 24);
assert.equal(repair.boat.water_ingress, 2);
assert.equal(repair.boat.stability, 55);
assert.equal(repair.boat.major_power, 3);

const responseKinds = new Set();
for (let seed = 1; seed <= 240; seed += 1) {
  let sample = fixture("card_shelter_one", seed * 104729);
  sample = applyCommand(sample, scenario, {
    type: COMMAND_TYPES.PLAY_CARD,
    cardId: "card_shelter_one",
    targetId: seed % 2 === 0 ? "nurse" : "chairman",
  });
  sample = applyCommand(sample, scenario, { type: COMMAND_TYPES.NEXT_TURN });
  for (const key of [
    "event.protection_shared",
    "event.protection_refused",
    "event.protection_accepted",
  ]) {
    if (sample.logs.some((entry) => entry.key === key)) responseKinds.add(key);
  }
}
assert.equal(responseKinds.size, 3);

console.log("Target selection and protective card smoke test passed.");
