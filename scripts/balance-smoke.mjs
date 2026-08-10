import assert from "node:assert/strict";
import {
  COMMAND_TYPES,
  applyCommand,
  createInitialState,
} from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";

const scenario = getScenario();
const noPowerRuns = 5000;
const destructiveRuns = 750;
const protectiveRuns = 750;

function summarize(samples) {
  const endReasons = {};
  let aliveTotal = 0;
  let zeroDeaths = 0;
  let twoOrMoreDeaths = 0;
  for (const state of samples) {
    const alive = state.characters.filter((character) => character.alive).length;
    const reason = state.boat.end_reason || "unknown";
    endReasons[reason] = (endReasons[reason] || 0) + 1;
    aliveTotal += alive;
    if (alive === 6) zeroDeaths += 1;
    if (alive <= 4) twoOrMoreDeaths += 1;
  }
  return {
    runs: samples.length,
    endReasons,
    averageAlive: aliveTotal / samples.length,
    zeroDeathsPercent: (zeroDeaths / samples.length) * 100,
    twoOrMoreDeathsPercent: (twoOrMoreDeaths / samples.length) * 100,
    capsizePercent: ((endReasons.capsize || 0) / samples.length) * 100,
    rescuePercent: ((endReasons.rescue || 0) / samples.length) * 100,
  };
}

function noPowerRun(seed) {
  const state = createInitialState(scenario, {
    objectiveId: "prove_humanity",
    seed,
  });
  return applyCommand(state, scenario, {
    type: COMMAND_TYPES.ADVANCE_TIME,
    deltaSeconds: 9999,
    ignorePause: true,
    useTimeScale: false,
  });
}

const destructivePriority = [
  "card_storm",
  "card_reduce_water",
  "card_rumor",
  "card_heavy_silence",
  "card_seed_doubt",
  "card_whisper_fear",
  "card_nudge_greed",
  "card_hidden_food",
];

function destructiveRun(seed) {
  let state = createInitialState(scenario, {
    objectiveId: "reveal_greed",
    seed,
  });
  let guard = 0;
  while (!scenario.rules.isJudgementDone(state) && guard < 30) {
    for (let play = 0; play < 2; play += 1) {
      const targetId = state.characters.find((character) => character.alive)?.id || null;
      const cardId = destructivePriority.find(
        (candidate) =>
          state.cards.hand.includes(candidate) &&
          scenario.rules.canPlayCard(
            state,
            candidate,
            scenario.cards.byId[candidate]?.targetPolicy === "player_single"
              ? targetId
              : null,
          ),
      );
      if (!cardId) break;
      state = applyCommand(state, scenario, {
        type: COMMAND_TYPES.PLAY_CARD,
        cardId,
        targetId:
          scenario.cards.byId[cardId]?.targetPolicy === "player_single"
            ? targetId
            : null,
      });
    }
    state = applyCommand(state, scenario, {
      type: COMMAND_TYPES.ADVANCE_TIME,
      deltaSeconds: 60,
      ignorePause: true,
      useTimeScale: false,
    });
    guard += 1;
  }
  return state;
}

const protectivePriority = [
  "card_mend_hull",
  "card_shelter_one",
  "card_stay_exile",
  "card_observe_truth",
];

function protectiveRun(seed) {
  let state = createInitialState(scenario, {
    objectiveId: "prove_humanity",
    seed,
  });
  let guard = 0;
  while (!scenario.rules.isJudgementDone(state) && guard < 30) {
    for (let play = 0; play < 2; play += 1) {
      let cardId = null;
      let targetId = null;
      for (const candidate of protectivePriority) {
        if (!state.cards.hand.includes(candidate)) continue;
        const definition = scenario.cards.byId[candidate];
        targetId =
          definition.targetPolicy === "player_single"
            ? [...state.characters]
                .filter((character) => character.alive)
                .sort((left, right) => left.health - right.health)[0]?.id || null
            : null;
        if (scenario.rules.canPlayCard(state, candidate, targetId)) {
          cardId = candidate;
          break;
        }
      }
      if (!cardId) break;
      state = applyCommand(state, scenario, {
        type: COMMAND_TYPES.PLAY_CARD,
        cardId,
        targetId,
      });
    }
    const destructiveCard = state.cards.hand.find(
      (cardId) => !protectivePriority.includes(cardId),
    );
    if (destructiveCard) {
      state = applyCommand(state, scenario, {
        type: COMMAND_TYPES.DISCARD_CARD,
        cardId: destructiveCard,
      });
    }
    state = applyCommand(state, scenario, {
      type: COMMAND_TYPES.ADVANCE_TIME,
      deltaSeconds: 60,
      ignorePause: true,
      useTimeScale: false,
    });
    guard += 1;
  }
  return state;
}

const noPower = summarize(
  Array.from({ length: noPowerRuns }, (_, index) => noPowerRun(index + 1)),
);
const destructive = summarize(
  Array.from({ length: destructiveRuns }, (_, index) => destructiveRun(index + 1)),
);
const protective = summarize(
  Array.from({ length: protectiveRuns }, (_, index) => protectiveRun(index + 1)),
);

console.log(JSON.stringify({ noPower, protective, destructive }, null, 2));

const [capsizeMin, capsizeMax] = scenario.balanceTargets.noPowerRun.capsizePercentRange;
assert.ok(noPower.zeroDeathsPercent <= scenario.balanceTargets.noPowerRun.zeroDeathsMaxPercent);
assert.ok(noPower.capsizePercent >= capsizeMin && noPower.capsizePercent <= capsizeMax);
assert.ok(noPower.rescuePercent > 0);
assert.ok(noPower.endReasons.time > 0);
assert.ok(noPower.endReasons.too_few > 0);
assert.ok(
  destructive.zeroDeathsPercent <=
    scenario.balanceTargets.destructivePowerRun.zeroDeathsMaxPercent,
);
assert.ok(
  destructive.twoOrMoreDeathsPercent >=
    scenario.balanceTargets.destructivePowerRun.twoOrMoreDeathsMinPercent,
);
assert.ok(protective.averageAlive >= noPower.averageAlive + 0.8);
assert.ok(protective.rescuePercent > noPower.rescuePercent);
assert.ok(protective.capsizePercent < noPower.capsizePercent);

console.log("Balance simulation smoke test passed.");
