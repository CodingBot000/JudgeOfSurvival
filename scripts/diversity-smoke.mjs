import assert from "node:assert/strict";
import {
  COMMAND_TYPES,
  applyCommand,
  createInitialState,
} from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";

const scenario = getScenario();
const explicitSeed = 424242;
const first = createInitialState(scenario, {
  objectiveId: "prove_humanity",
  seed: explicitSeed,
});
const replay = createInitialState(scenario, {
  objectiveId: "prove_humanity",
  seed: explicitSeed,
});
const different = createInitialState(scenario, {
  objectiveId: "prove_humanity",
  seed: explicitSeed + 1,
});

assert.deepEqual(initialSignature(first), initialSignature(replay));
assert.notDeepEqual(initialSignature(first), initialSignature(different));
assert.equal(first.rngSeed, explicitSeed);
assert.equal(replay.rngSeed, explicitSeed);

const openingSignatures = new Set(
  Array.from({ length: 20 }, (_, index) =>
    JSON.stringify(initialSignature(createInitialState(scenario, { seed: index + 1 }))),
  ),
);
assert.ok(openingSignatures.size >= 16);

const runCount = 5000;
const distribution = Object.fromEntries(
  first.characters.map((character) => [
    character.id,
    { alive: 0, fates: {}, verdicts: {}, profiles: {} },
  ]),
);

for (let seed = 1; seed <= runCount; seed += 1) {
  const initial = createInitialState(scenario, {
    objectiveId: "prove_humanity",
    seed,
  });
  const final = applyCommand(initial, scenario, {
    type: COMMAND_TYPES.ADVANCE_TIME,
    deltaSeconds: 9999,
    ignorePause: true,
    useTimeScale: false,
  });
  for (const character of final.characters) {
    const row = distribution[character.id];
    if (character.alive) row.alive += 1;
    increment(row.fates, character.fate);
    increment(row.verdicts, character.verdict.primary);
    increment(row.profiles, character.hiddenTraits?.profileId || "legacy");
  }
}

const alivePercents = [];
const sacrificedCharacters = [];
for (const row of Object.values(distribution)) {
  row.alivePercent = Number(((row.alive / runCount) * 100).toFixed(2));
  alivePercents.push(row.alivePercent);
  const largestFateShare =
    Math.max(...Object.values(row.fates)) / runCount * 100;
  assert.ok(row.alivePercent >= 35 && row.alivePercent <= 80);
  assert.ok(largestFateShare <= 75);
  if (Number(row.fates.sacrificed || 0) >= runCount * 0.02) {
    sacrificedCharacters.push(row);
  }
}
assert.ok(Math.max(...alivePercents) - Math.min(...alivePercents) <= 40);
assert.ok(sacrificedCharacters.length >= 4);

console.log(JSON.stringify({
  openingSignatureCount: openingSignatures.size,
  runCount,
  distribution,
}, null, 2));
console.log("Seed diversity and character outcome smoke test passed.");

function initialSignature(state) {
  return {
    hand: [...state.cards.hand],
    characters: state.characters.map((character) => ({
      id: character.id,
      health: character.health,
      fear: character.fear,
      greed: character.greed,
      trust: character.trust,
      morality: character.morality,
      influence: character.influence,
      disposition: character.disposition,
      hiddenTraits: character.hiddenTraits,
    })),
  };
}

function increment(record, key) {
  record[key] = Number(record[key] || 0) + 1;
}
