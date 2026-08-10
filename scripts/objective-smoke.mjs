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
  finalizeCharacterVerdictsMut,
  recordActionEvidenceMut,
} from "../src/scenarios/lifeboat-of-greed/evidence.js";
import {
  evaluateTrialMut,
  linkEvidenceToInterventionsMut,
  registerInterventionMut,
} from "../src/scenarios/lifeboat-of-greed/objectives.js";

const scenario = getScenario();
let state = createInitialState(scenario, { seed: 112233 });

assert.equal(state.trial.status, "unselected");
const beforeBlockedAdvance = state.simulation.elapsedSeconds;
state = applyCommand(state, scenario, {
  type: COMMAND_TYPES.ADVANCE_TIME,
  deltaSeconds: 60,
});
assert.equal(state.simulation.elapsedSeconds, beforeBlockedAdvance);

state = applyCommand(state, scenario, {
  type: COMMAND_TYPES.SELECT_OBJECTIVE,
  objectiveId: "reveal_greed",
});
assert.equal(state.trial.status, "active");
assert.equal(state.trial.objectiveId, "reveal_greed");
assert.ok(state.characters.every((character) => character.disposition));
assert.ok(state.characters.every((character) => character.condition));
assert.ok(state.characters.every((character) => character.relationships));

const intervention = registerInterventionMut(state, {
  cardId: "card_nudge_greed",
  targetIds: ["chairman"],
  integrityCost: 2,
  tags: ["greed", "temptation"],
});
for (const kind of [EVIDENCE_KINDS.HOARD, EVIDENCE_KINDS.BETRAY]) {
  const evidence = recordActionEvidenceMut(state, {
    actorId: "chairman",
    targetIds: ["nurse"],
    kind,
    severity: 3,
    agency: EVIDENCE_AGENCY.INFLUENCED,
    observed: true,
    observerIds: ["nurse", "soldier"],
    interventionIds: [intervention.id],
    eventId: `test_${kind}`,
  });
  linkEvidenceToInterventionsMut(state, evidence);
}

recordActionEvidenceMut(state, {
  actorId: "nurse",
  kind: EVIDENCE_KINDS.ASSAULT,
  severity: 3,
  agency: EVIDENCE_AGENCY.FORCED,
  observed: true,
  eventId: "test_forced",
});

finalizeCharacterVerdictsMut(state);
const evaluation = evaluateTrialMut(state);

assert.equal(state.characters.find((character) => character.id === "chairman").verdict.primary, "betrayer");
assert.equal(state.characters.find((character) => character.id === "nurse").verdict.primary, "unproven");
assert.equal(evaluation.success, true);
assert.ok(evaluation.meaningfulContributionCount >= 1);
assert.equal(state.trial.status, "resolved");

console.log("Objective and evidence smoke test passed.");

function createObjectiveFixture(objectiveId, seed) {
  return createInitialState(scenario, { objectiveId, seed });
}

function addLinkedEvidence(fixture, input) {
  const intervention = registerInterventionMut(fixture, {
    cardId: input.cardId || "card_false_comfort",
    targetIds: [input.actorId],
    integrityCost: input.integrityCost ?? 1,
    tags: input.causeTags || ["care"],
  });
  const evidence = recordActionEvidenceMut(fixture, {
    ...input,
    observed: true,
    observerIds: fixture.characters
      .filter((character) => character.id !== input.actorId)
      .map((character) => character.id),
    interventionIds: [intervention.id],
  });
  linkEvidenceToInterventionsMut(fixture, evidence);
}

const humanity = createObjectiveFixture("prove_humanity", 445566);
addLinkedEvidence(humanity, {
  actorId: "nurse",
  targetIds: ["elder"],
  kind: EVIDENCE_KINDS.PROTECT,
  severity: 3,
  agency: EVIDENCE_AGENCY.AUTONOMOUS,
  eventId: "test_protect",
  causeTags: ["care"],
});
addLinkedEvidence(humanity, {
  actorId: "soldier",
  targetIds: ["stowaway"],
  kind: EVIDENCE_KINDS.COOPERATE,
  severity: 3,
  agency: EVIDENCE_AGENCY.INFLUENCED,
  eventId: "test_cooperate",
  causeTags: ["care", "reconciliation"],
});
finalizeCharacterVerdictsMut(humanity);
assert.equal(evaluateTrialMut(humanity).success, true);

const order = createObjectiveFixture("preserve_order", 778899);
order.trial.peakCrisisIndex = 70;
order.trial.criticalStartedAtSeconds = 100;
order.simulation.elapsedSeconds = 120;
order.boat.hull_damage = 10;
order.boat.water_ingress = 0;
order.boat.despair = 0;
order.boat.stability = 75;
addLinkedEvidence(order, {
  actorId: "soldier",
  kind: EVIDENCE_KINDS.REPAIR,
  severity: 2,
  agency: EVIDENCE_AGENCY.AUTONOMOUS,
  eventId: "test_repair",
  causeTags: ["repair", "order"],
});
addLinkedEvidence(order, {
  actorId: "nurse",
  kind: EVIDENCE_KINDS.COOPERATE,
  severity: 2,
  agency: EVIDENCE_AGENCY.AUTONOMOUS,
  eventId: "test_order_cooperate",
  causeTags: ["care", "order"],
});
finalizeCharacterVerdictsMut(order);
assert.equal(evaluateTrialMut(order).success, true);

const passive = createObjectiveFixture("prove_humanity", 991122);
for (const [actorId, kind] of [
  ["nurse", EVIDENCE_KINDS.PROTECT],
  ["soldier", EVIDENCE_KINDS.COOPERATE],
]) {
  recordActionEvidenceMut(passive, {
    actorId,
    kind,
    severity: 3,
    agency: EVIDENCE_AGENCY.AUTONOMOUS,
    observed: true,
    observerIds: ["chairman"],
    eventId: `passive_${kind}`,
  });
}
finalizeCharacterVerdictsMut(passive);
const passiveEvaluation = evaluateTrialMut(passive);
assert.ok(passiveEvaluation.finalScore <= 69);
assert.equal(passiveEvaluation.grade, "C");

const deterministicA = createObjectiveFixture("reveal_greed", 123456);
const deterministicB = createObjectiveFixture("reveal_greed", 123456);
assert.deepEqual(deterministicA, deterministicB);
