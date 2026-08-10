import assert from "node:assert/strict";
import { createInitialState } from "../src/survival-core/engine.js";
import { getScenario } from "../src/game-adapters/scenario-registry.js";
import {
  DIALOGUE_SET_KEYS,
  dialogueLineIdsForLanguage,
  dialogueLineSets,
  resolveDialogueText,
  selectDialogueLine,
} from "../src/scenarios/lifeboat-of-greed/dialogue/index.js";
import {
  SPEECH_BUBBLE_CHARACTER_COOLDOWN_MS,
  SPEECH_BUBBLE_DURATION_MS,
  SPEECH_BUBBLE_AMBIENT_INTERVAL_MS,
  SPEECH_BUBBLE_MAX_ACTIVE,
  advanceSpeechBubbles,
  createSpeechBubbleState,
  deriveSpeechFocus,
} from "../src/ui/speech-bubbles/speech-bubble-scheduler.js";

const scenario = getScenario();
const state = createInitialState(scenario);
const anchors = Object.fromEntries(
  state.characters.map((character, index) => [
    character.id,
    { left: 16 + index * 13, top: index % 2 === 0 ? 34 : 66 },
  ]),
);
const visibleCharacterIds = state.characters.map((character) => character.id);
const allowedSetKeys = new Set(DIALOGUE_SET_KEYS);
const characterIds = new Set(state.characters.map((character) => character.id));
const koLineIds = new Set(dialogueLineIdsForLanguage("ko"));
const enLineIds = new Set(dialogueLineIdsForLanguage("en"));

const quietStart = advanceSpeechBubbles({
  state: createSpeechBubbleState(),
  game: state,
  scenario,
  nowMs: SPEECH_BUBBLE_AMBIENT_INTERVAL_MS - 1,
  anchors,
  visibleCharacterIds,
});
assert.equal(quietStart.items.length, 0, "ambient dialogue should wait for its interval");

const reactionGame = structuredClone(state);
reactionGame.simulation.elapsedSeconds = 30;
reactionGame.logs.push({
  type: "narrative",
  id: "event.rumor_refuted",
  eventId: "rumor_refuted",
  actorId: "nurse",
  targetId: "stowaway",
  elapsedSeconds: 30,
  variantSeed: 9001,
  tags: ["rumor", "care"],
});
const focus = deriveSpeechFocus(reactionGame);
assert.equal(focus.eventId, "rumor_refuted");
assert.equal(focus.speakerId, "nurse");
let reactive = advanceSpeechBubbles({
  state: createSpeechBubbleState(),
  game: reactionGame,
  scenario,
  nowMs: 1000,
  anchors,
  visibleCharacterIds,
});
assert.equal(reactive.items.length, 1);
assert.equal(reactive.items[0].kind, "reaction");
assert.equal(reactive.items[0].eventId, "rumor_refuted");
assert.equal(reactive.items[0].characterId, "nurse");
const firstReactionLine = reactive.items[0].lineId;

reactive = advanceSpeechBubbles({
  state: reactive,
  game: reactionGame,
  scenario,
  nowMs: 1000 + SPEECH_BUBBLE_DURATION_MS + 1,
  anchors,
  visibleCharacterIds,
});
assert.equal(
  reactive.items.filter((item) => item.kind === "reaction").length,
  0,
  "the same event should not create a second reaction",
);

reactionGame.simulation.elapsedSeconds = 35;
reactionGame.logs.push({
  type: "narrative",
  id: "event.emergency_repair",
  eventId: "emergency_repair",
  actorId: "nurse",
  elapsedSeconds: 35,
  variantSeed: 9002,
  tags: ["repair"],
});
reactive = advanceSpeechBubbles({
  state: reactive,
  game: reactionGame,
  scenario,
  nowMs: 1000 + SPEECH_BUBBLE_DURATION_MS + SPEECH_BUBBLE_CHARACTER_COOLDOWN_MS + 2,
  anchors,
  visibleCharacterIds,
});
assert.equal(reactive.items.at(-1).kind, "reaction");
assert.notEqual(reactive.items.at(-1).lineId, firstReactionLine);

for (const line of dialogueLineSets) {
  assert.ok(characterIds.has(line.characterId), `${line.id} has invalid characterId`);
  assert.ok(koLineIds.has(line.id), `${line.id} is missing in ko lines`);
  assert.ok(enLineIds.has(line.id), `${line.id} is missing in en lines`);
  for (const setKey of line.setKeys) {
    assert.ok(allowedSetKeys.has(setKey), `${line.id} has invalid setKey ${setKey}`);
  }
}

for (const lineId of koLineIds) {
  assert.ok(enLineIds.has(lineId), `${lineId} is missing in en lines`);
}

const firstCharacter = state.characters[0];
const selectedKo = selectDialogueLine({
  state,
  character: firstCharacter,
  language: "ko",
  seedSalt: "smoke-ko",
});
const selectedEn = selectDialogueLine({
  state,
  character: firstCharacter,
  language: "en",
  seedSalt: "smoke-en",
});

assert.equal(typeof selectedKo.text, "string");
assert.ok(selectedKo.text.length > 0);
assert.equal(typeof selectedEn.text, "string");
assert.ok(selectedEn.text.length > 0);
assert.equal(resolveDialogueText("missing-language", selectedKo.id), selectedKo.text);

let bubbles = createSpeechBubbleState();
bubbles = advanceSpeechBubbles({
  state: bubbles,
  game: state,
  scenario,
  nowMs: 1000,
  anchors,
  visibleCharacterIds,
  force: true,
  seedSalt: "first",
});
assert.equal(bubbles.items.length, 1);

const firstSpeaker = bubbles.items[0].characterId;
bubbles = advanceSpeechBubbles({
  state: bubbles,
  game: state,
  scenario,
  nowMs: 1000 + SPEECH_BUBBLE_CHARACTER_COOLDOWN_MS - 1,
  anchors,
  visibleCharacterIds,
  force: true,
  seedSalt: "second",
});
assert.equal(bubbles.items.length, 2);
assert.notEqual(
  bubbles.items[1].characterId,
  firstSpeaker,
  "scheduler should switch away from a speaker still on cooldown",
);

bubbles = advanceSpeechBubbles({
  state: bubbles,
  game: state,
  scenario,
  nowMs: 2200,
  anchors,
  visibleCharacterIds,
  force: true,
  seedSalt: "third",
});
assert.ok(bubbles.items.length <= SPEECH_BUBBLE_MAX_ACTIVE);

const filled = {
  ...bubbles,
  items: [
    ...bubbles.items,
    {
      id: "manual-fill",
      characterId: "manual",
      lineId: "manual",
      text: "manual",
      anchor: { left: 50, top: 50 },
      startedAtMs: 2200,
      expiresAtMs: 6200,
    },
  ].slice(0, SPEECH_BUBBLE_MAX_ACTIVE),
};
filled.activeCount = filled.items.length;
const afterLimitAttempt = advanceSpeechBubbles({
  state: filled,
  game: state,
  scenario,
  nowMs: 2300,
  anchors,
  visibleCharacterIds,
  force: true,
  seedSalt: "limit",
});
assert.equal(afterLimitAttempt.items.length, SPEECH_BUBBLE_MAX_ACTIVE);

const expired = advanceSpeechBubbles({
  state: bubbles,
  game: state,
  scenario,
  nowMs: 1000 + SPEECH_BUBBLE_DURATION_MS + 1,
  anchors,
  visibleCharacterIds: [],
  blocked: true,
});
assert.equal(expired.items.some((item) => item.characterId === firstSpeaker), false);

console.log("Speech bubble smoke test passed.");
