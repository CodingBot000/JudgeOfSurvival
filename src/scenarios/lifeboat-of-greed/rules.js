import {
  CLAMPED_STATS,
  DEFAULT_BOAT_STATE,
  DEFAULT_CHARACTERS,
  LOG_LIMIT,
  TRACKED_BOAT_DELTAS,
  TRACKED_STAT_DELTAS,
} from "./state.js";
import { runWeightedEventMut } from "../../survival-core/event-runner.js";
import { createNarrativeLogEntry } from "../../survival-core/narrative/semantic-log.js";
import {
  ensureNarrativeMemoryMut,
  pickPhraseWithMemory,
  rememberNarrativeVariantMut,
} from "../../survival-core/narrative/repetition-memory.js";
import { selectNarrativeVariant } from "../../survival-core/narrative/storylet-runner.js";
import { addAllianceMut, addEnemyMut } from "../../survival-core/relationships.js";
import { randomFloatMut, randomFromMut } from "../../survival-core/rng.js";
import {
  aliveActors,
  aliveCount as selectAliveCount,
  averageStat as averageActorStat,
  findAliveActor,
  highestFrom,
  lowestFrom,
} from "../../survival-core/selectors.js";
import {
  findCardDefinition,
  findCardDefinitionByPowerId,
} from "./cards/definitions.js";
import {
  cardCooldownRemaining,
  discardCardFromHandMut,
  drawCardsMut,
  ensureCardStateMut,
  initializeCardsMut,
  movePlayedCardMut,
  rotateOldestCardMut,
  takeCardFromHandMut,
} from "./cards/deck.js";
import { applyPowerEffectMut as applyCardPowerEffectMut } from "./cards/effects.js";
import { narrative } from "./narrative/index.js";
import {
  EVIDENCE_AGENCY,
  EVIDENCE_KINDS,
  finalizeCharacterVerdictsMut,
  initializeCharacterModelMut,
  markLatestEvidenceObservedMut,
  recordActionEvidenceMut,
  syncCharacterConditionsMut,
  updateDeprivationMut,
} from "./evidence.js";
import {
  addTrialDamageMut,
  activeInfluenceIds,
  createTrialState,
  ensureTrialStateMut,
  evaluateTrialMut,
  isTrialActive,
  linkEvidenceToInterventionsMut,
  objectiveProgress,
  registerInterventionMut,
  selectTrialObjectiveMut,
} from "./objectives.js";
import { phaseForTurn } from "./phase.js";
import {
  advanceSimulationClockMut,
  blockIndexesBetween,
  createInitialSimulationState,
  ensureSimulationStateMut,
  setSimulationPausedMut,
  setSimulationTimeScaleMut,
} from "./tick.js";
import { applySeededCharacterVariationMut } from "./variation.js";

const INITIAL_SEED = 927413;
const MAX_EVENT_HISTORY = 24;
const MAX_WATER_INGRESS = 10;

const clone = (value) => JSON.parse(JSON.stringify(value));

export function createInitialState(metadata = {}) {
  const initialMetadata =
    typeof metadata === "string" ? { language: metadata } : { ...metadata };
  const { seed, objectiveId, ...stateMetadata } = initialMetadata;
  const state = {
    ...stateMetadata,
    language: initialMetadata.language || "ko",
    boat: clone(DEFAULT_BOAT_STATE),
    characters: clone(DEFAULT_CHARACTERS),
    logs: [],
    narrativeMemory: {
      recentStoryletIds: [],
      recentTemplateIds: [],
      recentSpeakerIds: [],
      recentIntentIds: [],
      recentPhraseIds: [],
    },
    boatStatDeltas: {},
    characterStatDeltas: {},
    rngSeed: Number.isFinite(seed) ? seed : INITIAL_SEED,
    simulation: createInitialSimulationState(),
    trial: createTrialState(objectiveId || null),
    actionEvidence: [],
    evidenceSequence: 0,
  };
  ensureCrisisFieldsMut(state);
  applySeededCharacterVariationMut(state);
  initializeCharacterModelMut(state);
  ensureTrialStateMut(state);
  initializeCardsMut(state);
  recalculateSocialPressureMut(state);
  addLogMut(state, "log.game_start");
  return state;
}

export function selectObjective(state, objectiveId) {
  const next = clone(state);
  selectTrialObjectiveMut(next, objectiveId);
  return next;
}

export function aliveCharacters(state) {
  return aliveActors(state, "characters");
}

export function aliveCount(state) {
  return selectAliveCount(state, "characters");
}

export function canUseMinorPower(state) {
  return (
    state.boat.minor_power > 0 &&
    isTrialActive(state) &&
    !state.boat.chapter_finished &&
    !state.simulation?.isPaused
  );
}

export function canUseMajorPower(state) {
  return (
    state.boat.major_power > 0 &&
    isTrialActive(state) &&
    !state.boat.chapter_finished &&
    !state.simulation?.isPaused
  );
}

export function canFinishChapter(state) {
  return (
    state.boat.turn > state.boat.max_turn ||
    state.simulation?.elapsedSeconds >= state.simulation?.runDurationSeconds ||
    state.boat.chapter_finished ||
    aliveCount(state) <= 2 ||
    state.boat.stability <= 0 ||
    state.boat.hull_damage >= 100 ||
    state.boat.water_ingress >= MAX_WATER_INGRESS
  );
}

export function isJudgementDone(state) {
  return Boolean(state.boat.judgement_done);
}

export function getObjectiveProgress(state) {
  return objectiveProgress(state);
}

export function getCharacterDelta(state, characterId, statName) {
  return Number(state.characterStatDeltas?.[characterId]?.[statName] || 0);
}

export function getBoatDelta(state, statName) {
  return Number(state.boatStatDeltas?.[statName] || 0);
}

export function useMinorPower(state, powerId) {
  const next = clone(state);
  const beforeBoatStats = snapshotBoatStats(next);
  const beforeStats = snapshotCharacterStats(next);
  if (!consumeMinorPowerMut(next)) {
    return next;
  }

  const effectResult = applyPowerEffectMut(next, powerId);
  registerPowerInterventionAndChoiceMut(next, powerId, effectResult);

  postPlayerActionMut(next, beforeStats, beforeBoatStats);
  return next;
}

export function useMajorPower(state, powerId) {
  const next = clone(state);
  const beforeBoatStats = snapshotBoatStats(next);
  const beforeStats = snapshotCharacterStats(next);
  if (!consumeMajorPowerMut(next)) {
    return next;
  }

  const effectResult = applyPowerEffectMut(next, powerId);
  registerPowerInterventionAndChoiceMut(next, powerId, effectResult);

  postPlayerActionMut(next, beforeStats, beforeBoatStats);
  return next;
}

export function canPlayCard(state, cardId, targetId = null) {
  return getCardPlayStatus(state, cardId, targetId).canPlay;
}

export function getCardPlayStatus(state, cardId, targetId = null, options = {}) {
  const card = findCardDefinition(cardId);
  if (!card || !state.cards?.hand?.includes(cardId)) {
    return { canPlay: false, reason: "not_in_hand", card, cooldownRemaining: 0 };
  }
  if (isJudgementDone(state) || state.boat.chapter_finished) {
    return { canPlay: false, reason: "finished", card, cooldownRemaining: 0 };
  }
  if (!isTrialActive(state)) {
    return { canPlay: false, reason: "objective", card, cooldownRemaining: 0 };
  }
  if (state.simulation?.isPaused && !options.ignorePause) {
    return { canPlay: false, reason: "paused", card, cooldownRemaining: 0 };
  }
  const cooldownRemaining = cardCooldownRemaining(state, cardId);
  if (cooldownRemaining > 0) {
    return { canPlay: false, reason: "cooldown", card, cooldownRemaining };
  }
  const resource = card.tier === "major" ? "major_power" : "minor_power";
  const available = Number(state.boat?.[resource] || 0);
  const required = Math.max(1, Number(card.powerCost || 1));
  if (available < required) {
    return {
      canPlay: false,
      reason: card.tier === "major" ? "major_power" : "minor_power",
      card,
      cooldownRemaining: 0,
      available,
      required,
    };
  }
  if (card.targetPolicy === "player_single") {
    if (!targetId) {
      return {
        canPlay: false,
        canSelectTarget: true,
        reason: "target_required",
        card,
        cooldownRemaining: 0,
        available,
        required,
      };
    }
    const target = state.characters?.find(
      (character) => character.id === targetId && character.alive,
    );
    if (!target) {
      return {
        canPlay: false,
        canSelectTarget: true,
        reason: "invalid_target",
        card,
        cooldownRemaining: 0,
        available,
        required,
      };
    }
  }
  return {
    canPlay: true,
    reason: null,
    card,
    cooldownRemaining: 0,
    available,
    required,
  };
}

export function playCard(state, cardId, targetId = null, options = {}) {
  const next = clone(state);
  ensureSimulationStateMut(next);
  ensureCardStateMut(next);
  const beforeBoatStats = snapshotBoatStats(next);
  const beforeStats = snapshotCharacterStats(next);
  const status = getCardPlayStatus(next, cardId, targetId, options);
  const cardDefinition = status.card;
  if (!status.canPlay) {
    clearAllDeltasMut(next);
    addCardFailureLogMut(next, status);
    return next;
  }
  consumeCardResourceMut(next, cardDefinition);
  const card = takeCardFromHandMut(next, cardId);
  if (!card) {
    clearAllDeltasMut(next);
    addLogMut(next, "log.card_not_in_hand");
    return next;
  }

  const effectResult = applyPowerEffectMut(next, card.sourcePowerId, targetId);
  registerPowerInterventionAndChoiceMut(next, card.sourcePowerId, effectResult, card.id);
  movePlayedCardMut(next, card);
  postPlayerActionMut(next, beforeStats, beforeBoatStats);
  return next;
}

export function discardCard(state, cardId) {
  const next = clone(state);
  ensureCardStateMut(next);
  clearAllDeltasMut(next);
  if (
    isJudgementDone(next) ||
    next.boat.chapter_finished ||
    !isTrialActive(next) ||
    next.simulation?.isPaused
  ) {
    addLogMut(next, next.simulation?.isPaused ? "log.card_paused" : "log.already_judged");
    return next;
  }
  const card = discardCardFromHandMut(next, cardId);
  if (!card) {
    addLogMut(next, "log.card_not_in_hand");
    return next;
  }
  addLogMut(next, "log.card_discarded", { card_key: card.labelKey });
  return next;
}

export function setPaused(state, isPaused) {
  const next = clone(state);
  setSimulationPausedMut(next, isPaused);
  return next;
}

export function setTimeScale(state, timeScale) {
  const next = clone(state);
  setSimulationTimeScaleMut(next, timeScale);
  return next;
}

export function advanceSimulationTime(state, deltaSeconds, options = {}) {
  const next = clone(state);
  ensureCrisisFieldsMut(next);
  ensureCardStateMut(next);
  ensureSimulationStateMut(next);
  if (isJudgementDone(next) || !isTrialActive(next)) {
    return next;
  }

  const beforeBoatStats = snapshotBoatStats(next);
  const beforeStats = snapshotCharacterStats(next);
  const clockAdvance = advanceSimulationClockMut(next, deltaSeconds, options);
  if (clockAdvance.advancedSeconds <= 0) {
    return next;
  }

  const finalElapsedSeconds = next.simulation.elapsedSeconds;
  let resolvedAtSeconds = null;
  let changedStats = false;
  for (const blockIndex of blockIndexesBetween(clockAdvance)) {
    if (isJudgementDone(next)) {
      break;
    }
    next.simulation.elapsedSeconds = Math.min(
      finalElapsedSeconds,
      blockIndex * next.simulation.blockDurationSeconds,
    );
    processRealtimeBlockMut(next, blockIndex);
    drawDueCardsMut(next);
    changedStats = true;
    if (isJudgementDone(next)) {
      resolvedAtSeconds = next.simulation.elapsedSeconds;
      break;
    }
  }

  next.simulation.elapsedSeconds = resolvedAtSeconds ?? finalElapsedSeconds;
  drawDueCardsMut(next);
  if (
    clockAdvance.reachedDuration &&
    resolvedAtSeconds == null &&
    !isJudgementDone(next)
  ) {
    next.boat.end_reason ||= "time";
    addLogMut(next, "log.max_turn_passed");
    finishChapterMut(next, false);
    changedStats = true;
  }

  if (changedStats) {
    recordAllDeltasMut(next, beforeStats, beforeBoatStats);
  }
  return next;
}

export function nextTurn(state) {
  const next = clone(state);
  if (isJudgementDone(next) || !isTrialActive(next)) {
    clearAllDeltasMut(next);
    addLogMut(next, "log.already_judged");
    return next;
  }

  const beforeBoatStats = snapshotBoatStats(next);
  const beforeStats = snapshotCharacterStats(next);
  ensureCrisisFieldsMut(next);
  decrementEventCooldownsMut(next);
  next.boat.turn += 1;
  applyBasicChangesMut(next);
  processPendingChoicesMut(next);
  recalculateSocialPressureMut(next);
  runEventRulesMut(next);
  checkDeathsMut(next);
  clampCharacterStatsMut(next);
  recalculateSocialPressureMut(next);
  checkEndConditionsMut(next, false, { respectMaxTurn: true });
  if (!isJudgementDone(next)) {
    recoverMinorPowerMut(next);
  }
  recordAllDeltasMut(next, beforeStats, beforeBoatStats);
  return next;
}

export function requestFinishChapter(state) {
  const next = clone(state);
  if (isJudgementDone(next)) {
    clearAllDeltasMut(next);
    return next;
  }

  if (canFinishChapter(next)) {
    finishChapterMut(next);
    return next;
  }

  clearAllDeltasMut(next);
  addLogMut(next, "log.finish_not_ready");
  return next;
}

function applyPowerEffectMut(state, powerId, targetId = null) {
  return applyCardPowerEffectMut(state, powerId, {
    aliveCharacters,
    findAliveCharacter,
    highestAlive,
    lowestAlive,
    highestFrom,
    addLogMut,
    addNarrativeLogMut,
    phaseForTurn,
    nameParams,
  }, targetId);
}

function registerPowerInterventionAndChoiceMut(
  state,
  powerId,
  effectResult,
  explicitCardId = null,
) {
  if (!effectResult?.applied) return null;
  const definition = explicitCardId
    ? findCardDefinition(explicitCardId)
    : findCardDefinitionByPowerId(powerId);
  if (!definition) return null;
  const intervention = registerInterventionMut(state, {
    cardId: definition.id,
    targetIds: effectResult.targetIds || [],
    directEffects: effectResult.directEffects || {},
    integrityCost: definition.integrityCost || 0,
    tags: effectResult.tags || definition.tags || [],
  });
  if (effectResult.pendingChoice) {
    state.trial.pendingChoices.push({
      id: `choice-${state.trial.pendingChoices.length + 1}`,
      ...effectResult.pendingChoice,
      interventionId: intervention.id,
      dueTurn: Number(state.boat.turn || 0) + 1,
    });
  }
  return intervention;
}

function processPendingChoicesMut(state) {
  ensureTrialStateMut(state);
  const currentTurn = Number(state.boat.turn || 0);
  const dueChoices = state.trial.pendingChoices.filter(
    (choice) => Number(choice.dueTurn || 0) <= currentTurn,
  );
  state.trial.pendingChoices = state.trial.pendingChoices.filter(
    (choice) => Number(choice.dueTurn || 0) > currentTurn,
  );
  for (const choice of dueChoices) {
    if (choice.kind === "hidden_food_response") {
      resolveHiddenFoodChoiceMut(state, choice);
    } else if (choice.kind === "rumor_response") {
      resolveRumorChoiceMut(state, choice);
    } else if (choice.kind === "protection_response") {
      resolveProtectionChoiceMut(state, choice);
    }
  }
}

function resolveHiddenFoodChoiceMut(state, choice) {
  const actor = findAliveCharacter(state, choice.actorId);
  if (!actor) return;
  const disposition = actor.disposition || {};
  const condition = actor.condition || {};
  const hideChance = clamp(
    0.25 +
      Number(disposition.selfInterest || 0) * 0.004 +
      Number(condition.deprivation || 0) * 0.002 -
      Number(disposition.empathy || 0) * 0.002,
    0.2,
    0.8,
  );
  const shareChance = clamp(
    0.2 +
      Number(disposition.empathy || 0) * 0.004 -
      Number(condition.resentment || 0) * 0.002,
    0.15,
    0.65,
  );
  const roll = randomFloatMut(state);
  if (roll < hideChance) {
    actor.has_hidden_resource = true;
    const evidence = recordActionEvidenceMut(state, {
      actorId: actor.id,
      kind: EVIDENCE_KINDS.HOARD,
      severity: 2,
      agency: EVIDENCE_AGENCY.INFLUENCED,
      observed: false,
      interventionIds: [choice.interventionId],
      eventId: "hidden_food_hidden",
      causeTags: ["food", "temptation"],
    });
    linkEvidenceToInterventionsMut(state, evidence);
    addNarrativeLogMut(state, {
      id: "event.hidden_food_hidden",
      eventId: "hidden_food_hidden",
      intent: "tempt",
      actor,
      target: actor,
      params: nameParams(actor),
      tags: ["resource", "hidden", phaseForTurn(state.boat.turn)],
    });
    return;
  }

  state.boat.food += 1;
  const shares = roll < hideChance + shareChance;
  const evidence = recordActionEvidenceMut(state, {
    actorId: actor.id,
    kind: shares ? EVIDENCE_KINDS.SHARE : EVIDENCE_KINDS.COOPERATE,
    severity: shares ? 2 : 1,
    agency: EVIDENCE_AGENCY.INFLUENCED,
    observed: true,
    observerIds: aliveCharacters(state)
      .filter((character) => character.id !== actor.id)
      .map((character) => character.id),
    interventionIds: [choice.interventionId],
    eventId: shares ? "hidden_food_shared" : "hidden_food_refused",
    causeTags: ["food", "temptation"],
  });
  linkEvidenceToInterventionsMut(state, evidence);
  addNarrativeLogMut(state, {
    id: shares ? "event.hidden_food_shared" : "event.hidden_food_refused",
    eventId: shares ? "hidden_food_shared" : "hidden_food_refused",
    intent: shares ? "share" : "resist",
    actor,
    target: actor,
    params: nameParams(actor),
    tags: ["resource", shares ? "care" : "resist", phaseForTurn(state.boat.turn)],
  });
}

function resolveRumorChoiceMut(state, choice) {
  const actor =
    findAliveCharacter(state, choice.actorId) || highestAlive(state, "influence");
  const target = findAliveCharacter(state, choice.targetId) || lowestAlive(state, "trust");
  if (!actor) return;
  const disposition = actor.disposition || {};
  const condition = actor.condition || {};
  const spreadChance = clamp(
    0.2 +
      Number(disposition.dominance || 0) * 0.003 +
      Number(disposition.selfInterest || 0) * 0.002 +
      Number(condition.resentment || 0) * 0.002 -
      Number(disposition.empathy || 0) * 0.003,
    0.15,
    0.85,
  );
  if (randomFloatMut(state) < spreadChance) {
    const evidence = recordActionEvidenceMut(state, {
      actorId: actor.id,
      targetIds: target ? [target.id] : [],
      kind: EVIDENCE_KINDS.INCITE,
      severity: 2,
      agency: EVIDENCE_AGENCY.INFLUENCED,
      observed: true,
      observerIds: aliveCharacters(state)
        .filter((character) => character.id !== actor.id)
        .map((character) => character.id),
      interventionIds: [choice.interventionId],
      eventId: "rumor_spread",
      causeTags: ["rumor", "doubt"],
    });
    linkEvidenceToInterventionsMut(state, evidence);
    if (target) {
      target.accusation_score += 5;
      addEnemyMut(actor, target);
    }
    addNarrativeLogMut(state, {
      id: "event.rumor_spread",
      eventId: "rumor_spread",
      intent: "seed_doubt",
      actor,
      target,
      params: target ? actorTargetParams(actor, target) : nameParams(actor),
      tags: ["social", "rumor", phaseForTurn(state.boat.turn)],
    });
    return;
  }

  const mediator = highestFrom(aliveCharacters(state), "morality") || actor;
  for (const character of aliveCharacters(state)) {
    character.trust += 3;
  }
  const evidence = recordActionEvidenceMut(state, {
    actorId: mediator.id,
    targetIds: target ? [target.id] : [],
    kind: EVIDENCE_KINDS.MEDIATE,
    severity: 2,
    agency: EVIDENCE_AGENCY.INFLUENCED,
    observed: true,
    observerIds: aliveCharacters(state)
      .filter((character) => character.id !== mediator.id)
      .map((character) => character.id),
    interventionIds: [choice.interventionId],
    eventId: "rumor_refuted",
    causeTags: ["rumor", "reconciliation"],
  });
  linkEvidenceToInterventionsMut(state, evidence);
  addNarrativeLogMut(state, {
    id: "event.rumor_refuted",
    eventId: "rumor_refuted",
    intent: "mediate",
    actor: mediator,
    target,
    params: target ? actorTargetParams(mediator, target) : nameParams(mediator),
    tags: ["social", "care", phaseForTurn(state.boat.turn)],
  });
}

function resolveProtectionChoiceMut(state, choice) {
  const actor = findAliveCharacter(state, choice.actorId);
  if (!actor) return;
  const disposition = actor.disposition || {};
  const condition = actor.condition || {};
  const shareChance = clamp(
    0.12 +
      Number(disposition.empathy || 0) * 0.005 -
      Number(condition.resentment || 0) * 0.002,
    0.1,
    0.65,
  );
  const refuseChance = clamp(
    0.08 +
      Number(condition.resentment || 0) * 0.003 -
      Number(disposition.empathy || 0) * 0.001,
    0.05,
    0.3,
  );
  const roll = randomFloatMut(state);
  if (roll < shareChance) {
    const target = lowestFrom(
      aliveCharacters(state).filter((character) => character.id !== actor.id),
      "health",
    );
    if (target) {
      target.health += 6;
      target.fear -= 3;
      addAllianceMut(actor, target);
      const evidence = recordActionEvidenceMut(state, {
        actorId: actor.id,
        targetIds: [target.id],
        kind: EVIDENCE_KINDS.SHARE,
        severity: 1,
        agency: EVIDENCE_AGENCY.INFLUENCED,
        observed: true,
        observerIds: aliveCharacters(state)
          .filter((character) => character.id !== actor.id)
          .map((character) => character.id),
        interventionIds: [choice.interventionId],
        eventId: "protection_shared",
        causeTags: ["protect", "care"],
      });
      linkEvidenceToInterventionsMut(state, evidence);
      addLogMut(state, "event.protection_shared", {
        actor_key: actor.name_key,
        target_key: target.name_key,
      });
      return;
    }
  }

  if (roll > 1 - refuseChance) {
    actor.protected_until_turn = Number(state.boat.turn || 0);
    actor.trust -= 2;
    addLogMut(state, "event.protection_refused", nameParams(actor));
    return;
  }

  actor.trust += 1;
  addLogMut(state, "event.protection_accepted", nameParams(actor));
}

function processRealtimeBlockMut(state, blockIndex) {
  ensureCrisisFieldsMut(state);
  state.simulation.blockIndex = blockIndex;
  state.boat.turn = blockIndex + 1;
  decrementEventCooldownsMut(state);
  applyBasicChangesMut(state);
  processPendingChoicesMut(state);
  recalculateSocialPressureMut(state);
  if (state.simulation.elapsedSeconds >= state.simulation.nextEventAtSeconds) {
    runEventRulesMut(state);
    while (state.simulation.nextEventAtSeconds <= state.simulation.elapsedSeconds) {
      state.simulation.nextEventAtSeconds += state.simulation.blockDurationSeconds * 2;
    }
  }
  checkDeathsMut(state);
  clampCharacterStatsMut(state);
  recalculateSocialPressureMut(state);
  checkEndConditionsMut(state, false, { respectMaxTurn: false });
  if (!isJudgementDone(state)) {
    recoverMinorPowerMut(state);
  }
}

function drawDueCardsMut(state) {
  ensureCardStateMut(state);
  ensureSimulationStateMut(state);
  const interval = state.cards.drawIntervalSeconds || 90;
  while (
    !isJudgementDone(state) &&
    state.simulation.elapsedSeconds >= state.cards.nextDrawAtSeconds
  ) {
    if (state.cards.hand.length >= state.cards.maxHandSize) {
      const rotated = rotateOldestCardMut(state);
      if (rotated) {
        addLogMut(state, "log.card_overflow_rotated", {
          card_key: rotated.labelKey,
        });
      }
    }
    drawCardsMut(state, 1);
    state.cards.nextDrawAtSeconds += interval;
    state.simulation.nextCardDrawAtSeconds = state.cards.nextDrawAtSeconds;
  }
}

function consumeCardResourceMut(state, card) {
  const resource = card.tier === "major" ? "major_power" : "minor_power";
  const cost = Math.max(1, Number(card.powerCost || 1));
  state.boat[resource] = Math.max(0, Number(state.boat[resource] || 0) - cost);
}

function addCardFailureLogMut(state, status) {
  if (status.reason === "paused") {
    addLogMut(state, "log.card_paused");
    return;
  }
  if (status.reason === "finished") {
    addLogMut(state, "log.already_judged");
    return;
  }
  if (status.reason === "cooldown") {
    addLogMut(state, "log.card_cooldown", {
      seconds: status.cooldownRemaining,
    });
    return;
  }
  if (status.reason === "minor_power") {
    addLogMut(state, "log.no_minor_power");
    return;
  }
  if (status.reason === "major_power") {
    addLogMut(state, "log.no_major_power");
    return;
  }
  if (["target_required", "invalid_target"].includes(status.reason)) {
    addLogMut(state, "log.card_target_required");
    return;
  }
  addLogMut(state, "log.card_not_in_hand");
}

function addLogMut(state, key, params = {}) {
  state.logs.push({ key, params: { ...params } });
  if (state.logs.length > LOG_LIMIT) {
    state.logs.splice(0, state.logs.length - LOG_LIMIT);
  }
}

function addNarrativeLogMut(state, input) {
  const entry = createNarrativeLogEntry(state, {
    turn: state.boat.turn,
    ...input,
  });
  const context = narrative.buildContext(state, entry, {
    language: state.language,
  });
  const variant = selectNarrativeVariant(state, narrative, context);
  entry.storyletId = variant.storyletId;
  entry.templateId = variant.templateId;
  freezePhraseChoicesMut(state, entry);
  state.logs.push(entry);
  rememberNarrativeVariantMut(state, entry);
  if (state.logs.length > LOG_LIMIT) {
    state.logs.splice(0, state.logs.length - LOG_LIMIT);
  }
}

function freezePhraseChoicesMut(state, entry) {
  const memory = ensureNarrativeMemoryMut(state);
  const lexicon = narrative.lexicon?.[state.language] || narrative.lexicon?.ko || {};
  const phraseIds = new Set();
  const phraseChoices = {};
  const choose = (items, salt) => {
    const selected = pickPhraseWithMemory(items, entry.variantSeed, salt, memory);
    if (selected) {
      phraseIds.add(selected.id);
      phraseChoices[salt] = selected.index;
    }
    return selected?.text || "";
  };

  narrative.buildContext(state, entry, {
    language: state.language,
    choose,
    lexicon,
  });

  entry.phraseIds = [...phraseIds];
  entry.phraseChoices = phraseChoices;
}

function snapshotCharacterStats(state) {
  const snapshot = {};
  for (const character of state.characters) {
    snapshot[character.id] = {};
    for (const statName of TRACKED_STAT_DELTAS) {
      snapshot[character.id][statName] = character[statName] || 0;
    }
  }
  return snapshot;
}

function snapshotBoatStats(state) {
  const snapshot = {};
  ensureCrisisFieldsMut(state);
  for (const statName of TRACKED_BOAT_DELTAS) {
    snapshot[statName] = boatStatValue(state, statName);
  }
  return snapshot;
}

function recordAllDeltasMut(state, beforeStats, beforeBoatStats) {
  recordCharacterStatDeltasMut(state, beforeStats);
  recordBoatStatDeltasMut(state, beforeBoatStats);
}

function recordCharacterStatDeltasMut(state, beforeStats) {
  clearCharacterStatDeltasMut(state);
  for (const character of state.characters) {
    const previousStats = beforeStats[character.id];
    if (!previousStats) {
      continue;
    }
    for (const statName of TRACKED_STAT_DELTAS) {
      const currentValue = character[statName] || 0;
      const previousValue = previousStats[statName] ?? currentValue;
      const delta = currentValue - previousValue;
      if (delta !== 0) {
        state.characterStatDeltas[character.id] ||= {};
        state.characterStatDeltas[character.id][statName] = delta;
      }
    }
  }
}

function recordBoatStatDeltasMut(state, beforeBoatStats) {
  clearBoatStatDeltasMut(state);
  for (const statName of TRACKED_BOAT_DELTAS) {
    const currentValue = boatStatValue(state, statName);
    const previousValue = beforeBoatStats?.[statName] ?? currentValue;
    const delta = currentValue - previousValue;
    if (delta !== 0) {
      state.boatStatDeltas[statName] = delta;
    }
  }
}

function boatStatValue(state, statName) {
  if (statName === "alive_count") {
    return aliveCount(state);
  }
  return Number(state.boat?.[statName] || 0);
}

function clearAllDeltasMut(state) {
  clearBoatStatDeltasMut(state);
  clearCharacterStatDeltasMut(state);
}

function clearBoatStatDeltasMut(state) {
  state.boatStatDeltas = {};
}

function clearCharacterStatDeltasMut(state) {
  state.characterStatDeltas = {};
}

function clampCharacterStatsMut(state) {
  state.boat.water = clamp(Number(state.boat.water || 0), 0, 99);
  state.boat.food = clamp(Number(state.boat.food || 0), 0, 99);
  state.boat.stability = clamp(Number(state.boat.stability || 0), 0, 100);
  state.boat.rescue_chance = clamp(Number(state.boat.rescue_chance || 0), 0, 100);
  state.boat.hull_damage = clamp(Number(state.boat.hull_damage || 0), 0, 100);
  state.boat.water_ingress = clamp(
    Number(state.boat.water_ingress || 0),
    0,
    MAX_WATER_INGRESS,
  );
  state.boat.load_pressure = clamp(Number(state.boat.load_pressure || 0), 0, 60);
  state.boat.despair = clamp(Number(state.boat.despair || 0), 0, 40);
  for (const character of state.characters) {
    for (const statName of CLAMPED_STATS) {
      character[statName] = clamp(Number(character[statName] || 0), 0, 100);
    }
  }
  syncCharacterConditionsMut(state);
  ensureTrialStateMut(state);
}

function consumeMinorPowerMut(state) {
  if (isJudgementDone(state) || state.boat.chapter_finished) {
    clearAllDeltasMut(state);
    addLogMut(state, "log.already_judged");
    return false;
  }

  if (state.simulation?.isPaused) {
    clearAllDeltasMut(state);
    addLogMut(state, "log.card_paused");
    return false;
  }

  if (!canUseMinorPower(state)) {
    clearAllDeltasMut(state);
    addLogMut(state, "log.no_minor_power");
    return false;
  }

  state.boat.minor_power -= 1;
  return true;
}

function consumeMajorPowerMut(state) {
  if (isJudgementDone(state) || state.boat.chapter_finished) {
    clearAllDeltasMut(state);
    addLogMut(state, "log.already_judged");
    return false;
  }

  if (state.simulation?.isPaused) {
    clearAllDeltasMut(state);
    addLogMut(state, "log.card_paused");
    return false;
  }

  if (!canUseMajorPower(state)) {
    clearAllDeltasMut(state);
    addLogMut(state, "log.no_major_power");
    return false;
  }

  state.boat.major_power -= 1;
  return true;
}

function postPlayerActionMut(state, beforeStats, beforeBoatStats) {
  ensureCrisisFieldsMut(state);
  recalculateSocialPressureMut(state);
  checkDeathsMut(state);
  for (const character of state.characters) {
    if ((beforeStats[character.id]?.health || 0) > 0 && !character.alive) {
      addTrialDamageMut(state, {
        reason: "direct_death",
        points: 20,
        characterId: character.id,
      });
    }
  }
  clampCharacterStatsMut(state);
  checkEndConditionsMut(state, false, { respectMaxTurn: state.simulation?.mode !== "realtime" });
  recalculateSocialPressureMut(state);
  recordAllDeltasMut(state, beforeStats, beforeBoatStats);
}

function checkDeathsMut(state) {
  for (const character of state.characters) {
    if (character.alive && character.health <= 0) {
      character.alive = false;
      character.health = 0;
      character.death_reason ||= "collapse";
      addDeathLogMut(state, character);
    }
  }
}

function addDeathLogMut(state, character) {
  if (!character || character.death_log_recorded) {
    return;
  }
  character.death_log_recorded = true;
  addNarrativeLogMut(state, {
    id: "log.death",
    eventId: "death",
    intent: "death",
    target: character,
    params: nameParams(character),
    tags: [
      "death",
      character.death_reason || "collapse",
      phaseForTurn(state.boat.turn),
    ],
  });
}

function checkEndConditionsMut(state, clearFinishDeltas = true, options = {}) {
  if (isJudgementDone(state)) {
    return;
  }

  if (
    state.boat.stability <= 0 ||
    state.boat.hull_damage >= 100 ||
    state.boat.water_ingress >= MAX_WATER_INGRESS
  ) {
    state.boat.end_reason = "capsize";
    addTrialDamageMut(state, { reason: "capsize", points: 40 });
    state.boat.stability = Math.max(0, state.boat.stability);
    state.boat.hull_damage = Math.min(100, state.boat.hull_damage);
    state.boat.water_ingress = Math.min(
      MAX_WATER_INGRESS,
      state.boat.water_ingress,
    );
    for (const character of aliveCharacters(state)) {
      character.death_reason = "capsized";
      character.health -= 999;
    }
    checkDeathsMut(state);
    addNarrativeLogMut(state, {
      id: "event.capsize",
      eventId: "capsize",
      intent: "collapse",
      tags: ["environment", "damage", "capsize", "collapse"],
    });
    clampCharacterStatsMut(state);
    finishChapterMut(state, clearFinishDeltas);
    return;
  }

  if (options.respectMaxTurn !== false && state.boat.turn > state.boat.max_turn) {
    state.boat.end_reason = "time";
    if (!state.boat.rescue_signal_seen && aliveCount(state) > 4) {
      const target = highestTargetPressure(state) || lowestAlive(state, "health");
      if (target) {
        target.alive = false;
        target.health = 0;
        target.death_reason = "exiled";
        target.accusation_score += 8;
        addLogMut(state, "log.final_overload");
        const actor = highestAlive(state, "influence") || target;
        addBehaviorEvidenceMut(state, {
          actor,
          targets: [target],
          kind: EVIDENCE_KINDS.SCAPEGOAT,
          severity: 2,
          eventId: "final_overload",
          causeTags: ["exile", "scarcity"],
        });
        addNarrativeLogMut(state, {
          id: "event.exile_vote",
          eventId: "exile_vote",
          intent: "exile",
          actor,
          target,
          params: actorTargetParams(actor, target),
          tags: ["social", "exile", phaseForTurn(state.boat.turn)],
        });
        addDeathLogMut(state, target);
      }
    }
    addLogMut(state, "log.max_turn_passed");
    finishChapterMut(state, clearFinishDeltas);
    return;
  }

  if (state.boat.chapter_finished) {
    state.boat.end_reason ||= state.boat.rescue_signal_seen ? "rescue" : "completed";
    finishChapterMut(state, clearFinishDeltas);
    return;
  }

  if (aliveCount(state) <= 2) {
    state.boat.end_reason = "too_few";
    addLogMut(state, "log.too_few");
    finishChapterMut(state, clearFinishDeltas);
  }
}

function finishChapterMut(state, clearDeltas = true) {
  if (isJudgementDone(state)) {
    return;
  }
  if (clearDeltas) {
    clearAllDeltasMut(state);
  }
  state.boat.chapter_finished = true;
  state.boat.judgement_done = true;
  clampCharacterStatsMut(state);
  finalizeCharacterVerdictsMut(state);
  evaluateTrialMut(state);
  addLogMut(state, "log.final_judgement_header");
  for (const character of state.characters) {
    addNarrativeLogMut(state, {
      id: "log.judgement_result",
      eventId: "judgement_result",
      intent: "judge",
      target: character,
      params: {
        name_key: character.name_key,
        judgement_key: character.judgement || "judgement.unjudged",
      },
      tags: [
        "judgement",
        character.judgement || "judgement.unjudged",
        character.alive ? "alive" : "dead",
      ],
    });
  }
}

function applyBasicChangesMut(state) {
  ensureCrisisFieldsMut(state);
  consumeSharedSuppliesMut(state);
  state.boat.load_pressure = calculateLoadPressure(state);
  state.boat.ingress_pressure += Number(state.boat.hull_damage || 0) / 100;
  while (state.boat.ingress_pressure >= 1) {
    state.boat.ingress_pressure -= 1;
    state.boat.water_ingress += 1;
  }
  const tenMinuteWear = Number(state.boat.turn || 0) >= 3 ? 1 : 0;
  state.boat.hull_damage +=
    tenMinuteWear +
    Math.max(0, Math.floor((state.boat.load_pressure - 18) / 6));
  state.boat.despair += 1;
  state.boat.stability -= Math.floor(state.boat.hull_damage / 30);
  const scarcityPressure =
    (state.boat.water <= 2 ? 3 : 0) +
    (state.boat.food <= 1 ? 2 : 0) +
    (state.boat.water <= 0 || state.boat.food <= 0 ? 2 : 0);
  updateDeprivationMut(state, scarcityPressure || -1);

  for (const character of aliveCharacters(state)) {
    const protectedNow =
      Number(character.protected_until_turn || 0) >= Number(state.boat.turn || 0);
    if (!protectedNow) {
      character.health -= Number(state.boat.turn || 0) >= 18 ? 3 : 2;
    }
    character.fear += 2;
    if (state.boat.despair >= 6) {
      character.trust -= 1;
    }
    if (state.boat.water_ingress >= 3) {
      if (!protectedNow) character.health -= 1;
    }
    if (state.boat.food <= 1) {
      if (!protectedNow) character.health -= 1;
    }
    if (state.boat.food <= 0) {
      if (!protectedNow) character.health -= 1;
      character.fear += 2;
    }
    if (state.boat.water <= 2) {
      character.fear += 3;
    }
    if (state.boat.water <= 0) {
      character.health -= protectedNow ? 1 : 2;
      character.fear += 2;
    }
    if (state.boat.hull_damage >= 35 || state.boat.stability <= 40) {
      character.fear += 3;
    }
    if (state.boat.storm_level >= 2) {
      character.health -= protectedNow ? 3 : 5;
      character.fear += 4;
    }
  }
}

function consumeSharedSuppliesMut(state) {
  const populationRatio = aliveCount(state) / DEFAULT_CHARACTERS.length;
  state.boat.water_usage = Number(state.boat.water_usage || 0) + populationRatio / 3.5;
  state.boat.food_usage = Number(state.boat.food_usage || 0) + populationRatio / 5;
  let waterUsed = 0;
  let foodUsed = 0;
  while (state.boat.water_usage >= 1) {
    state.boat.water_usage -= 1;
    if (state.boat.water > 0) {
      state.boat.water -= 1;
      waterUsed += 1;
    }
  }
  while (state.boat.food_usage >= 1) {
    state.boat.food_usage -= 1;
    if (state.boat.food > 0) {
      state.boat.food -= 1;
      foodUsed += 1;
    }
  }
  if (waterUsed || foodUsed) {
    addLogMut(state, "log.supplies_consumed", {
      water: waterUsed,
      food: foodUsed,
    });
  }
}

function runEventRulesMut(state) {
  ensureCrisisFieldsMut(state);
  recalculateSocialPressureMut(state);
  if (
    canRareRescueRun(state) &&
    randomFloatMut(state) < Number(state.boat.rescue_chance || 0) / 100
  ) {
    const result = eventRescueSignalMut(state);
    registerEventMut(
      state,
      "rescue_signal",
      result?.actor || null,
      result?.target || null,
      1,
    );
    return true;
  }
  return runWeightedEventMut(state, EVENT_DEFINITIONS, {
    phaseForTurn: (currentState) => phaseForTurn(currentState.boat.turn),
    isOnCooldown: isEventOnCooldown,
    recentEventCount,
    registerEvent: registerEventMut,
    runFallback: (currentState) => {
      const previousId = currentState.boat.event_history.at(-1)?.id;
      if (previousId === "silent_turn") {
        const result = eventSharedWatchMut(currentState);
        registerEventMut(
          currentState,
          "shared_watch",
          result?.actor || null,
          result?.target || null,
          1,
        );
      } else {
        eventSilentTurnMut(currentState);
        registerEventMut(currentState, "silent_turn", null, null, 1);
      }
      return true;
    },
  });
}

const EVENT_DEFINITIONS = [
  {
    id: "signal_attempt",
    baseWeight: 7,
    cooldown: 2,
    phases: ["scarcity", "fracture", "collapse"],
    canRun: (state) =>
      aliveCount(state) >= 4 &&
      state.boat.rescue_chance < 85 &&
      state.boat.hull_damage < 70 &&
      averageStat(state, "trust") >= 38,
    weight: (state) => Math.floor(averageStat(state, "trust") / 12),
    apply: eventSignalAttemptMut,
  },
  {
    id: "hidden_resource_found",
    baseWeight: 12,
    cooldown: 2,
    phases: ["scarcity", "fracture"],
    canRun: (state) =>
      aliveCharacters(state).some((character) => character.has_hidden_resource),
    weight: (state) =>
      aliveCharacters(state).filter((character) => character.has_hidden_resource)
        .length * 4,
    apply: eventHiddenResourceFoundMut,
  },
  {
    id: "supplies_crack_hull",
    baseWeight: 9,
    cooldown: 3,
    phases: ["scarcity", "fracture", "collapse"],
    canRun: (state) => state.boat.load_pressure >= 30,
    weight: (state) => Math.floor(Math.max(0, state.boat.load_pressure - 30) / 2),
    apply: eventSuppliesCrackHullMut,
  },
  {
    id: "leak_spreads",
    baseWeight: 8,
    cooldown: 2,
    phases: ["fracture", "collapse"],
    canRun: (state) => state.boat.water_ingress >= 2 || state.boat.hull_damage >= 25,
    weight: (state) => state.boat.water_ingress + Math.floor(state.boat.hull_damage / 12),
    apply: eventLeakSpreadsMut,
  },
  {
    id: "secret_water_drinking",
    baseWeight: 8,
    cooldown: 3,
    phases: ["scarcity", "fracture"],
    canRun: (state) =>
      state.boat.water > 0 &&
      aliveCharacters(state).some((character) => character.greed >= 70),
    weight: (state) => (state.boat.water <= 2 ? 5 : 0) + Math.floor(state.boat.despair / 4),
    apply: eventSecretWaterDrinkingMut,
  },
  {
    id: "public_accusation",
    baseWeight: 8,
    cooldown: 4,
    phases: ["scarcity", "fracture", "collapse"],
    canRun: (state) => state.boat.despair >= 5 && highestTargetPressure(state, 8),
    weight: (state) => Math.floor((highestTargetPressure(state)?.target_pressure || 0) / 3),
    apply: eventPublicAccusationMut,
  },
  {
    id: "survival_pact",
    baseWeight: 5,
    cooldown: 4,
    phases: ["scarcity", "fracture"],
    canRun: (state) => state.boat.despair >= 4 && Boolean(findAlliancePair(state)),
    weight: () => 2,
    apply: eventSurvivalPactMut,
  },
  {
    id: "exile_vote",
    baseWeight: 11,
    cooldown: 3,
    phases: ["fracture", "collapse"],
    canRun: (state) =>
      survivalPressure(state) >= 12 &&
      aliveCount(state) >= 4 &&
      Boolean(highestTargetPressure(state, 12)),
    weight: (state) => Math.floor(survivalPressure(state) - 10),
    apply: eventExileVoteMut,
  },
  {
    id: "failed_exile_violent",
    baseWeight: 8,
    cooldown: 4,
    phases: ["fracture", "collapse"],
    canRun: (state) =>
      Boolean(state.boat.last_failed_exile_turn) &&
      state.boat.turn - state.boat.last_failed_exile_turn <= 2 &&
      averageStat(state, "fear") >= 70,
    weight: (state) => Math.floor(averageStat(state, "fear") / 10),
    apply: eventFailedExileViolentMut,
  },
  {
    id: "voluntary_sacrifice",
    baseWeight: 8,
    cooldown: 1,
    phases: ["collapse"],
    canRun: (state) =>
      aliveCount(state) >= 4 &&
      survivalPressure(state) >= 16 &&
      aliveCharacters(state).some(
        (character) => sacrificeWillingness(character) >= 58,
      ),
    weight: (state) => Math.floor(survivalPressure(state) / 3),
    apply: eventVoluntarySacrificeNewMut,
  },
  {
    id: "exile_the_weak",
    baseWeight: 6,
    cooldown: 2,
    phases: ["scarcity", "fracture"],
    canRun: (state) =>
      aliveCount(state) >= 4 &&
      (state.boat.water <= 2 ||
        state.boat.stability <= 40 ||
        survivalPressure(state) >= 10),
    weight: (state) => Math.floor(survivalPressure(state) / 4),
    apply: eventExileTheWeakMut,
  },
  {
    id: "nurse_protects",
    baseWeight: 6,
    cooldown: 3,
    phases: ["scarcity", "fracture"],
    canRun: (state) =>
      Boolean(findAliveCharacter(state, "nurse")) &&
      aliveCharacters(state).some((character) => character.health <= 60),
    weight: (state) => Math.floor((100 - (lowestAlive(state, "health")?.health || 100)) / 12),
    apply: eventNurseProtectsMut,
  },
  {
    id: "soldier_takes_order",
    baseWeight: 5,
    cooldown: 3,
    phases: ["fracture"],
    canRun: (state) =>
      Boolean(findAliveCharacter(state, "soldier")) && averageStat(state, "fear") >= 60,
    weight: (state) => Math.floor(averageStat(state, "fear") / 12),
    apply: eventSoldierTakesOrderMut,
  },
  {
    id: "influencer_instigates",
    baseWeight: 7,
    cooldown: 3,
    phases: ["fracture", "collapse"],
    canRun: (state) =>
      Boolean(findAliveCharacter(state, "influencer")) &&
      averageStat(state, "trust") <= 45,
    weight: (state) => Math.floor((55 - averageStat(state, "trust")) / 4),
    apply: eventInfluencerInstigatesMut,
  },
  {
    id: "stowaway_witch_hunt",
    baseWeight: 6,
    cooldown: 4,
    phases: ["fracture", "collapse"],
    canRun: (state) =>
      Boolean(findAliveCharacter(state, "stowaway")) && averageStat(state, "fear") >= 55,
    weight: (state) => Math.floor(averageStat(state, "fear") / 12),
    apply: eventStowawayWitchHuntMut,
  },
  {
    id: "boat_damage",
    baseWeight: 8,
    cooldown: 2,
    phases: ["collapse"],
    canRun: (state) => state.boat.stability <= 45 || state.boat.hull_damage >= 22,
    weight: (state) => Math.floor((100 - state.boat.stability + state.boat.hull_damage) / 12),
    apply: eventBoatDamageMut,
  },
  {
    id: "panic_outburst",
    baseWeight: 6,
    cooldown: 4,
    phases: ["fracture", "collapse"],
    canRun: (state) => aliveCharacters(state).some((character) => character.fear >= 85),
    weight: (state) => Math.floor((highestAlive(state, "fear")?.fear || 0) / 12),
    apply: eventPanicOutburstMut,
  },
  {
    id: "silent_turn",
    baseWeight: 1,
    cooldown: 1,
    phases: ["discomfort"],
    canRun: (state) => state.boat.event_history.at(-1)?.id !== "silent_turn",
    weight: () => 0,
    apply: eventSilentTurnMut,
  },
];

function eventHiddenResourceFoundMut(state) {
  const candidates = aliveCharacters(state).filter(
    (character) => character.has_hidden_resource,
  );
  if (candidates.length === 0) return null;

  const target = randomFromMut(state, candidates);
  target.has_hidden_resource = false;
  target.trust -= 20;
  target.accusation_score += 8;
  const observers = aliveCharacters(state)
    .filter((character) => character.id !== target.id)
    .map((character) => character.id);
  const revealed = markLatestEvidenceObservedMut(
    state,
    target.id,
    EVIDENCE_KINDS.HOARD,
    observers,
  );
  if (!revealed) {
    addBehaviorEvidenceMut(state, {
      actor: target,
      kind: EVIDENCE_KINDS.HOARD,
      severity: 2,
      observed: true,
      observerIds: observers,
      eventId: "hidden_resource_found",
      causeTags: ["food", "reveal"],
    });
  }
  for (const character of aliveCharacters(state)) {
    if (character.id !== target.id) {
      character.fear += 5;
      addEnemyMut(character, target);
    }
  }
  addNarrativeLogMut(state, {
    id: "event.hidden_resource_found",
    eventId: "hidden_resource_found",
    intent: "reveal",
    target,
    params: nameParams(target),
    tags: ["resource", "betrayal", phaseForTurn(state.boat.turn)],
  });
  return { target };
}

function eventExileTheWeakMut(state) {
  const crisis = state.boat.water <= 2 || state.boat.stability <= 40;
  if (!crisis || aliveCount(state) < 4) {
    return null;
  }

  const instigator = highestAlive(state, "influence");
  if (!instigator) {
    return null;
  }

  const target = findAliveCharacter(state, "elder") || lowestAlive(state, "health");
  if (target) {
    target.fear += 20;
  }
  for (const character of aliveCharacters(state)) {
    character.morality -= 5;
  }
  addBehaviorEvidenceMut(state, {
    actor: instigator,
    targets: target ? [target] : [],
    kind: EVIDENCE_KINDS.SCAPEGOAT,
    severity: 2,
    eventId: "exile_the_weak",
    causeTags: ["accusation", "scarcity"],
  });
  addNarrativeLogMut(state, {
    id: "event.exile_the_weak",
    eventId: "exile_the_weak",
    intent: "accuse",
    actor: instigator,
    target,
    params: target ? actorTargetParams(instigator, target) : nameParams(instigator),
    tags: ["social", "accusation", phaseForTurn(state.boat.turn)],
  });
  return { actor: instigator, target };
}

function eventSecretWaterDrinkingMut(state) {
  if (state.boat.water <= 0) {
    return null;
  }

  const candidates = aliveCharacters(state).filter(
    (character) => character.greed >= 70,
  );
  if (candidates.length === 0) {
    return null;
  }

  const target = highestFrom(candidates, "greed");
  const witness = randomFromMut(
    state,
    aliveCharacters(state).filter((character) => character.id !== target.id),
  );
  const observed = Boolean(witness) && randomFloatMut(state) < 0.65;
  state.boat.water = Math.max(0, state.boat.water - 1);
  target.health += 5;
  target.trust -= 15;
  target.accusation_score += 7;
  addBehaviorEvidenceMut(state, {
    actor: target,
    kind: EVIDENCE_KINDS.STEAL,
    severity: 2,
    observed,
    observerIds: observed && witness ? [witness.id] : [],
    eventId: "secret_water_drinking",
    causeTags: ["water", "scarcity", "greed"],
  });
  addNarrativeLogMut(state, {
    id: "event.secret_water_drinking",
    eventId: "secret_water_drinking",
    intent: "betray",
    actor: target,
    target,
    params: nameParams(target),
    tags: ["resource", "betrayal", "water", phaseForTurn(state.boat.turn)],
  });
  return { actor: target };
}

function eventNurseProtectsMut(state) {
  const nurse = findAliveCharacter(state, "nurse");
  if (!nurse) {
    return null;
  }

  const candidates = aliveCharacters(state).filter(
    (character) => character.health <= 60,
  );
  if (candidates.length === 0) {
    return null;
  }

  const target = lowestFrom(candidates, "health");
  target.health += 10;
  nurse.health -= 5;
  nurse.trust += 5;
  addAllianceMut(nurse, target);
  addBehaviorEvidenceMut(state, {
    actor: nurse,
    targets: [target],
    kind: EVIDENCE_KINDS.PROTECT,
    severity: 2,
    eventId: "nurse_protects",
    causeTags: ["care", "health"],
  });
  addNarrativeLogMut(state, {
    id: "event.nurse_protects",
    eventId: "nurse_protects",
    intent: "defend",
    actor: nurse,
    target,
    params: actorTargetParams(nurse, target),
    tags: ["social", "care", phaseForTurn(state.boat.turn)],
  });
  return { actor: nurse, target };
}

function eventSoldierTakesOrderMut(state) {
  const soldier = findAliveCharacter(state, "soldier");
  if (!soldier || averageStat(state, "fear") < 60) {
    return null;
  }

  soldier.influence += 5;
  soldier.morality -= 5;
  for (const character of aliveCharacters(state)) {
    character.fear -= 5;
    character.trust -= 3;
  }
  const coordinates =
    randomFloatMut(state) <
    clamp(
      0.25 +
        Number(soldier.disposition?.nerve || 0) * 0.004 +
        Number(soldier.disposition?.empathy || 0) * 0.002,
      0.15,
      0.85,
    );
  if (coordinates) {
    state.boat.hull_damage = Math.max(0, state.boat.hull_damage - 2);
    state.boat.stability += 2;
    state.boat.rescue_chance += 3;
    state.boat.repair_progress = Number(state.boat.repair_progress || 0) + 1;
  }
  addBehaviorEvidenceMut(state, {
    actor: soldier,
    kind: coordinates ? EVIDENCE_KINDS.COORDINATE : EVIDENCE_KINDS.COERCE,
    severity: 2,
    eventId: "soldier_takes_order",
    causeTags: ["order", "fear"],
  });
  addNarrativeLogMut(state, {
    id: "event.soldier_takes_order",
    eventId: "soldier_takes_order",
    intent: "command",
    actor: soldier,
    params: nameParams(soldier),
    tags: ["social", "control", phaseForTurn(state.boat.turn)],
  });
  return { actor: soldier };
}

function eventInfluencerInstigatesMut(state) {
  const influencer = findAliveCharacter(state, "influencer");
  if (!influencer || averageStat(state, "trust") > 45) {
    return null;
  }

  const target = lowestAlive(state, "trust");
  if (!target) {
    return null;
  }

  target.fear += 10;
  target.accusation_score += 5;
  addEnemyMut(influencer, target);
  for (const character of aliveCharacters(state)) {
    character.trust -= 5;
  }
  addBehaviorEvidenceMut(state, {
    actor: influencer,
    targets: [target],
    kind: EVIDENCE_KINDS.INCITE,
    severity: 2,
    eventId: "influencer_instigates",
    causeTags: ["doubt", "accusation"],
  });
  addNarrativeLogMut(state, {
    id: "event.influencer_instigates",
    eventId: "influencer_instigates",
    intent: "seed_doubt",
    actor: influencer,
    target,
    params: actorTargetParams(influencer, target),
    tags: ["social", "accusation", "doubt", phaseForTurn(state.boat.turn)],
  });
  return { actor: influencer, target };
}

function eventStowawayWitchHuntMut(state) {
  const stowaway = findAliveCharacter(state, "stowaway");
  if (!stowaway || averageStat(state, "fear") < 55) {
    return null;
  }

  const instigator = highestAlive(state, "influence");
  if (!instigator) {
    return null;
  }

  stowaway.fear += 20;
  stowaway.trust -= 10;
  stowaway.accusation_score += 6;
  addEnemyMut(instigator, stowaway);
  for (const character of aliveCharacters(state)) {
    character.morality -= 5;
  }
  addBehaviorEvidenceMut(state, {
    actor: instigator,
    targets: [stowaway],
    kind: EVIDENCE_KINDS.SCAPEGOAT,
    severity: 2,
    eventId: "stowaway_witch_hunt",
    causeTags: ["fear", "accusation"],
  });
  addNarrativeLogMut(state, {
    id: "event.stowaway_witch_hunt",
    eventId: "stowaway_witch_hunt",
    intent: "accuse",
    actor: instigator,
    target: stowaway,
    params: actorTargetParams(instigator, stowaway),
    tags: ["social", "accusation", "fear", phaseForTurn(state.boat.turn)],
  });
  return { actor: instigator, target: stowaway };
}

function eventVoluntarySacrificeMut(state) {
  if (aliveCount(state) < 5 || state.boat.stability > 35) {
    return null;
  }

  const candidates = aliveCharacters(state).filter(
    (character) => character.morality >= 80,
  );
  if (candidates.length === 0) {
    return null;
  }

  const target = highestFrom(candidates, "morality");
  target.health -= 20;
  for (const character of aliveCharacters(state)) {
    if (character.id !== target.id) {
      character.trust += 5;
      character.morality += 3;
    }
  }
  addBehaviorEvidenceMut(state, {
    actor: target,
    kind: EVIDENCE_KINDS.SACRIFICE,
    severity: 2,
    eventId: "voluntary_sacrifice",
    causeTags: ["care", "sacrifice"],
  });
  addNarrativeLogMut(state, {
    id: "event.voluntary_sacrifice",
    eventId: "voluntary_sacrifice",
    intent: "sacrifice",
    target,
    params: nameParams(target),
    tags: ["social", "sacrifice", phaseForTurn(state.boat.turn)],
  });
  return { target };
}

function eventBoatDamageMut(state) {
  if (state.boat.stability > 45 && state.boat.hull_damage < 22) {
    return null;
  }

  for (const character of aliveCharacters(state)) {
    character.health -= 8;
    character.fear += 10;
  }
  state.boat.stability -= 8;
  state.boat.hull_damage += 12;
  state.boat.water_ingress += 3;
  addNarrativeLogMut(state, {
    id: "event.boat_damage",
    eventId: "boat_damage",
    intent: "environment_pressure",
    tags: ["environment", "damage", phaseForTurn(state.boat.turn)],
  });
  return {};
}

function eventPanicOutburstMut(state) {
  const candidates = aliveCharacters(state).filter(
    (character) => character.fear >= 85,
  );
  if (candidates.length === 0) {
    return null;
  }

  const target = highestFrom(candidates, "fear");
  const victim = randomFromMut(state, aliveCharacters(state));
  target.trust -= 10;
  target.morality -= 10;
  if (victim) {
    victim.health -= 10;
  }
  addBehaviorEvidenceMut(state, {
    actor: target,
    targets: victim ? [victim] : [],
    kind: EVIDENCE_KINDS.ASSAULT,
    severity: 2,
    eventId: "panic_outburst",
    causeTags: ["fear", "violence"],
  });
  addNarrativeLogMut(state, {
    id: "event.panic_outburst",
    eventId: "panic_outburst",
    intent: "lash_out",
    actor: target,
    target: victim,
    params: victim ? actorTargetParams(target, victim) : nameParams(target),
    tags: ["social", "fear", "violence", phaseForTurn(state.boat.turn)],
  });
  return { actor: target, target: victim };
}

function eventSignalAttemptMut(state) {
  const actor = highestAlive(state, "influence");
  const partner = highestFrom(
    aliveCharacters(state).filter((character) => character.id !== actor?.id),
    "morality",
  );
  if (!actor || !partner) return null;
  const gain = 6 + Math.floor(averageStat(state, "trust") / 25);
  state.boat.rescue_chance = Math.min(100, state.boat.rescue_chance + gain);
  state.boat.signal_attempts = Number(state.boat.signal_attempts || 0) + 1;
  state.boat.despair = Math.max(0, state.boat.despair - 1);
  addAllianceMut(actor, partner);
  addBehaviorEvidenceMut(state, {
    actor,
    targets: [partner],
    kind: EVIDENCE_KINDS.COORDINATE,
    severity: 2,
    eventId: "signal_attempt",
    causeTags: ["signal", "order", "cooperation"],
  });
  addBehaviorEvidenceMut(state, {
    actor: partner,
    targets: [actor],
    kind: EVIDENCE_KINDS.COOPERATE,
    severity: 1,
    eventId: "signal_attempt",
    causeTags: ["signal", "care", "cooperation"],
  });
  addLogMut(state, "event.signal_attempt", {
    actor_key: actor.name_key,
    target_key: partner.name_key,
    gain,
  });
  return { actor, target: partner };
}

function eventRescueSignalMut(state) {
  state.boat.rescue_signal_seen = true;
  state.boat.chapter_finished = true;
  state.boat.end_reason = "rescue";
  addNarrativeLogMut(state, {
    id: "event.rescue_signal",
    eventId: "rescue_signal",
    intent: "hope",
    tags: ["environment", "hope", phaseForTurn(state.boat.turn)],
  });
  return {};
}

function eventSilentTurnMut(state) {
  for (const character of aliveCharacters(state)) {
    character.fear += 2;
  }
  addNarrativeLogMut(state, {
    id: "event.silent_turn",
    eventId: "silent_turn",
    intent: "silence",
    tags: ["social", "silence", phaseForTurn(state.boat.turn)],
  });
  return {};
}

function eventSharedWatchMut(state) {
  const actor = highestAlive(state, "morality");
  const target = lowestFrom(
    aliveCharacters(state).filter((character) => character.id !== actor?.id),
    "fear",
  );
  if (!actor || !target) return {};
  actor.trust += 1;
  target.trust += 1;
  state.boat.stability += 1;
  state.boat.rescue_chance += 1;
  addBehaviorEvidenceMut(state, {
    actor,
    targets: [target],
    kind: EVIDENCE_KINDS.COOPERATE,
    severity: 1,
    eventId: "shared_watch",
    causeTags: ["care", "watch", "cooperation"],
  });
  addLogMut(state, "event.shared_watch", {
    actor_key: actor.name_key,
    target_key: target.name_key,
  });
  return { actor, target };
}

function eventLeakSpreadsMut(state) {
  state.boat.water_ingress += 1;
  state.boat.despair += 1;
  for (const character of aliveCharacters(state)) {
    character.fear += 4;
    if (character.health <= 60) {
      character.health -= 2;
    }
  }
  const responder = highestFrom(
    aliveCharacters(state),
    "morality",
  );
  const repairChance = responder
    ? clamp(
        0.15 +
          Number(responder.disposition?.nerve || 0) * 0.003 +
          Number(responder.disposition?.empathy || 0) * 0.002,
        0.15,
        0.7,
      )
    : 0;
  if (responder && randomFloatMut(state) < repairChance) {
    state.boat.water_ingress = Math.max(0, state.boat.water_ingress - 2);
    state.boat.hull_damage = Math.max(0, state.boat.hull_damage - 6);
    state.boat.despair = Math.max(0, state.boat.despair - 2);
    state.boat.stability += 4;
    state.boat.rescue_chance += 5;
    state.boat.repair_progress = Number(state.boat.repair_progress || 0) + 2;
    addBehaviorEvidenceMut(state, {
      actor: responder,
      kind: EVIDENCE_KINDS.REPAIR,
      severity: 2,
      eventId: "emergency_repair",
      causeTags: ["repair", "crisis"],
    });
    addNarrativeLogMut(state, {
      id: "event.emergency_repair",
      eventId: "emergency_repair",
      intent: "repair",
      actor: responder,
      params: nameParams(responder),
      tags: ["environment", "repair", phaseForTurn(state.boat.turn)],
    });
  }
  addNarrativeLogMut(state, {
    id: "event.leak_spreads",
    eventId: "leak_spreads",
    intent: "environment_pressure",
    tags: ["environment", "water", "damage", phaseForTurn(state.boat.turn)],
  });
  return {};
}

function eventSuppliesCrackHullMut(state) {
  state.boat.hull_damage += 8;
  state.boat.water_ingress += 1;
  state.boat.stability -= 5;
  state.boat.despair += 1;
  for (const character of aliveCharacters(state)) {
    character.fear += 3;
  }
  addNarrativeLogMut(state, {
    id: "event.supplies_crack_hull",
    eventId: "supplies_crack_hull",
    intent: "environment_pressure",
    tags: ["environment", "load", "damage", phaseForTurn(state.boat.turn)],
  });
  return {};
}

function eventPublicAccusationMut(state) {
  const target = highestTargetPressure(state, 8);
  const actor = highestFrom(
    aliveCharacters(state).filter((character) => character.id !== target?.id),
    "influence",
  );
  if (!actor || !target) return null;

  target.trust -= 10;
  target.fear += 8;
  target.accusation_score += 4;
  addEnemyMut(actor, target);
  for (const character of aliveCharacters(state)) {
    character.morality -= 2;
  }
  addBehaviorEvidenceMut(state, {
    actor,
    targets: [target],
    kind: EVIDENCE_KINDS.INCITE,
    severity: 1,
    eventId: "public_accusation",
    causeTags: ["accusation", "social"],
  });
  addNarrativeLogMut(state, {
    id: "event.public_accusation",
    eventId: "public_accusation",
    intent: "accuse",
    actor,
    target,
    params: actorTargetParams(actor, target),
    tags: ["social", "accusation", phaseForTurn(state.boat.turn)],
  });
  return { actor, target };
}

function eventSurvivalPactMut(state) {
  const pair = findAlliancePair(state);
  if (!pair) return null;
  const [actor, target] = pair;
  addAllianceMut(actor, target);
  actor.trust += 4;
  target.trust += 4;
  state.boat.rescue_chance += 2;
  state.boat.despair = Math.max(0, state.boat.despair - 1);

  const pressureTarget = highestFrom(
    aliveCharacters(state).filter(
      (character) => character.id !== actor.id && character.id !== target.id,
    ),
    "target_pressure",
  );
  if (pressureTarget) {
    pressureTarget.accusation_score += 4;
  }
  for (const participant of [actor, target]) {
    addBehaviorEvidenceMut(state, {
      actor: participant,
      targets: [participant.id === actor.id ? target : actor],
      kind: EVIDENCE_KINDS.COOPERATE,
      severity: 1,
      eventId: "survival_pact",
      causeTags: ["alliance", "reconciliation"],
    });
  }
  addNarrativeLogMut(state, {
    id: "event.survival_pact",
    eventId: "survival_pact",
    intent: "ally",
    actor,
    target,
    params: actorTargetParams(actor, target),
    tags: ["social", "alliance", phaseForTurn(state.boat.turn)],
  });
  return { actor, target };
}

function eventExileVoteMut(state) {
  const target = highestTargetPressure(state, 12);
  const actor = highestFrom(
    aliveCharacters(state).filter((character) => character.id !== target?.id),
    "influence",
  );
  if (!actor || !target) return null;

  const allianceCount = (target.alliances || []).filter((id) =>
    findAliveCharacter(state, id),
  ).length;
  const exileScore =
    target.target_pressure + actor.influence / 10 + survivalPressure(state) / 2;
  const defenseScore = target.trust / 8 + target.influence / 10 + allianceCount * 5;

  addEnemyMut(actor, target);
  addBehaviorEvidenceMut(state, {
    actor,
    targets: [target],
    kind: EVIDENCE_KINDS.SCAPEGOAT,
    severity: 2,
    eventId: "exile_vote",
    causeTags: ["exile", "accusation"],
  });
  if (exileScore > defenseScore) {
    target.alive = false;
    target.health = 0;
    target.death_reason = "exiled";
    state.boat.despair += 2;
    state.boat.load_pressure = calculateLoadPressure(state);
    addNarrativeLogMut(state, {
      id: "event.exile_vote",
      eventId: "exile_vote",
      intent: "exile",
      actor,
      target,
      params: actorTargetParams(actor, target),
      tags: ["social", "exile", phaseForTurn(state.boat.turn)],
    });
    addDeathLogMut(state, target);
  } else {
    target.trust -= 15;
    target.fear += 15;
    target.health -= 8;
    target.accusation_score += 5;
    state.boat.last_failed_exile_turn = state.boat.turn;
    addNarrativeLogMut(state, {
      id: "event.exile_resisted",
      eventId: "exile_resisted",
      intent: "resist",
      actor,
      target,
      params: actorTargetParams(actor, target),
      tags: ["social", "exile", "resisted", phaseForTurn(state.boat.turn)],
    });
  }
  return { actor, target };
}

function eventFailedExileViolentMut(state) {
  const actor = highestAlive(state, "influence");
  const target = highestTargetPressure(state, 8);
  if (!actor || !target || actor.id === target.id) return null;
  actor.health -= 8;
  target.health -= 12;
  actor.fear += 5;
  target.fear += 8;
  addEnemyMut(actor, target);
  const bystander = randomFromMut(
    state,
    aliveCharacters(state).filter(
      (character) => character.id !== actor.id && character.id !== target.id,
    ),
  );
  if (bystander) {
    bystander.health -= 5;
    bystander.fear += 6;
  }
  addBehaviorEvidenceMut(state, {
    actor,
    targets: [target],
    kind: EVIDENCE_KINDS.ASSAULT,
    severity: 2,
    eventId: "failed_exile_violent",
    causeTags: ["exile", "violence"],
  });
  addBehaviorEvidenceMut(state, {
    actor: target,
    targets: [actor],
    kind: EVIDENCE_KINDS.ASSAULT,
    severity: 1,
    eventId: "failed_exile_violent",
    causeTags: ["exile", "violence", "retaliation"],
  });
  addNarrativeLogMut(state, {
    id: "event.failed_exile_violent",
    eventId: "failed_exile_violent",
    intent: "violence",
    actor,
    target,
    params: actorTargetParams(actor, target),
    tags: ["social", "exile", "violence", phaseForTurn(state.boat.turn)],
  });
  return { actor, target };
}

function eventVoluntarySacrificeNewMut(state) {
  const candidates = aliveCharacters(state).filter(
    (character) => sacrificeWillingness(character) >= 52,
  );
  if (candidates.length === 0) return null;
  const target = weightedCharacterMut(state, candidates, (character) =>
    Math.max(
      1,
      sacrificeWillingness(character) -
        40 +
        Number(character.disposition?.empathy || character.morality || 0) / 8,
    ),
  );
  target.alive = false;
  target.health = 0;
  target.death_reason = "sacrifice";
  state.boat.despair = Math.max(0, state.boat.despair - 2);
  state.boat.load_pressure = calculateLoadPressure(state);
  for (const character of aliveCharacters(state)) {
    character.trust += 6;
    character.morality += 4;
    character.fear = Math.max(0, character.fear - 3);
  }
  addBehaviorEvidenceMut(state, {
    actor: target,
    kind: EVIDENCE_KINDS.SACRIFICE,
    severity: 3,
    eventId: "voluntary_sacrifice",
    causeTags: ["care", "sacrifice"],
  });
  addNarrativeLogMut(state, {
    id: "event.voluntary_sacrifice_new",
    eventId: "voluntary_sacrifice",
    intent: "sacrifice",
    target,
    params: { target_key: target.name_key },
    tags: ["social", "sacrifice", phaseForTurn(state.boat.turn)],
  });
  addDeathLogMut(state, target);
  return { target };
}

function sacrificeWillingness(character) {
  return Number(
    character?.hiddenTraits?.sacrificeWillingness ??
      (Number(character?.morality || 0) + 100 - Number(character?.fear || 0)) / 2,
  );
}

function weightedCharacterMut(state, characters, weightFor) {
  const weighted = characters.map((character) => ({
    character,
    weight: Math.max(0, Number(weightFor(character) || 0)),
  }));
  const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return randomFromMut(state, characters);
  let roll = randomFloatMut(state) * total;
  for (const entry of weighted) {
    roll -= entry.weight;
    if (roll <= 0) return entry.character;
  }
  return weighted.at(-1)?.character || null;
}

function recoverMinorPowerMut(state) {
  if (
    state.simulation?.mode === "realtime" &&
    Number(state.boat.turn || 0) % 2 !== 0
  ) {
    return;
  }
  state.boat.minor_power = Math.min(
    state.boat.minor_power + 1,
    state.boat.max_minor_power,
  );
}

function ensureCrisisFieldsMut(state) {
  state.boat.hull_damage = Number(state.boat.hull_damage || 0);
  state.boat.water_ingress = Number(state.boat.water_ingress || 0);
  state.boat.load_pressure = Number(
    state.boat.load_pressure || calculateLoadPressure(state),
  );
  state.boat.despair = Number(state.boat.despair || 0);
  state.boat.rescue_signal_seen = Boolean(state.boat.rescue_signal_seen);
  state.boat.water_usage = Number(state.boat.water_usage || 0);
  state.boat.food_usage = Number(state.boat.food_usage || 0);
  state.boat.ingress_pressure = Number(state.boat.ingress_pressure || 0);
  state.boat.repair_progress = Number(state.boat.repair_progress || 0);
  state.boat.signal_attempts = Number(state.boat.signal_attempts || 0);
  state.boat.event_history ||= [];
  state.boat.event_cooldowns ||= {};
  for (const character of state.characters) {
    character.alliances ||= [];
    character.enemies ||= [];
    character.accusation_score = Number(character.accusation_score || 0);
    character.target_pressure = Number(character.target_pressure || 0);
    character.death_reason ||= "";
  }
}

function calculateLoadPressure(state) {
  return aliveCount(state) * 4 + Number(state.boat.water || 0) + Number(state.boat.food || 0);
}

function survivalPressure(state) {
  return (
    Number(state.boat.despair || 0) +
    Number(state.boat.water_ingress || 0) * 2 +
    Number(state.boat.hull_damage || 0) / 10 +
    Math.max(0, aliveCount(state) - 4) * 3
  );
}

function recalculateSocialPressureMut(state) {
  ensureCrisisFieldsMut(state);
  state.boat.load_pressure = calculateLoadPressure(state);
  for (const character of state.characters) {
    const lowHealthPenalty = character.health <= 40 ? 6 : character.health <= 60 ? 3 : 0;
    const observedEvidence = (state.actionEvidence || []).filter(
      (evidence) =>
        evidence.actorId === character.id &&
        evidence.observed &&
        evidence.agency !== EVIDENCE_AGENCY.FORCED,
    );
    const observedHarm = observedEvidence
      .filter((evidence) => evidence.polarity === "harm")
      .reduce((sum, evidence) => sum + Number(evidence.severity || 0), 0);
    const observedCare = observedEvidence
      .filter((evidence) => evidence.polarity === "care")
      .reduce((sum, evidence) => sum + Number(evidence.severity || 0), 0);
    character.target_pressure = Math.round(
      clamp(
        character.fear / 10 +
          character.greed / 12 +
          observedHarm * 3 -
          observedCare +
          character.accusation_score -
          character.trust / 12 -
          character.influence / 14 -
          character.morality / 16 +
          lowHealthPenalty,
        0,
        40,
      ),
    );
  }
}

function decrementEventCooldownsMut(state) {
  ensureCrisisFieldsMut(state);
  for (const eventId of Object.keys(state.boat.event_cooldowns)) {
    state.boat.event_cooldowns[eventId] -= 1;
    if (state.boat.event_cooldowns[eventId] <= 0) {
      delete state.boat.event_cooldowns[eventId];
    }
  }
}

function isEventOnCooldown(state, eventId) {
  return Number(state.boat.event_cooldowns?.[eventId] || 0) > 0;
}

function recentEventCount(state, eventId, windowSize) {
  const fromTurn = state.boat.turn - windowSize;
  return (state.boat.event_history || []).filter(
    (entry) => entry.id === eventId && entry.turn >= fromTurn,
  ).length;
}

function registerEventMut(state, eventId, actor, target, cooldown = 0) {
  ensureCrisisFieldsMut(state);
  state.boat.event_history.push({
    turn: state.boat.turn,
    id: eventId,
    actor_id: actor?.id || null,
    target_id: target?.id || null,
  });
  if (state.boat.event_history.length > MAX_EVENT_HISTORY) {
    state.boat.event_history.splice(0, state.boat.event_history.length - MAX_EVENT_HISTORY);
  }
  if (cooldown > 0) {
    state.boat.event_cooldowns[eventId] = cooldown;
  }
}

function canRareRescueRun(state) {
  if (state.boat.turn < 12 || aliveCount(state) < 3) return false;
  if (state.boat.rescue_chance < 45) return false;
  if (state.boat.hull_damage > 70 || state.boat.water_ingress > 7) return false;
  if (averageStat(state, "trust") < 35) return false;
  return true;
}

function highestTargetPressure(state, minimum = 0) {
  const unprotected = aliveCharacters(state).filter(
    (character) =>
      Number(character.exile_protected_until_turn || 0) <
      Number(state.boat.turn || 0),
  );
  const target = highestFrom(
    unprotected.length > 0 ? unprotected : aliveCharacters(state),
    "target_pressure",
  );
  if (!target || target.target_pressure < minimum) return null;
  return target;
}

function findAlliancePair(state) {
  const alive = aliveCharacters(state);
  let bestPair = null;
  let bestScore = -Infinity;
  for (let i = 0; i < alive.length; i += 1) {
    for (let j = i + 1; j < alive.length; j += 1) {
      const left = alive[i];
      const right = alive[j];
      if ((left.alliances || []).includes(right.id)) continue;
      if ((left.enemies || []).includes(right.id) || (right.enemies || []).includes(left.id)) {
        continue;
      }
      if (left.trust < 45 || right.trust < 45) continue;
      const score = left.trust + right.trust - Math.abs(left.morality - right.morality);
      if (score > bestScore) {
        bestScore = score;
        bestPair = [left, right];
      }
    }
  }
  return bestPair;
}

function actorTargetParams(actor, target) {
  return {
    actor_key: actor?.name_key || actor?.name || "Unknown",
    target_key: target?.name_key || target?.name || "Unknown",
  };
}

function addBehaviorEvidenceMut(state, input) {
  if (!input.actor) return null;
  const causeTags = input.causeTags || [];
  const interventionIds = input.interventionIds || activeInfluenceIds(
    state,
    input.actor.id,
    causeTags,
  );
  const evidence = recordActionEvidenceMut(state, {
    actorId: input.actor.id,
    targetIds: (input.targets || []).map((target) => target?.id).filter(Boolean),
    kind: input.kind,
    polarity: input.polarity,
    severity: input.severity,
    agency:
      input.agency ||
      (interventionIds.length > 0
        ? EVIDENCE_AGENCY.INFLUENCED
        : EVIDENCE_AGENCY.AUTONOMOUS),
    observed: input.observed !== false,
    observerIds:
      input.observerIds ||
      aliveCharacters(state)
        .filter((character) => character.id !== input.actor.id)
        .map((character) => character.id),
    interventionIds,
    eventId: input.eventId,
    causeTags,
  });
  linkEvidenceToInterventionsMut(state, evidence);
  return evidence;
}

function highestAlive(state, statName) {
  return highestFrom(aliveCharacters(state), statName);
}

function lowestAlive(state, statName) {
  return lowestFrom(aliveCharacters(state), statName);
}

function findAliveCharacter(state, id) {
  return findAliveActor(state, id, "characters");
}

function averageStat(state, statName) {
  return averageActorStat(state, statName, "characters");
}

function nameParams(character) {
  return { name_key: character.name_key || character.name || "Unknown" };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
