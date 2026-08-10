import assert from "node:assert/strict";
import {
  COMMAND_TYPES,
  applyCommand,
  createInitialState,
} from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";

const scenario = getScenario();
let state = createInitialState(scenario, { objectiveId: "reveal_greed" });

assert.equal(state.cards.hand.length, 3);
assert.equal(state.cards.maxHandSize, 4);

const firstCardId = state.cards.hand[0];
const firstCard = scenario.cards.byId[firstCardId];
const resourceKey = firstCard.tier === "major" ? "major_power" : "minor_power";
const resourceBefore = state.boat[resourceKey];
state = applyCommand(state, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: firstCardId,
  targetId: firstCard.targetPolicy === "player_single" ? "chairman" : null,
});

assert.equal(state.cards.cardsPlayed, 1);
assert.equal(state.cards.lastPlayedCardId, firstCardId);
assert.equal(state.cards.hand.includes(firstCardId), false);
assert.ok(state.cards.discardPile.includes(firstCardId));
assert.ok(state.logs.length > 1);
assert.equal(state.boat[resourceKey], resourceBefore - firstCard.powerCost);
assert.ok(state.cards.cooldowns[firstCardId] > state.simulation.elapsedSeconds);

state = applyCommand(state, scenario, {
  type: COMMAND_TYPES.ADVANCE_TIME,
  deltaSeconds: 90,
  ignorePause: true,
  useTimeScale: false,
});
assert.ok(state.cards.hand.length <= state.cards.maxHandSize);

state = applyCommand(state, scenario, {
  type: COMMAND_TYPES.SET_PAUSED,
  isPaused: true,
});
const pausedCardId = state.cards.hand[0];
const handBeforePausedPlay = [...state.cards.hand];
state = applyCommand(state, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: pausedCardId,
  targetId:
    scenario.cards.byId[pausedCardId]?.targetPolicy === "player_single"
      ? "chairman"
      : null,
});
assert.deepEqual(state.cards.hand, handBeforePausedPlay);
assert.equal(state.logs.at(-1).key, "log.card_paused");

let economy = createInitialState(scenario, {
  objectiveId: "reveal_greed",
  seed: 927413,
});
economy.cards.hand = ["card_storm"];
economy.cards.drawPile = [];
economy.cards.discardPile = [];
economy = applyCommand(economy, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_storm",
});
assert.equal(economy.boat.major_power, 2);
assert.ok(economy.cards.exhaustPile.includes("card_storm"));
assert.equal(economy.cards.discardPile.includes("card_storm"), false);

economy.cards.hand.push("card_storm");
const majorBeforeCooldownAttempt = economy.boat.major_power;
economy = applyCommand(economy, scenario, {
  type: COMMAND_TYPES.PLAY_CARD,
  cardId: "card_storm",
});
assert.equal(economy.boat.major_power, majorBeforeCooldownAttempt);
assert.ok(economy.cards.hand.includes("card_storm"));
assert.equal(economy.logs.at(-1).key, "log.card_cooldown");

let discardState = createInitialState(scenario, {
  objectiveId: "prove_humanity",
  seed: 7788,
});
const discardedId = discardState.cards.hand[1];
const minorBeforeDiscard = discardState.boat.minor_power;
const majorBeforeDiscard = discardState.boat.major_power;
discardState = applyCommand(discardState, scenario, {
  type: COMMAND_TYPES.DISCARD_CARD,
  cardId: discardedId,
});
assert.equal(discardState.cards.hand.includes(discardedId), false);
assert.ok(discardState.cards.discardPile.includes(discardedId));
assert.equal(discardState.cards.discardedCards, 1);
assert.equal(discardState.boat.minor_power, minorBeforeDiscard);
assert.equal(discardState.boat.major_power, majorBeforeDiscard);

let overflow = createInitialState(scenario, {
  objectiveId: "preserve_order",
  seed: 9911,
});
overflow.cards.hand = [
  "card_whisper_fear",
  "card_nudge_greed",
  "card_seed_doubt",
  "card_false_comfort",
];
overflow.cards.drawPile = ["card_reduce_water"];
overflow.cards.discardPile = [];
overflow.cards.nextDrawAtSeconds = 1;
overflow.simulation.nextCardDrawAtSeconds = 1;
overflow = applyCommand(overflow, scenario, {
  type: COMMAND_TYPES.ADVANCE_TIME,
  deltaSeconds: 2,
  ignorePause: true,
  useTimeScale: false,
});
assert.equal(overflow.cards.hand.length, overflow.cards.maxHandSize);
assert.equal(overflow.cards.hand.includes("card_whisper_fear"), false);
assert.equal(overflow.cards.hand.includes("card_reduce_water"), true);
assert.equal(overflow.cards.overflowDiscardCount, 1);

let commonFirst = 0;
let rareFirst = 0;
for (let seed = 1; seed <= 400; seed += 1) {
  const sample = createInitialState(scenario, {
    objectiveId: "reveal_greed",
    seed,
  });
  const rarity = scenario.cards.byId[sample.cards.hand[0]].rarity;
  if (rarity === "common") commonFirst += 1;
  if (rarity === "rare") rareFirst += 1;
}
assert.ok(commonFirst > rareFirst * 2);

console.log("Card smoke test passed.");
