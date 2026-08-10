export const TRIAL_RECORDS_VERSION = 1;

export function trialRecordsKey(scenario) {
  return `${scenario.id}:trial-records:v${TRIAL_RECORDS_VERSION}`;
}

export function createEmptyTrialRecords(scenario) {
  return {
    version: TRIAL_RECORDS_VERSION,
    scenarioId: scenario.id,
    totalPlays: 0,
    totalSuccesses: 0,
    objectives: {},
    lastRun: null,
  };
}

export function loadTrialRecords(
  scenario,
  storage = globalThis.localStorage,
) {
  if (!storage) return createEmptyTrialRecords(scenario);
  try {
    const raw = storage.getItem(trialRecordsKey(scenario));
    if (!raw) return createEmptyTrialRecords(scenario);
    const parsed = JSON.parse(raw);
    if (
      parsed?.version !== TRIAL_RECORDS_VERSION ||
      parsed?.scenarioId !== scenario.id
    ) {
      return createEmptyTrialRecords(scenario);
    }
    return {
      ...createEmptyTrialRecords(scenario),
      ...parsed,
      objectives: parsed.objectives || {},
    };
  } catch {
    return createEmptyTrialRecords(scenario);
  }
}

export function recordTrialResult(
  state,
  scenario,
  storage = globalThis.localStorage,
  now = () => new Date(),
) {
  const evaluation = state.trial?.evaluation;
  const objectiveId = state.trial?.objectiveId;
  if (!evaluation || !objectiveId) return loadTrialRecords(scenario, storage);

  const records = loadTrialRecords(scenario, storage);
  const previousObjective = records.objectives[objectiveId] || {
    plays: 0,
    successes: 0,
    best: null,
    gradeCounts: {},
  };
  const completedAt = now().toISOString();
  const candidate = {
    score: Number(evaluation.finalScore || 0),
    grade: evaluation.grade || "F",
    success: Boolean(evaluation.success),
    completedAt,
    seed: Number(state.rngSeed || 0),
    endReason: state.boat?.end_reason || "completed",
    aliveCount: state.characters?.filter((character) => character.alive).length || 0,
    rescued: Boolean(state.boat?.rescue_signal_seen),
  };
  const isNewBest = isBetter(candidate, previousObjective.best);
  const objectiveRecord = {
    ...previousObjective,
    plays: Number(previousObjective.plays || 0) + 1,
    successes:
      Number(previousObjective.successes || 0) + Number(candidate.success),
    best: isNewBest ? candidate : previousObjective.best,
    gradeCounts: {
      ...(previousObjective.gradeCounts || {}),
      [candidate.grade]:
        Number(previousObjective.gradeCounts?.[candidate.grade] || 0) + 1,
    },
    last: candidate,
  };
  const next = {
    ...records,
    totalPlays: Number(records.totalPlays || 0) + 1,
    totalSuccesses:
      Number(records.totalSuccesses || 0) + Number(candidate.success),
    objectives: {
      ...records.objectives,
      [objectiveId]: objectiveRecord,
    },
    lastRun: {
      objectiveId,
      ...candidate,
      isNewBest,
    },
  };
  try {
    storage?.setItem(trialRecordsKey(scenario), JSON.stringify(next));
  } catch {
    // A completed run should still be viewable when storage is unavailable.
  }
  return next;
}

function isBetter(candidate, current) {
  if (!current) return true;
  if (candidate.success !== Boolean(current.success)) return candidate.success;
  if (candidate.score !== Number(current.score || 0)) {
    return candidate.score > Number(current.score || 0);
  }
  if (candidate.aliveCount !== Number(current.aliveCount || 0)) {
    return candidate.aliveCount > Number(current.aliveCount || 0);
  }
  return candidate.rescued && !current.rescued;
}
