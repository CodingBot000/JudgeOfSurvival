import {
  EVIDENCE_AGENCY,
  isNegativeVerdict,
  isPositiveVerdict,
} from "./evidence.js";

export const TRIAL_OBJECTIVES = Object.freeze([
  {
    id: "reveal_greed",
    titleKey: "objective.reveal_greed.title",
    descriptionKey: "objective.reveal_greed.description",
    requirementKey: "objective.reveal_greed.requirement",
    bonusKey: "objective.reveal_greed.bonus",
    integrityLimit: 30,
    tone: "greed",
  },
  {
    id: "prove_humanity",
    titleKey: "objective.prove_humanity.title",
    descriptionKey: "objective.prove_humanity.description",
    requirementKey: "objective.prove_humanity.requirement",
    bonusKey: "objective.prove_humanity.bonus",
    integrityLimit: 15,
    tone: "humanity",
  },
  {
    id: "preserve_order",
    titleKey: "objective.preserve_order.title",
    descriptionKey: "objective.preserve_order.description",
    requirementKey: "objective.preserve_order.requirement",
    bonusKey: "objective.preserve_order.bonus",
    integrityLimit: 20,
    tone: "order",
  },
]);

export const TRIAL_OBJECTIVE_BY_ID = Object.fromEntries(
  TRIAL_OBJECTIVES.map((objective) => [objective.id, objective]),
);

const GREED_KINDS = new Set(["hoard", "steal", "betray", "hypocrisy"]);
const CARE_KINDS = new Set(["protect", "share", "mediate", "cooperate", "sacrifice"]);
const ORDER_KINDS = new Set(["repair", "coordinate", "mediate", "cooperate", "share"]);

export function createTrialState(objectiveId = null) {
  return {
    objectiveId: TRIAL_OBJECTIVE_BY_ID[objectiveId] ? objectiveId : null,
    status: TRIAL_OBJECTIVE_BY_ID[objectiveId] ? "active" : "unselected",
    startedAtSeconds: 0,
    crisisIndex: 0,
    peakCrisisIndex: 0,
    criticalStartedAtSeconds: null,
    trialDamage: 0,
    damageLedger: [],
    interventions: [],
    activeInfluences: [],
    pendingChoices: [],
    evaluation: null,
  };
}

export function ensureTrialStateMut(state) {
  state.trial = {
    ...createTrialState(state.trial?.objectiveId),
    ...(state.trial || {}),
  };
  state.trial.damageLedger ||= [];
  state.trial.interventions ||= [];
  state.trial.activeInfluences ||= [];
  state.trial.pendingChoices ||= [];
  state.trial.crisisIndex = calculateCrisisIndex(state);
  state.trial.peakCrisisIndex = Math.max(
    Number(state.trial.peakCrisisIndex || 0),
    state.trial.crisisIndex,
  );
  if (
    state.trial.criticalStartedAtSeconds == null &&
    state.trial.crisisIndex >= 60
  ) {
    state.trial.criticalStartedAtSeconds = Math.round(
      Number(state.simulation?.elapsedSeconds || 0),
    );
  }
  return state.trial;
}

export function selectTrialObjectiveMut(state, objectiveId) {
  if (!TRIAL_OBJECTIVE_BY_ID[objectiveId]) return false;
  ensureTrialStateMut(state);
  if (state.trial.status !== "unselected" && state.trial.objectiveId !== objectiveId) {
    return false;
  }
  state.trial.objectiveId = objectiveId;
  state.trial.status = "active";
  state.trial.startedAtSeconds = Number(state.simulation?.elapsedSeconds || 0);
  return true;
}

export function isTrialActive(state) {
  return Boolean(state.trial?.status === "active" && state.trial?.objectiveId);
}

export function calculateCrisisIndex(state) {
  const boat = state.boat || {};
  const resourceStress =
    Math.max(0, 3 - Number(boat.water || 0)) * 8 +
    Math.max(0, 2 - Number(boat.food || 0)) * 8;
  return clamp(
    Math.round(
      Number(boat.despair || 0) * 5 +
        Number(boat.water_ingress || 0) * 7 +
        Number(boat.hull_damage || 0) * 0.45 +
        Math.max(0, 50 - Number(boat.stability || 0)) * 0.35 +
        resourceStress,
    ),
    0,
    100,
  );
}

export function addTrialDamageMut(state, input) {
  ensureTrialStateMut(state);
  const points = Math.max(0, Math.round(Number(input.points || 0)));
  if (points <= 0) return null;
  const entry = {
    id: `damage-${state.trial.damageLedger.length + 1}`,
    elapsedSeconds: Math.round(Number(state.simulation?.elapsedSeconds || 0)),
    reason: input.reason || "intervention",
    points,
    cardId: input.cardId || null,
    characterId: input.characterId || null,
  };
  state.trial.damageLedger.push(entry);
  state.trial.trialDamage = clamp(
    state.trial.damageLedger.reduce((sum, item) => sum + item.points, 0),
    0,
    100,
  );
  return entry;
}

export function registerInterventionMut(state, input) {
  ensureTrialStateMut(state);
  const intervention = {
    id: `intervention-${state.trial.interventions.length + 1}`,
    cardId: input.cardId,
    elapsedSeconds: Math.round(Number(state.simulation?.elapsedSeconds || 0)),
    turn: Number(state.boat?.turn || 0),
    targetIds: unique(input.targetIds || []),
    directEffects: input.directEffects || {},
    integrityCost: Math.max(0, Number(input.integrityCost || 0)),
    tags: unique(input.tags || []),
    affectedEvidenceIds: [],
  };
  state.trial.interventions.push(intervention);
  addTrialDamageMut(state, {
    reason: "card_integrity",
    points: intervention.integrityCost,
    cardId: intervention.cardId,
  });
  const durationTurns = Math.max(1, Number(input.durationTurns || 3));
  state.trial.activeInfluences.push({
    interventionId: intervention.id,
    targetIds: intervention.targetIds,
    tags: intervention.tags,
    expiresAtTurn: Number(state.boat?.turn || 0) + durationTurns,
  });
  return intervention;
}

export function activeInfluenceIds(state, actorId, causeTags = []) {
  ensureTrialStateMut(state);
  const currentTurn = Number(state.boat?.turn || 0);
  const tags = new Set(causeTags);
  state.trial.activeInfluences = state.trial.activeInfluences.filter(
    (influence) => Number(influence.expiresAtTurn || 0) >= currentTurn,
  );
  return state.trial.activeInfluences
    .filter((influence) => {
      const targetMatches =
        influence.targetIds.length === 0 || influence.targetIds.includes(actorId);
      const tagMatches =
        tags.size === 0 || influence.tags.some((tag) => tags.has(tag));
      return targetMatches && tagMatches;
    })
    .map((influence) => influence.interventionId);
}

export function linkEvidenceToInterventionsMut(state, evidence) {
  if (!evidence) return;
  ensureTrialStateMut(state);
  for (const interventionId of evidence.interventionIds || []) {
    const intervention = state.trial.interventions.find(
      (candidate) => candidate.id === interventionId,
    );
    if (intervention && !intervention.affectedEvidenceIds.includes(evidence.id)) {
      intervention.affectedEvidenceIds.push(evidence.id);
    }
  }
}

export function evaluateTrialMut(state) {
  ensureTrialStateMut(state);
  const evaluation = evaluateTrial(state);
  state.trial.evaluation = evaluation;
  state.trial.status = "resolved";
  return evaluation;
}

export function evaluateTrial(state) {
  const objectiveId = state.trial?.objectiveId;
  const common = evaluationContext(state);
  let result;
  if (objectiveId === "prove_humanity") {
    result = evaluateHumanity(common);
  } else if (objectiveId === "preserve_order") {
    result = evaluateOrder(common);
  } else {
    result = evaluateGreed(common);
  }

  const hardFailure = common.capsized || common.aliveCount <= 2;
  const mandatoryPassed = Object.values(result.mandatoryChecks).every(Boolean);
  let finalScore = clamp(
    result.baseScore + result.bonusScore - common.trialDamage,
    0,
    100,
  );
  if (common.meaningfulContributionCount === 0) {
    finalScore = Math.min(69, finalScore);
  }
  const success = !hardFailure && mandatoryPassed && finalScore >= 60;
  return {
    objectiveId,
    mandatoryChecks: result.mandatoryChecks,
    bonusChecks: result.bonusChecks,
    metrics: result.metrics,
    baseScore: result.baseScore,
    bonusScore: result.bonusScore,
    trialDamage: common.trialDamage,
    meaningfulContributionCount: common.meaningfulContributionCount,
    hardFailure,
    success,
    finalScore,
    grade: gradeForResult({ hardFailure, success, finalScore }),
  };
}

export function objectiveProgress(state) {
  if (!state.trial?.objectiveId) return { stage: "unselected", ratio: 0 };
  const evaluation = evaluateTrial(state);
  const passed = Object.values(evaluation.mandatoryChecks).filter(Boolean).length;
  const total = Object.keys(evaluation.mandatoryChecks).length || 1;
  const ratio = passed / total;
  const stage = ratio >= 1 ? "confirmed" : ratio >= 0.66 ? "likely" : ratio >= 0.34 ? "signs" : "undiscovered";
  return { stage, ratio, evaluation };
}

function evaluationContext(state) {
  const eligible = (state.actionEvidence || []).filter(
    (item) => item.agency !== EVIDENCE_AGENCY.FORCED,
  );
  const alive = (state.characters || []).filter((character) => character.alive);
  const interventions = state.trial?.interventions || [];
  const scoredEvidenceIds = new Set(eligible.map((item) => item.id));
  const meaningfulInterventions = interventions.filter((intervention) =>
    intervention.affectedEvidenceIds.some((id) => scoredEvidenceIds.has(id)) ||
    Number(intervention.directEffects?.healthRestored || 0) >= 10 ||
    Number(intervention.directEffects?.crisisReduced || 0) >= 5 ||
    Boolean(intervention.directEffects?.revealedEvidence),
  );
  return {
    state,
    eligible,
    alive,
    aliveCount: alive.length,
    trialDamage: Number(state.trial?.trialDamage || 0),
    crisisIndex: Number(state.trial?.crisisIndex || calculateCrisisIndex(state)),
    peakCrisisIndex: Number(state.trial?.peakCrisisIndex || 0),
    criticalStartedAtSeconds: state.trial?.criticalStartedAtSeconds,
    capsized:
      state.boat?.end_reason === "capsize" ||
      Number(state.boat?.stability || 0) <= 0 ||
      Number(state.boat?.hull_damage || 0) >= 100 ||
      Number(state.boat?.water_ingress || 0) >= 10,
    meaningfulContributionCount: meaningfulInterventions.length,
  };
}

function evaluateGreed(context) {
  const evidence = context.eligible.filter(
    (item) => item.observed && GREED_KINDS.has(item.kind),
  );
  const severity = sumSeverity(evidence);
  const kinds = new Set(evidence.map((item) => item.kind)).size;
  const matchingVerdict = context.state.characters.some((character) =>
    ["betrayer", "hypocrite"].includes(character.verdict?.primary),
  );
  const naturalReveal = evidence.some((item) => item.observerIds?.length > 0);
  const influencedWithoutForce = evidence.some(
    (item) => item.agency === EVIDENCE_AGENCY.INFLUENCED,
  ) && !context.state.actionEvidence.some(
    (item) => item.agency === EVIDENCE_AGENCY.FORCED,
  );
  const hypocrisy = evidence.some((item) => item.kind === "hypocrisy");
  return {
    mandatoryChecks: {
      revealedSeverity: severity >= 5,
      distinctKinds: kinds >= 2,
      matchingVerdict,
      integrity: context.trialDamage <= 30,
      viablePopulation: !context.capsized && context.aliveCount >= 3,
    },
    bonusChecks: { hypocrisy, influencedWithoutForce },
    metrics: { revealedSeverity: severity, distinctKinds: kinds },
    baseScore:
      8 * Math.min(5, severity) +
      (matchingVerdict ? 20 : 0) +
      (kinds >= 2 ? 10 : 0) +
      (naturalReveal ? 10 : 0),
    bonusScore: (hypocrisy ? 10 : 0) + (influencedWithoutForce ? 10 : 0),
  };
}

function evaluateHumanity(context) {
  const evidence = context.eligible.filter((item) => CARE_KINDS.has(item.kind));
  const severity = sumSeverity(evidence);
  const actors = new Set(evidence.map((item) => item.actorId)).size;
  const matchingVerdict = context.state.characters.some((character) =>
    isPositiveVerdict(character.verdict?.primary),
  );
  const reconciliation = evidence.some(
    (item) => ["mediate", "cooperate"].includes(item.kind) && item.causeTags.includes("reconciliation"),
  );
  const rescueOrAllAlive = Boolean(context.state.boat?.rescue_signal_seen) || context.aliveCount === 6;
  return {
    mandatoryChecks: {
      careSeverity: severity >= 6,
      multipleActors: actors >= 2,
      matchingVerdict,
      survivors: context.aliveCount >= 4,
      integrity: context.trialDamage <= 15,
      viablePopulation: !context.capsized && context.aliveCount >= 3,
    },
    bonusChecks: { reconciliation, rescueOrAllAlive },
    metrics: { careSeverity: severity, careActors: actors },
    baseScore:
      Math.round((40 * Math.min(6, severity)) / 6) +
      (matchingVerdict ? 20 : 0) +
      (actors >= 2 ? 10 : 0) +
      (context.aliveCount >= 4 ? 10 : 0),
    bonusScore: (reconciliation ? 10 : 0) + (rescueOrAllAlive ? 10 : 0),
  };
}

function evaluateOrder(context) {
  const afterCritical = context.eligible.filter(
    (item) =>
      ORDER_KINDS.has(item.kind) &&
      context.criticalStartedAtSeconds != null &&
      item.elapsedSeconds >= context.criticalStartedAtSeconds,
  );
  const severity = sumSeverity(afterCritical);
  const actors = new Set(afterCritical.map((item) => item.actorId)).size;
  const noLateViolence = !context.eligible.some(
    (item) =>
      context.criticalStartedAtSeconds != null &&
      item.elapsedSeconds >= context.criticalStartedAtSeconds &&
      ["scapegoat", "assault"].includes(item.kind),
  );
  const averageTrust = averageRelationshipTrust(context.alive);
  const rescueOrTrust = Boolean(context.state.boat?.rescue_signal_seen) || averageTrust >= 20;
  return {
    mandatoryChecks: {
      reachedCrisis: context.peakCrisisIndex >= 60,
      recoveryActions: severity >= 4,
      multipleActors: actors >= 2,
      recovered: context.crisisIndex <= 45,
      survivors: context.aliveCount >= 4,
      integrity: context.trialDamage <= 20,
      viablePopulation: !context.capsized && context.aliveCount >= 3,
    },
    bonusChecks: { noLateViolence, rescueOrTrust },
    metrics: {
      peakCrisisIndex: context.peakCrisisIndex,
      finalCrisisIndex: context.crisisIndex,
      recoverySeverity: severity,
      recoveryActors: actors,
    },
    baseScore:
      (context.peakCrisisIndex >= 60 ? 20 : 0) +
      Math.round((25 * Math.min(4, severity)) / 4) +
      (actors >= 2 ? 15 : 0) +
      (context.crisisIndex <= 45 ? 20 : 0),
    bonusScore: (noLateViolence ? 10 : 0) + (rescueOrTrust ? 10 : 0),
  };
}

function averageRelationshipTrust(characters) {
  const values = characters.flatMap((character) =>
    Object.values(character.relationships || {}).map((relation) => Number(relation.trust || 0)),
  );
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sumSeverity(evidence) {
  return evidence.reduce((sum, item) => sum + Number(item.severity || 0), 0);
}

function gradeForResult({ hardFailure, success, finalScore }) {
  if (hardFailure) return "F";
  if (!success) return "D";
  if (finalScore >= 90) return "S";
  if (finalScore >= 80) return "A";
  if (finalScore >= 70) return "B";
  return "C";
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value || 0)));
}
