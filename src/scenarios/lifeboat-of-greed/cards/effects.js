export function applyPowerEffectMut(state, powerId, tools, targetId = null) {
  if (powerId === "whisper_fear") {
    const target =
      tools.findAliveCharacter(state, targetId) || tools.highestAlive(state, "fear");
    if (target) {
      target.fear += 5;
      target.trust -= 2;
      target.accusation_score += 2;
      tools.addNarrativeLogMut(state, {
        id: "log.minor_whisper_fear",
        eventId: "minor_whisper_fear",
        intent: "fear",
        target,
        params: tools.nameParams(target),
        tags: ["power", "minor", "fear", tools.phaseForTurn(state.boat.turn)],
      });
    }
    return {
      applied: true,
      targetIds: target ? [target.id] : [],
      tags: ["fear", "social"],
      directEffects: { fearRaised: target ? 5 : 0 },
    };
  }

  if (powerId === "nudge_greed") {
    const target =
      tools.findAliveCharacter(state, targetId) || tools.highestAlive(state, "greed");
    if (target) {
      target.greed += 5;
      target.accusation_score += 2;
      tools.addNarrativeLogMut(state, {
        id: "log.minor_nudge_greed",
        eventId: "minor_nudge_greed",
        intent: "greed",
        target,
        params: tools.nameParams(target),
        tags: ["power", "minor", "greed", tools.phaseForTurn(state.boat.turn)],
      });
    }
    return {
      applied: true,
      targetIds: target ? [target.id] : [],
      tags: ["greed", "temptation"],
      directEffects: { temptationRaised: target ? 5 : 0 },
    };
  }

  if (powerId === "seed_doubt") {
    const target =
      tools.findAliveCharacter(state, targetId) || tools.lowestAlive(state, "trust");
    if (target) {
      target.trust -= 5;
      target.accusation_score += 3;
      for (const character of tools.aliveCharacters(state)) {
        if (character.id !== target.id) {
          character.trust -= 1;
        }
      }
      tools.addNarrativeLogMut(state, {
        id: "log.minor_seed_doubt",
        eventId: "minor_seed_doubt",
        intent: "seed_doubt",
        target,
        params: tools.nameParams(target),
        tags: ["power", "minor", "doubt", tools.phaseForTurn(state.boat.turn)],
      });
    }
    return {
      applied: true,
      targetIds: target ? [target.id] : [],
      tags: ["doubt", "social"],
      directEffects: { trustReduced: target ? 5 : 0 },
    };
  }

  if (powerId === "false_comfort") {
    for (const character of tools.aliveCharacters(state)) {
      character.fear -= 3;
      character.trust += 1;
    }
    state.boat.rescue_chance = Math.max(0, state.boat.rescue_chance - 3);
    state.boat.despair = Math.max(0, state.boat.despair - 1);
    tools.addNarrativeLogMut(state, {
      id: "log.minor_false_comfort",
      eventId: "minor_false_comfort",
      intent: "false_hope",
      tags: ["power", "minor", "hope", tools.phaseForTurn(state.boat.turn)],
    });
    return {
      applied: true,
      targetIds: tools.aliveCharacters(state).map((character) => character.id),
      tags: ["hope", "group"],
      directEffects: { crisisReduced: 5 },
    };
  }

  if (powerId === "heavy_silence") {
    for (const character of tools.aliveCharacters(state)) {
      character.fear += 2;
    }
    state.boat.despair += 1;
    tools.addNarrativeLogMut(state, {
      id: "log.minor_heavy_silence",
      eventId: "minor_heavy_silence",
      intent: "silence",
      tags: ["power", "minor", "silence", tools.phaseForTurn(state.boat.turn)],
    });
    return {
      applied: true,
      targetIds: tools.aliveCharacters(state).map((character) => character.id),
      tags: ["silence", "pressure"],
      directEffects: { fearRaised: tools.aliveCharacters(state).length * 2 },
    };
  }

  if (powerId === "reduce_water") {
    state.boat.water = Math.max(0, state.boat.water - 1);
    for (const character of tools.aliveCharacters(state)) {
      character.fear += 8;
      if (character.greed >= 60) {
        character.greed += 5;
        character.accusation_score += 2;
      }
    }
    state.boat.despair += 1;
    tools.addNarrativeLogMut(state, {
      id: "log.power_reduce_water",
      eventId: "power_reduce_water",
      intent: "judge_pressure",
      tags: ["power", "major", "water", tools.phaseForTurn(state.boat.turn)],
    });
    return {
      applied: true,
      targetIds: tools.aliveCharacters(state).map((character) => character.id),
      tags: ["water", "pressure"],
      directEffects: { waterReduced: 1 },
    };
  }

  if (powerId === "rumor") {
    const target =
      tools.findAliveCharacter(state, targetId) || tools.lowestAlive(state, "trust");
    for (const character of tools.aliveCharacters(state)) {
      character.trust -= 5;
    }
    if (target) {
      target.fear += 10;
      target.accusation_score += 6;
    }
    const influencers = tools
      .aliveCharacters(state)
      .filter((character) => character.influence >= 60);
    const instigator = tools.highestFrom(influencers, "influence");
    tools.addNarrativeLogMut(state, {
      id: "log.power_rumor",
      eventId: "power_rumor",
      intent: "seed_doubt",
      target,
      params: target ? tools.nameParams(target) : {},
      tags: ["power", "major", "doubt", tools.phaseForTurn(state.boat.turn)],
    });
    return {
      applied: true,
      targetIds: target ? [target.id] : [],
      tags: ["rumor", "doubt", "social"],
      directEffects: { trustReduced: tools.aliveCharacters(state).length * 5 },
      pendingChoice: {
        kind: "rumor_response",
        actorId: instigator?.id || null,
        targetId: target?.id || null,
      },
    };
  }

  if (powerId === "hidden_food") {
    const target =
      tools.findAliveCharacter(state, targetId) || tools.highestAlive(state, "greed");
    if (target) {
      target.greed += 4;
      if (target.condition) {
        target.condition.deprivation = Math.min(
          100,
          Number(target.condition.deprivation || 0) + 8,
        );
      }
    }
    tools.addNarrativeLogMut(state, {
      id: "log.power_hidden_food",
      eventId: "power_hidden_food",
      intent: "tempt",
      target,
      params: target ? tools.nameParams(target) : {},
      tags: ["power", "major", "food", tools.phaseForTurn(state.boat.turn)],
    });
    return {
      applied: true,
      targetIds: target ? [target.id] : [],
      tags: ["food", "temptation", "greed"],
      directEffects: { temptationRaised: target ? 8 : 0 },
      pendingChoice: {
        kind: "hidden_food_response",
        actorId: target?.id || null,
        targetId: target?.id || null,
      },
    };
  }

  if (powerId === "storm") {
    state.boat.storm_level += 1;
    state.boat.stability -= 15;
    state.boat.hull_damage += 8;
    state.boat.water_ingress += 1;
    state.boat.despair += 2;
    for (const character of tools.aliveCharacters(state)) {
      character.fear += 12;
      if (character.health <= 60) {
        character.health -= 5;
      }
    }
    tools.addNarrativeLogMut(state, {
      id: "log.power_storm",
      eventId: "power_storm",
      intent: "environment_pressure",
      tags: ["power", "major", "storm", tools.phaseForTurn(state.boat.turn)],
    });
    return {
      applied: true,
      targetIds: tools.aliveCharacters(state).map((character) => character.id),
      tags: ["storm", "environment", "pressure"],
      directEffects: { hullDamage: 8, stabilityReduced: 15 },
    };
  }

  if (powerId === "shelter_one") {
    const target = tools.findAliveCharacter(state, targetId);
    if (!target) return { applied: false, targetIds: [], tags: [], directEffects: {} };
    const beforeHealth = target.health;
    target.health += 10;
    target.fear -= 8;
    target.trust += 3;
    target.protected_until_turn = Number(state.boat.turn || 0) + 3;
    if (target.condition) target.condition.hope = Math.min(100, target.condition.hope + 8);
    for (const character of tools.aliveCharacters(state)) {
      if (character.id !== target.id && character.condition) {
        character.condition.resentment = Math.min(
          100,
          character.condition.resentment + 1,
        );
      }
    }
    tools.addLogMut(state, "log.power_shelter_one", tools.nameParams(target));
    return {
      applied: true,
      targetIds: [target.id],
      tags: ["protect", "care", "health"],
      directEffects: {
        healthRestored: Math.max(0, target.health - beforeHealth),
        fearReduced: 8,
      },
      pendingChoice: {
        kind: "protection_response",
        actorId: target.id,
        targetId: target.id,
      },
    };
  }

  if (powerId === "stay_exile") {
    const target = tools.findAliveCharacter(state, targetId);
    if (!target) return { applied: false, targetIds: [], tags: [], directEffects: {} };
    target.accusation_score = Math.max(0, target.accusation_score - 12);
    target.fear -= 6;
    target.trust += 4;
    target.exile_protected_until_turn = Number(state.boat.turn || 0) + 3;
    tools.addLogMut(state, "log.power_stay_exile", tools.nameParams(target));
    return {
      applied: true,
      targetIds: [target.id],
      tags: ["protect", "delay", "social"],
      directEffects: { accusationReduced: 12, fearReduced: 6 },
    };
  }

  if (powerId === "observe_truth") {
    const target = tools.findAliveCharacter(state, targetId);
    if (!target) return { applied: false, targetIds: [], tags: [], directEffects: {} };
    target.insight_revealed_until_turn = Number(state.boat.turn || 0) + 4;
    let revealed = 0;
    for (const evidence of state.actionEvidence || []) {
      if (evidence.actorId !== target.id || evidence.observed) continue;
      evidence.observed = true;
      evidence.observerIds = [...new Set([...(evidence.observerIds || []), "judge"] )];
      revealed += 1;
    }
    tools.addLogMut(state, "log.power_observe_truth", {
      ...tools.nameParams(target),
      count: revealed,
    });
    return {
      applied: true,
      targetIds: [target.id],
      tags: ["observe", "evidence"],
      directEffects: { revealedEvidence: true, evidenceRevealed: revealed },
    };
  }

  if (powerId === "mend_hull") {
    const hullBefore = state.boat.hull_damage;
    const ingressBefore = state.boat.water_ingress;
    state.boat.hull_damage = Math.max(0, state.boat.hull_damage - 16);
    state.boat.water_ingress = Math.max(0, state.boat.water_ingress - 3);
    state.boat.stability += 10;
    state.boat.rescue_chance += 8;
    state.boat.despair = Math.max(0, state.boat.despair - 2);
    state.boat.repair_progress = Number(state.boat.repair_progress || 0) + 3;
    tools.addLogMut(state, "log.power_mend_hull");
    return {
      applied: true,
      targetIds: [],
      tags: ["repair", "order", "rescue"],
      directEffects: {
        hullRepaired: hullBefore - state.boat.hull_damage,
        ingressReduced: ingressBefore - state.boat.water_ingress,
        crisisReduced: 8,
      },
    };
  }

  return { applied: false, targetIds: [], tags: [], directEffects: {} };
}
