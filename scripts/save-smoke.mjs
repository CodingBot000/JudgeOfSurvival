import assert from "node:assert/strict";
import { createInitialState } from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";
import {
  LEGACY_SAVE_VERSION,
  SAVE_VERSION,
  createSavePayload,
  hasCompatibleSave,
  hasLegacySave,
  legacySaveKeyForScenario,
  loadSavedGame,
  saveGameToStorage,
  saveKeyForScenario,
} from "../src/game-adapters/local-save.js";

const scenario = getScenario();
const values = new Map();
const storage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};
const state = createInitialState(scenario, {
  objectiveId: "preserve_order",
  seed: 31337,
});
state.trial.trialDamage = 7;

const payload = createSavePayload(state, scenario);
assert.equal(payload.saveVersion, SAVE_VERSION);
saveGameToStorage(state, scenario, storage);
assert.equal(hasCompatibleSave(scenario, storage), true);
assert.equal(loadSavedGame(scenario, storage).trial.objectiveId, "preserve_order");
assert.equal(loadSavedGame(scenario, storage).trial.trialDamage, 7);

values.set(
  legacySaveKeyForScenario(scenario),
  JSON.stringify({
    saveVersion: LEGACY_SAVE_VERSION,
    scenarioId: scenario.id,
    scenarioVersion: 1,
    state: { legacy: true },
  }),
);
assert.equal(hasLegacySave(scenario, storage), true);
assert.equal(values.has(saveKeyForScenario(scenario)), true);

console.log("Save compatibility smoke test passed.");
