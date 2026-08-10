const PROFILE_DEFINITIONS = Object.freeze([
  {
    id: "steadfast",
    disposition: { selfInterest: -1, empathy: 2, nerve: 8, dominance: 2 },
  },
  {
    id: "compassionate",
    disposition: { selfInterest: -5, empathy: 9, nerve: -2, dominance: -2 },
  },
  {
    id: "guarded",
    disposition: { selfInterest: 4, empathy: -3, nerve: 5, dominance: 1 },
  },
  {
    id: "volatile",
    disposition: { selfInterest: 3, empathy: -2, nerve: -8, dominance: 4 },
  },
]);

const STAT_RANGES = Object.freeze({
  health: 6,
  fear: 6,
  greed: 7,
  trust: 6,
  morality: 8,
  influence: 5,
});

export function applySeededCharacterVariationMut(state) {
  const seed = normalizeSeed(state.rngSeed);
  for (const [index, character] of (state.characters || []).entries()) {
    const profileIndex = Math.floor(
      seededUnit(seed, `${character.id}:profile`) * PROFILE_DEFINITIONS.length,
    );
    const profile = PROFILE_DEFINITIONS[profileIndex] || PROFILE_DEFINITIONS[0];
    const offsets = {};
    for (const [statName, range] of Object.entries(STAT_RANGES)) {
      const offset = Math.round(
        (seededUnit(seed, `${character.id}:${statName}`) * 2 - 1) * range,
      );
      offsets[statName] = offset;
      character[statName] = clamp(Number(character[statName] || 0) + offset, 0, 100);
    }

    const baseDisposition = {
      selfInterest: character.greed,
      empathy: character.morality,
      nerve: 100 - character.fear,
      dominance: character.influence,
    };
    character.disposition = Object.fromEntries(
      Object.entries(baseDisposition).map(([trait, value]) => [
        trait,
        clamp(value + Number(profile.disposition[trait] || 0), 0, 100),
      ]),
    );

    const sacrificeBase =
      ((character.disposition.empathy + character.disposition.nerve) / 2) * 0.55;
    const sacrificeSwing =
      seededUnit(seed, `${character.id}:sacrifice`) * 45;
    character.hiddenTraits = {
      profileId: profile.id,
      resilience: Math.round(
        clamp(
          35 +
            seededUnit(seed, `${character.id}:resilience`) * 50 +
            (character.health - 85) * 0.4,
          0,
          100,
        ),
      ),
      adaptability: Math.round(
        clamp(30 + seededUnit(seed, `${character.id}:adaptability`) * 60, 0, 100),
      ),
      sacrificeWillingness: Math.round(
        clamp(sacrificeBase + sacrificeSwing, 0, 100),
      ),
    };
    character.initialVariation = {
      profileId: profile.id,
      offsets,
      order: index,
    };
  }
}

function seededUnit(seed, salt) {
  let value = (seed ^ 0x9e3779b9) >>> 0;
  for (let index = 0; index < salt.length; index += 1) {
    value ^= salt.charCodeAt(index);
    value = Math.imul(value, 16777619) >>> 0;
    value ^= value >>> 13;
  }
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  return (value >>> 0) / 0x100000000;
}

function normalizeSeed(seed) {
  const numeric = Number(seed);
  if (!Number.isFinite(numeric)) return 1;
  return Math.abs(Math.floor(numeric)) >>> 0 || 1;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
