import assert from "node:assert/strict";
import {
  COMMAND_TYPES,
  applyCommand,
  createInitialState,
} from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";
import { runWeightedEventMut } from "../src/survival-core/event-runner.js";

const scenario = getScenario();

let resources = createInitialState(scenario, {
  objectiveId: "prove_humanity",
  seed: 1234,
});
resources.simulation.nextEventAtSeconds = 99999;
resources = applyCommand(resources, scenario, {
  type: COMMAND_TYPES.ADVANCE_TIME,
  deltaSeconds: 360,
  ignorePause: true,
  useTimeScale: false,
});
assert.ok(resources.boat.water < 5);
assert.ok(resources.boat.food < 3);

let rescued = createInitialState(scenario, {
  objectiveId: "preserve_order",
  seed: 2222,
});
rescued.boat.rescue_chance = 100;
rescued.boat.turn = 12;
rescued.simulation.elapsedSeconds = 330;
rescued.simulation.blockIndex = 11;
rescued.simulation.nextEventAtSeconds = 360;
for (const character of rescued.characters) character.trust = 70;
rescued = applyCommand(rescued, scenario, {
  type: COMMAND_TYPES.ADVANCE_TIME,
  deltaSeconds: 30,
  ignorePause: true,
  useTimeScale: false,
});
assert.equal(rescued.boat.end_reason, "rescue");
assert.equal(rescued.boat.rescue_signal_seen, true);

let capsized = createInitialState(scenario, {
  objectiveId: "reveal_greed",
  seed: 3333,
});
capsized.boat.water_ingress = 10;
capsized = applyCommand(capsized, scenario, {
  type: COMMAND_TYPES.NEXT_TURN,
});
assert.equal(capsized.boat.end_reason, "capsize");
assert.equal(capsized.characters.every((character) => !character.alive), true);

let timed = createInitialState(scenario, {
  objectiveId: "prove_humanity",
  seed: 4444,
});
timed.simulation.elapsedSeconds = 570;
timed.simulation.blockIndex = 19;
timed.simulation.nextEventAtSeconds = 99999;
timed = applyCommand(timed, scenario, {
  type: COMMAND_TYPES.ADVANCE_TIME,
  deltaSeconds: 30,
  ignorePause: true,
  useTimeScale: false,
});
assert.equal(timed.boat.end_reason, "time");

const phaseState = { boat: { turn: 2 }, rngSeed: 8 };
const selected = [];
runWeightedEventMut(
  phaseState,
  [
    {
      id: "future",
      baseWeight: 999,
      phases: ["collapse"],
      canRun: () => true,
      weight: () => 0,
      apply: () => ({ actor: null, target: null }),
    },
    {
      id: "current",
      baseWeight: 1,
      phases: ["discomfort"],
      canRun: () => true,
      weight: () => 0,
      apply: () => ({ actor: null, target: null }),
    },
  ],
  {
    phaseForTurn: () => "discomfort",
    isOnCooldown: () => false,
    recentEventCount: () => 0,
    registerEvent: (_state, id) => selected.push(id),
    runFallback: () => false,
  },
);
assert.deepEqual(selected, ["current"]);

console.log("Survival paths and phase smoke test passed.");
