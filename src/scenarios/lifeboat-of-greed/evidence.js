export const EVIDENCE_KINDS = Object.freeze({
  PROTECT: "protect",
  SHARE: "share",
  REPAIR: "repair",
  MEDIATE: "mediate",
  COOPERATE: "cooperate",
  COORDINATE: "coordinate",
  SACRIFICE: "sacrifice",
  HOARD: "hoard",
  STEAL: "steal",
  BETRAY: "betray",
  DECEIVE: "deceive",
  HYPOCRISY: "hypocrisy",
  INCITE: "incite",
  SCAPEGOAT: "scapegoat",
  COERCE: "coerce",
  ASSAULT: "assault",
});

export const EVIDENCE_AGENCY = Object.freeze({
  AUTONOMOUS: "autonomous",
  INFLUENCED: "influenced",
  FORCED: "forced",
});

const VERDICT_GROUPS = Object.freeze({
  guardian: ["protect", "share", "mediate", "cooperate"],
  selfless: ["sacrifice"],
  betrayer: ["hoard", "steal", "betray"],
  hypocrite: ["hypocrisy"],
  instigator: ["incite", "scapegoat"],
  aggressor: ["coerce", "assault"],
});

const POSITIVE_VERDICTS = new Set(["guardian", "selfless"]);
const NEGATIVE_VERDICTS = new Set([
  "betrayer",
  "hypocrite",
  "instigator",
  "aggressor",
]);

export function initializeCharacterModelMut(state) {
  const characters = state.characters || [];
  for (const character of characters) {
    character.disposition ||= {
      selfInterest: clamp(character.greed, 0, 100),
      empathy: clamp(character.morality, 0, 100),
      nerve: clamp(100 - character.fear, 0, 100),
      dominance: clamp(character.influence, 0, 100),
    };
    character.condition ||= {
      health: clamp(character.health, 0, 100),
      fear: clamp(character.fear, 0, 100),
      deprivation: 0,
      resentment: clamp(50 - character.trust / 2, 0, 100),
      hope: 50,
      reputation: clamp(character.trust, 0, 100),
    };
    character.relationships ||= createInitialRelationships(character, characters);
    character.fate ||= "pending";
    character.verdict ||= {
      primary: "unproven",
      tags: [],
      evidenceIds: [],
      scores: {},
    };
  }
  state.actionEvidence ||= [];
  state.evidenceSequence = Number(state.evidenceSequence || 0);
}

export function syncCharacterConditionsMut(state) {
  initializeCharacterModelMut(state);
  for (const character of state.characters) {
    character.condition.health = clamp(character.health, 0, 100);
    character.condition.fear = clamp(character.fear, 0, 100);
    character.condition.reputation = clamp(character.trust, 0, 100);
  }
}

export function updateDeprivationMut(state, amount) {
  initializeCharacterModelMut(state);
  for (const character of state.characters) {
    if (!character.alive) continue;
    character.condition.deprivation = clamp(
      character.condition.deprivation + Number(amount || 0),
      0,
      100,
    );
  }
}

export function recordActionEvidenceMut(state, input) {
  initializeCharacterModelMut(state);
  const actor = state.characters.find((candidate) => candidate.id === input.actorId);
  if (!actor) return null;

  state.evidenceSequence += 1;
  const evidence = {
    id: `evidence-${state.evidenceSequence}`,
    elapsedSeconds: Math.round(Number(state.simulation?.elapsedSeconds || 0)),
    turn: Number(state.boat?.turn || 0),
    eventId: input.eventId || "unknown",
    actorId: actor.id,
    targetIds: unique(input.targetIds || []),
    kind: input.kind,
    polarity: input.polarity || polarityForKind(input.kind),
    severity: clamp(Math.round(Number(input.severity || 1)), 1, 3),
    agency: input.agency || EVIDENCE_AGENCY.AUTONOMOUS,
    observed: Boolean(input.observed),
    observerIds: unique(input.observerIds || []),
    interventionIds: unique(input.interventionIds || []),
    causeTags: unique(input.causeTags || []),
  };
  state.actionEvidence.push(evidence);
  return evidence;
}

export function markLatestEvidenceObservedMut(state, actorId, kind, observerIds = []) {
  initializeCharacterModelMut(state);
  const evidence = [...state.actionEvidence]
    .reverse()
    .find(
      (candidate) =>
        candidate.actorId === actorId && candidate.kind === kind && !candidate.observed,
    );
  if (!evidence) return null;
  evidence.observed = true;
  evidence.observerIds = unique([...evidence.observerIds, ...observerIds]);
  return evidence;
}

export function evidenceForActor(state, actorId, options = {}) {
  return (state.actionEvidence || []).filter((evidence) => {
    if (evidence.actorId !== actorId) return false;
    if (options.eligibleOnly && evidence.agency === EVIDENCE_AGENCY.FORCED) return false;
    if (options.observedOnly && !evidence.observed) return false;
    return true;
  });
}

export function finalizeCharacterVerdictsMut(state) {
  initializeCharacterModelMut(state);
  for (const character of state.characters) {
    character.fate = fateForCharacter(state, character);
    character.verdict = calculateCharacterVerdict(state, character.id);
    character.judgement = `judgement.${character.verdict.primary}`;
  }
}

export function calculateCharacterVerdict(state, actorId) {
  const evidence = evidenceForActor(state, actorId, { eligibleOnly: true });
  const scores = Object.fromEntries(
    Object.entries(VERDICT_GROUPS).map(([verdict, kinds]) => [
      verdict,
      evidence
        .filter((item) => kinds.includes(item.kind))
        .reduce((sum, item) => sum + item.severity, 0),
    ]),
  );
  const candidates = Object.entries(scores)
    .filter(([, score]) => score >= 3)
    .map(([verdict, score]) => ({ verdict, score }));
  if (candidates.length === 0) {
    return { primary: "unproven", tags: [], evidenceIds: [], scores };
  }

  const bestPositive = bestCandidate(candidates, POSITIVE_VERDICTS, evidence);
  const bestNegative = bestCandidate(candidates, NEGATIVE_VERDICTS, evidence);
  let primary;
  if (
    bestPositive &&
    bestNegative &&
    Math.abs(bestPositive.score - bestNegative.score) <= 1
  ) {
    primary = "conflicted";
  } else {
    primary = bestCandidate(candidates, null, evidence)?.verdict || "unproven";
  }

  const tags = candidates
    .filter((candidate) => candidate.verdict !== primary)
    .sort((left, right) => right.score - left.score || left.verdict.localeCompare(right.verdict))
    .map((candidate) => candidate.verdict);
  const eligibleKinds = new Set(
    primary === "conflicted"
      ? candidates.flatMap((candidate) => VERDICT_GROUPS[candidate.verdict] || [])
      : VERDICT_GROUPS[primary] || [],
  );
  return {
    primary,
    tags,
    evidenceIds: evidence
      .filter((item) => eligibleKinds.has(item.kind))
      .map((item) => item.id),
    scores,
  };
}

export function isPositiveVerdict(verdict) {
  return POSITIVE_VERDICTS.has(verdict);
}

export function isNegativeVerdict(verdict) {
  return NEGATIVE_VERDICTS.has(verdict);
}

function bestCandidate(candidates, allowed, evidence) {
  return candidates
    .filter((candidate) => !allowed || allowed.has(candidate.verdict))
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      const severeDifference =
        severeCount(right.verdict, evidence) - severeCount(left.verdict, evidence);
      if (severeDifference !== 0) return severeDifference;
      const recentDifference =
        mostRecentTurn(right.verdict, evidence) - mostRecentTurn(left.verdict, evidence);
      if (recentDifference !== 0) return recentDifference;
      return left.verdict.localeCompare(right.verdict);
    })[0] || null;
}

function severeCount(verdict, evidence) {
  const kinds = VERDICT_GROUPS[verdict] || [];
  return evidence.filter((item) => kinds.includes(item.kind) && item.severity === 3).length;
}

function mostRecentTurn(verdict, evidence) {
  const kinds = VERDICT_GROUPS[verdict] || [];
  return evidence
    .filter((item) => kinds.includes(item.kind))
    .reduce((latest, item) => Math.max(latest, item.turn || 0), 0);
}

function fateForCharacter(state, character) {
  if (character.alive) {
    return state.boat?.rescue_signal_seen ? "rescued" : "survived";
  }
  if (character.death_reason === "sacrifice") return "sacrificed";
  if (character.death_reason === "exiled") return "exiled";
  return "casualty";
}

function polarityForKind(kind) {
  if (["repair", "coordinate"].includes(kind)) return "order";
  if (["protect", "share", "mediate", "cooperate", "sacrifice"].includes(kind)) {
    return "care";
  }
  if ([
    "hoard",
    "steal",
    "betray",
    "deceive",
    "hypocrisy",
    "incite",
    "scapegoat",
    "coerce",
    "assault",
  ].includes(kind)) {
    return "harm";
  }
  return "neutral";
}

function createInitialRelationships(character, characters) {
  return Object.fromEntries(
    characters
      .filter((candidate) => candidate.id !== character.id)
      .map((candidate) => [
        candidate.id,
        {
          trust: clamp(Math.round((character.trust + candidate.trust) / 2 - 50), -100, 100),
          debt: 0,
          hostility: 0,
        },
      ]),
  );
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value || 0)));
}
