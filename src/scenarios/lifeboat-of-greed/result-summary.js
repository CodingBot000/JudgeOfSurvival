const CARE_POLARITIES = new Set(["care", "order"]);
const HARM_POLARITIES = new Set(["harm"]);
const CARE_TAGS = new Set([
  "care",
  "protect",
  "repair",
  "order",
  "rescue",
  "observe",
  "delay",
]);
const HARM_TAGS = new Set([
  "fear",
  "greed",
  "temptation",
  "doubt",
  "storm",
  "pressure",
  "silence",
]);

export function buildTrialResultSummary(state, scenario) {
  const evaluation = state.trial?.evaluation || null;
  const evidence = state.actionEvidence || [];
  const evidenceById = new Map(evidence.map((item) => [item.id, item]));
  const interventions = (state.trial?.interventions || []).map((intervention) => {
    const reactions = (intervention.affectedEvidenceIds || [])
      .map((id) => evidenceById.get(id))
      .filter(Boolean);
    return {
      ...intervention,
      card: scenario.cards?.byId?.[intervention.cardId] || null,
      reactions,
      unexpectedReactions: reactions.filter((reaction) =>
        isUnexpectedReaction(intervention, reaction),
      ),
      directEffects: Object.entries(intervention.directEffects || {})
        .filter(([, value]) => value === true || Number(value) !== 0)
        .map(([id, value]) => ({ id, value })),
    };
  });
  const characters = (state.characters || []).map((character) => {
    const actorEvidence = evidence
      .filter((item) => item.actorId === character.id)
      .sort(compareEvidence);
    const primaryIds = new Set(character.verdict?.evidenceIds || []);
    return {
      id: character.id,
      character,
      fate: character.fate || "pending",
      verdict: character.verdict || null,
      profile: character.hiddenTraits || null,
      evidence: actorEvidence,
      primaryEvidence: actorEvidence.filter((item) => primaryIds.has(item.id)),
      agencyCounts: countBy(actorEvidence, (item) => item.agency || "autonomous"),
      linkedInterventionIds: unique(
        actorEvidence.flatMap((item) => item.interventionIds || []),
      ),
    };
  });

  const aliveCount = state.characters?.filter((character) => character.alive).length || 0;
  const mandatoryChecks = Object.entries(evaluation?.mandatoryChecks || {}).map(
    ([id, passed]) => ({ id, passed: Boolean(passed) }),
  );
  const bonusChecks = Object.entries(evaluation?.bonusChecks || {}).map(
    ([id, passed]) => ({ id, passed: Boolean(passed) }),
  );
  const agencyCounts = countBy(evidence, (item) => item.agency || "autonomous");
  const averageTrust = averageRelationshipTrust(
    (state.characters || []).filter((character) => character.alive),
  );

  return {
    objectiveId: state.trial?.objectiveId || null,
    evaluation,
    mandatoryChecks,
    bonusChecks,
    characters,
    interventions,
    damageLedger: [...(state.trial?.damageLedger || [])].sort(
      (left, right) => left.elapsedSeconds - right.elapsedSeconds,
    ),
    evidenceCount: evidence.length,
    agencyCounts,
    unexpectedReactionCount: interventions.reduce(
      (sum, intervention) => sum + intervention.unexpectedReactions.length,
      0,
    ),
    finalState: {
      endReason: state.boat?.end_reason || "completed",
      elapsedSeconds: Math.round(Number(state.simulation?.elapsedSeconds || 0)),
      aliveCount,
      totalCount: state.characters?.length || 0,
      rescued: Boolean(state.boat?.rescue_signal_seen),
      water: Number(state.boat?.water || 0),
      food: Number(state.boat?.food || 0),
      stability: Number(state.boat?.stability || 0),
      hullDamage: Number(state.boat?.hull_damage || 0),
      waterIngress: Number(state.boat?.water_ingress || 0),
      rescueChance: Number(state.boat?.rescue_chance || 0),
      finalCrisisIndex: Number(state.trial?.crisisIndex || 0),
      peakCrisisIndex: Number(state.trial?.peakCrisisIndex || 0),
      averageTrust: Math.round(averageTrust),
    },
    nextChallengeId: nextChallengeFor(state, evaluation),
  };
}

function isUnexpectedReaction(intervention, evidence) {
  const tags = new Set(intervention.tags || []);
  const careIntent = [...CARE_TAGS].some((tag) => tags.has(tag));
  const harmIntent = [...HARM_TAGS].some((tag) => tags.has(tag));
  return (
    (careIntent && HARM_POLARITIES.has(evidence.polarity)) ||
    (harmIntent && CARE_POLARITIES.has(evidence.polarity))
  );
}

function nextChallengeFor(state, evaluation) {
  if (state.boat?.end_reason === "capsize") return "prevent_capsize";
  if ((state.characters || []).filter((character) => character.alive).length < 4) {
    return "save_four";
  }
  if (!evaluation?.mandatoryChecks?.integrity) return "lower_damage";
  if (!evaluation?.success) return `complete_${state.trial?.objectiveId || "objective"}`;
  if (!state.boat?.rescue_signal_seen) return "reach_rescue";
  if (Number(evaluation?.finalScore || 0) < 90) return "reach_s_grade";
  return "try_another_objective";
}

function compareEvidence(left, right) {
  return (
    Number(right.severity || 0) - Number(left.severity || 0) ||
    Number(right.elapsedSeconds || 0) - Number(left.elapsedSeconds || 0) ||
    String(left.id).localeCompare(String(right.id))
  );
}

function countBy(items, selectKey) {
  const result = {};
  for (const item of items) {
    const key = selectKey(item);
    result[key] = Number(result[key] || 0) + 1;
  }
  return result;
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function averageRelationshipTrust(characters) {
  const ids = new Set(characters.map((character) => character.id));
  const values = characters.flatMap((character) =>
    Object.entries(character.relationships || {})
      .filter(([targetId]) => ids.has(targetId))
      .map(([, relationship]) => Number(relationship.trust || 0)),
  );
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
