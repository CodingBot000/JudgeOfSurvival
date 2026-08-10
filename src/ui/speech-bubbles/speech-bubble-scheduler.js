export const SPEECH_BUBBLE_DURATION_MS = 4000;
export const SPEECH_BUBBLE_CHARACTER_COOLDOWN_MS = 3000;
export const SPEECH_BUBBLE_MAX_ACTIVE = 2;
export const SPEECH_BUBBLE_AMBIENT_INTERVAL_MS = 9000;

export function createSpeechBubbleState() {
  return {
    activeCount: 0,
    items: [],
    lastSpokenAtByCharacter: {},
    recentLineIds: [],
    lastReactionKey: "",
    recentReactionKeys: [],
    lastAmbientAtMs: 0,
  };
}

export function advanceSpeechBubbles({
  state,
  game,
  scenario,
  nowMs,
  anchors,
  visibleCharacterIds,
  blocked = false,
  force = false,
  seedSalt = "",
}) {
  const current = expireSpeechBubbles(state || createSpeechBubbleState(), nowMs);

  if (blocked || current.activeCount >= SPEECH_BUBBLE_MAX_ACTIVE || !game || !scenario?.dialogue) {
    return current;
  }

  const signals = scenario.rules?.deriveDialogueSignals
    ? scenario.rules.deriveDialogueSignals(game)
    : scenario.dialogueSignals?.deriveDialogueSignals?.(game);
  const dialogueSignals = signals || scenario.dialogue.deriveDialogueSignals?.(game);
  const globalSignals = dialogueSignals?.global || {};
  const focus = deriveSpeechFocus(game);
  const hasNewReaction = Boolean(
    focus?.key && focus.key !== current.lastReactionKey,
  );

  if (!force && globalSignals.shouldSurfaceDialogue === false) {
    return current;
  }
  if (
    !force &&
    !hasNewReaction &&
    nowMs - Number(current.lastAmbientAtMs || 0) < SPEECH_BUBBLE_AMBIENT_INTERVAL_MS
  ) {
    return current;
  }

  const visibleSet = new Set(visibleCharacterIds || []);
  const visibleAlive = (game.characters || []).filter(
    (character) =>
      character.alive &&
      visibleSet.has(character.id) &&
      anchors?.[character.id],
  );

  if (visibleAlive.length === 0) {
    return current;
  }

  const focusedSpeaker = focus?.speakerId
    ? visibleAlive.find((character) => character.id === focus.speakerId)
    : null;
  if (
    focusedSpeaker &&
    (!canCharacterSpeak(focusedSpeaker, current, nowMs) ||
      !canPlaceBubble(focusedSpeaker, current, anchors))
  ) {
    return current;
  }
  const preferred = focusedSpeaker || pickPreferredSpeaker(
    visibleAlive,
    dialogueSignals,
    game,
    nowMs,
    seedSalt,
    focus,
  );
  const speaker = canCharacterSpeak(preferred, current, nowMs) &&
    canPlaceBubble(preferred, current, anchors)
    ? preferred
    : pickAlternateSpeaker(
      visibleAlive,
      preferred?.id,
      current,
      dialogueSignals,
      nowMs,
      anchors,
      focus,
    );

  if (!speaker) {
    return current;
  }

  const recentLineIds = current.recentLineIds || [];
  const selectedLine = scenario.dialogue.selectDialogueLine({
    state: game,
    character: speaker,
    language: game.language,
    signals: dialogueSignals,
    recentLineIds,
    preferredSetKeys: focus?.setKeys || [],
    seedSalt: `${seedSalt}:${nowMs}:${current.items.length}`,
  });

  if (!selectedLine) {
    return current;
  }

  const item = {
    id: `speech-${Math.round(nowMs)}-${speaker.id}-${selectedLine.id}`,
    characterId: speaker.id,
    lineId: selectedLine.id,
    text: selectedLine.text,
    anchor: normalizeAnchor(anchors[speaker.id]),
    startedAtMs: nowMs,
    expiresAtMs: nowMs + SPEECH_BUBBLE_DURATION_MS,
    kind: hasNewReaction ? "reaction" : "ambient",
    eventId: hasNewReaction ? focus.eventId : "",
    reactionKey: hasNewReaction ? focus.key : "",
  };

  const items = [...current.items, item].slice(-SPEECH_BUBBLE_MAX_ACTIVE);
  return {
    ...current,
    activeCount: items.length,
    items,
    lastSpokenAtByCharacter: {
      ...current.lastSpokenAtByCharacter,
      [speaker.id]: nowMs,
    },
    recentLineIds: [selectedLine.id, ...recentLineIds.filter((id) => id !== selectedLine.id)].slice(0, 18),
    lastReactionKey: hasNewReaction ? focus.key : current.lastReactionKey,
    recentReactionKeys: hasNewReaction
      ? [focus.key, ...(current.recentReactionKeys || []).filter((key) => key !== focus.key)].slice(0, 12)
      : current.recentReactionKeys || [],
    lastAmbientAtMs: nowMs,
  };
}

export function expireSpeechBubbles(state, nowMs) {
  const current = state || createSpeechBubbleState();
  const items = (current.items || []).filter((item) => item.expiresAtMs > nowMs);
  return {
    ...current,
    activeCount: items.length,
    items,
  };
}

export function summarizeSpeechBubbles(state, nowMs = 0) {
  const current = state || createSpeechBubbleState();
  return {
    active_count: current.activeCount || 0,
    items: (current.items || []).map((item) => ({
      characterId: item.characterId,
      lineId: item.lineId,
      text: item.text,
      kind: item.kind || "ambient",
      eventId: item.eventId || "",
      remaining_ms: nowMs ? Math.max(0, Math.round(item.expiresAtMs - nowMs)) : null,
    })),
    last_reaction_key: current.lastReactionKey || "",
  };
}

function pickPreferredSpeaker(characters, signals, game, nowMs, seedSalt, focus) {
  const weighted = characters.map((character, index) => ({
    value: character,
    weight: speakerWeight(character, signals, index, focus),
  }));
  return scenarioWeightedPick(weighted, `${game.rngSeed}:${game.simulation?.blockIndex || 0}`, `${seedSalt}:${nowMs}`);
}

function pickAlternateSpeaker(characters, rejectedCharacterId, state, signals, nowMs, anchors, focus) {
  return characters
    .filter(
      (character) =>
        character.id !== rejectedCharacterId &&
        canCharacterSpeak(character, state, nowMs) &&
        canPlaceBubble(character, state, anchors),
    )
    .sort((a, b) => speakerWeight(b, signals, 0, focus) - speakerWeight(a, signals, 0, focus))[0] || null;
}

function canPlaceBubble(character, state, anchors) {
  const anchor = anchors?.[character?.id];
  if (!anchor) {
    return false;
  }
  return !(state.items || []).some((item) => {
    const existing = item.anchor || {};
    return (
      Math.abs(Number(anchor.left || 0) - Number(existing.left || 0)) < 18 &&
      Math.abs(Number(anchor.top || 0) - Number(existing.top || 0)) < 22
    );
  });
}

function canCharacterSpeak(character, state, nowMs) {
  if (!character) {
    return false;
  }
  const lastSpokenAt = state.lastSpokenAtByCharacter?.[character.id];
  return (
    typeof lastSpokenAt !== "number" ||
    nowMs - lastSpokenAt >= SPEECH_BUBBLE_CHARACTER_COOLDOWN_MS
  );
}

function speakerWeight(character, signals, index, focus) {
  const urgency = signals?.characters?.[character.id]?.urgency || 0;
  const involved = focus?.involvedIds?.includes(character.id) ? 18 : 0;
  return 8 + urgency / 18 + (index % 3) + involved;
}

export function deriveSpeechFocus(game) {
  if (!game) return null;
  const candidates = [];
  const narrativeEntry = [...(game.logs || [])]
    .reverse()
    .find((entry) =>
      entry?.type === "narrative" &&
      !["judgement_result", "silent_turn"].includes(entry.eventId),
    );
  if (narrativeEntry) {
    candidates.push({
      key: `narrative:${narrativeEntry.variantSeed || narrativeEntry.id}`,
      eventId: narrativeEntry.eventId,
      elapsedSeconds: entryElapsed(narrativeEntry),
      priority: 3,
      speakerId: livingId(game, narrativeEntry.actorId) || livingId(game, narrativeEntry.targetId),
      involvedIds: [narrativeEntry.actorId, narrativeEntry.targetId].filter(Boolean),
      setKeys: reactionSetKeys(narrativeEntry.eventId, narrativeEntry.tags),
    });
  }

  const evidence = game.actionEvidence?.at(-1);
  if (evidence) {
    candidates.push({
      key: `evidence:${evidence.id}`,
      eventId: evidence.eventId,
      elapsedSeconds: Number(evidence.elapsedSeconds || 0),
      priority: 2,
      speakerId: livingId(game, evidence.actorId),
      involvedIds: [evidence.actorId, ...(evidence.targetIds || [])].filter(Boolean),
      setKeys: reactionSetKeys(evidence.eventId, evidence.causeTags),
    });
  }

  const intervention = game.trial?.interventions?.at(-1);
  if (intervention) {
    candidates.push({
      key: `intervention:${intervention.id}`,
      eventId: intervention.cardId,
      elapsedSeconds: Number(intervention.elapsedSeconds || 0),
      priority: 1,
      speakerId: (intervention.targetIds || []).map((id) => livingId(game, id)).find(Boolean) || null,
      involvedIds: [...(intervention.targetIds || [])],
      setKeys: reactionSetKeys(intervention.cardId, intervention.tags),
    });
  }

  return candidates.sort(
    (left, right) =>
      right.elapsedSeconds - left.elapsedSeconds || right.priority - left.priority,
  )[0] || null;
}

function entryElapsed(entry) {
  return Number(entry.elapsedSeconds ?? Number(entry.turn || 0) * 30);
}

function livingId(game, characterId) {
  if (!characterId) return null;
  return game.characters?.find(
    (character) => character.id === characterId && character.alive,
  )?.id || null;
}

function reactionSetKeys(eventId, tags = []) {
  const values = new Set([eventId, ...(tags || [])]);
  if ([...values].some((value) => ["power_storm", "boat_damage", "leak_spreads", "supplies_crack_hull", "capsize", "emergency_repair", "repair", "damage"].includes(value))) {
    return ["boat_breaking"];
  }
  if ([...values].some((value) => ["rescue_signal", "signal_attempt", "hope"].includes(value))) {
    return ["hope_rescue"];
  }
  if ([...values].some((value) => ["death", "voluntary_sacrifice", "sacrifice"].includes(value))) {
    return ["moral_grief", "collapse_phase"];
  }
  if ([...values].some((value) => ["rumor_spread", "rumor_refuted", "exile_vote", "exile_resisted", "public_accusation", "doubt", "rumor", "exile"].includes(value))) {
    return ["distrust_group", "hostile_relationship"];
  }
  if ([...values].some((value) => ["hidden_food_hidden", "hidden_food_shared", "hidden_food_refused", "card_hidden_food", "food", "temptation"].includes(value))) {
    return ["food_low", "hidden_resource_secret"];
  }
  if ([...values].some((value) => ["minor_whisper_fear", "panic_outburst", "fear", "violence"].includes(value))) {
    return ["panic_personal"];
  }
  if ([...values].some((value) => ["minor_nudge_greed", "greed"].includes(value))) {
    return ["selfish_calculation"];
  }
  return [];
}

function normalizeAnchor(anchor) {
  const left = clamp(Number(anchor?.left || 50), 13, 87);
  const top = clamp(Number(anchor?.top || 50), 18, 82);
  return { left, top };
}

function scenarioWeightedPick(weightedItems, seed, salt) {
  const candidates = weightedItems.filter((item) => item.weight > 0);
  const totalWeight = candidates.reduce((sum, item) => sum + item.weight, 0);
  let cursor = seededNumber(`${seed}:${salt}`) * totalWeight;
  for (const item of candidates) {
    cursor -= item.weight;
    if (cursor <= 0) {
      return item.value;
    }
  }
  return candidates.at(-1)?.value || null;
}

function seededNumber(value) {
  let hash = 2166136261;
  const source = String(value);
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash << 13;
  hash ^= hash >>> 17;
  hash ^= hash << 5;
  return (hash >>> 0) / 4294967296;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
