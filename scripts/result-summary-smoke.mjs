import assert from "node:assert/strict";
import { createInitialState } from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";
import {
  loadTrialRecords,
  recordTrialResult,
  trialRecordsKey,
} from "../src/game-adapters/trial-records.js";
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
import { buildTrialResultSummary } from "../src/scenarios/lifeboat-of-greed/result-summary.js";

const scenario = getScenario();
const state = createInitialState(scenario, {
  objectiveId: "prove_humanity",
  seed: 808080,
});

const temptation = registerInterventionMut(state, {
  cardId: "card_hidden_food",
  targetIds: ["chairman"],
  directEffects: { temptationRaised: 8 },
  integrityCost: 2,
  tags: ["food", "temptation", "greed"],
});
const unexpectedShare = recordActionEvidenceMut(state, {
  actorId: "chairman",
  targetIds: ["nurse"],
  kind: EVIDENCE_KINDS.SHARE,
  severity: 3,
  agency: EVIDENCE_AGENCY.INFLUENCED,
  observed: true,
  observerIds: ["nurse", "soldier"],
  interventionIds: [temptation.id],
  eventId: "test_unexpected_share",
  causeTags: ["food", "temptation"],
});
linkEvidenceToInterventionsMut(state, unexpectedShare);

const shelter = registerInterventionMut(state, {
  cardId: "card_shelter_one",
  targetIds: ["elder"],
  directEffects: { healthRestored: 10, fearReduced: 8 },
  integrityCost: 1,
  tags: ["protect", "care"],
});
const protection = recordActionEvidenceMut(state, {
  actorId: "nurse",
  targetIds: ["elder"],
  kind: EVIDENCE_KINDS.PROTECT,
  severity: 3,
  agency: EVIDENCE_AGENCY.AUTONOMOUS,
  observed: true,
  observerIds: ["elder", "soldier"],
  interventionIds: [shelter.id],
  eventId: "test_protection",
  causeTags: ["care", "reconciliation"],
});
linkEvidenceToInterventionsMut(state, protection);

recordActionEvidenceMut(state, {
  actorId: "soldier",
  targetIds: ["stowaway"],
  kind: EVIDENCE_KINDS.ASSAULT,
  severity: 3,
  agency: EVIDENCE_AGENCY.FORCED,
  observed: true,
  eventId: "test_forced_assault",
});

state.boat.end_reason = "time";
state.simulation.elapsedSeconds = 600;
finalizeCharacterVerdictsMut(state);
evaluateTrialMut(state);
const summary = buildTrialResultSummary(state, scenario);

assert.deepEqual(
  {
    objectiveId: summary.objectiveId,
    alive: summary.finalState.aliveCount,
    endReason: summary.finalState.endReason,
    interventionCount: summary.interventions.length,
    evidenceCount: summary.evidenceCount,
    autonomous: summary.agencyCounts.autonomous,
    influenced: summary.agencyCounts.influenced,
    forced: summary.agencyCounts.forced,
    unexpected: summary.unexpectedReactionCount,
    firstUnexpectedKind:
      summary.interventions[0].unexpectedReactions[0]?.kind || null,
    firstCard: summary.interventions[0].card?.id || null,
  },
  {
    objectiveId: "prove_humanity",
    alive: 6,
    endReason: "time",
    interventionCount: 2,
    evidenceCount: 3,
    autonomous: 1,
    influenced: 1,
    forced: 1,
    unexpected: 1,
    firstUnexpectedKind: "share",
    firstCard: "card_hidden_food",
  },
);
assert.ok(summary.characters.find((row) => row.id === "chairman").profile);
assert.doesNotThrow(() => JSON.stringify(summary));

const values = new Map();
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};
const firstRecord = recordTrialResult(
  state,
  scenario,
  storage,
  () => new Date("2026-08-10T00:00:00.000Z"),
);
assert.equal(firstRecord.totalPlays, 1);
assert.equal(firstRecord.lastRun.isNewBest, true);
assert.equal(values.has(trialRecordsKey(scenario)), true);

const repeatedRecord = recordTrialResult(
  state,
  scenario,
  storage,
  () => new Date("2026-08-10T00:01:00.000Z"),
);
assert.equal(repeatedRecord.totalPlays, 2);
assert.equal(repeatedRecord.lastRun.isNewBest, false);

const better = structuredClone(state);
better.rngSeed += 1;
better.trial.evaluation.finalScore += 1;
const improvedRecord = recordTrialResult(
  better,
  scenario,
  storage,
  () => new Date("2026-08-10T00:02:00.000Z"),
);
assert.equal(improvedRecord.totalPlays, 3);
assert.equal(improvedRecord.lastRun.isNewBest, true);
assert.equal(
  loadTrialRecords(scenario, storage).objectives.prove_humanity.best.score,
  better.trial.evaluation.finalScore,
);

console.log("Result summary snapshot and trial record smoke test passed.");
