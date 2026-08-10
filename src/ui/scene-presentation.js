const QUIET_EVENT_IDS = new Set([
  "judgement_result",
  "silent_turn",
]);

export function deriveLifeboatScenePresentation(game) {
  const boat = game?.boat || {};
  const latestEntry = [...(game?.logs || [])]
    .reverse()
    .find((entry) => entry?.eventId && !QUIET_EVENT_IDS.has(entry.eventId));
  const latestEventId = latestEntry?.eventId || "";
  const latestTags = new Set(latestEntry?.tags || []);
  const classNames = ["scene-calm"];

  if (Number(boat.storm_level || 0) > 0 || latestEventId === "power_storm") {
    classNames.push("scene-storm");
  }
  if (Number(boat.hull_damage || 0) >= 25) classNames.push("scene-damaged");
  if (Number(boat.hull_damage || 0) >= 65) classNames.push("scene-hull-critical");
  if (Number(boat.water_ingress || 0) >= 2) classNames.push("scene-flooded");
  if (latestEventId === "emergency_repair") classNames.push("scene-repair");
  if (
    ["exile_vote", "exile_resisted"].includes(latestEventId) ||
    latestTags.has("exile") ||
    latestTags.has("exiled")
  ) {
    classNames.push("scene-exile");
  }
  if (latestEventId === "voluntary_sacrifice" || latestTags.has("sacrifice")) {
    classNames.push("scene-sacrifice");
  }
  if (
    boat.end_reason === "capsize" ||
    latestEventId === "capsize" ||
    latestTags.has("capsized")
  ) {
    classNames.push("scene-capsized");
  }
  if (boat.end_reason === "rescue" || latestEventId === "rescue_signal") {
    classNames.push("scene-rescued");
  }

  return {
    classNames: [...new Set(classNames)],
    latestEventId,
    labelKey: sceneLabelKey(classNames),
    floodLevel: clamp(Number(boat.water_ingress || 0) / 10, 0, 1),
  };
}

export function characterDepartureClass(character) {
  if (character?.alive) return "";
  const reason = String(character?.death_reason || "collapse")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-");
  return `departure-${reason || "collapse"}`;
}

function sceneLabelKey(classNames) {
  const classes = new Set(classNames);
  if (classes.has("scene-capsized")) return "scene.state.capsized";
  if (classes.has("scene-rescued")) return "scene.state.rescued";
  if (classes.has("scene-sacrifice")) return "scene.state.sacrifice";
  if (classes.has("scene-exile")) return "scene.state.exile";
  if (classes.has("scene-repair")) return "scene.state.repair";
  if (classes.has("scene-storm")) return "scene.state.storm";
  if (classes.has("scene-hull-critical")) return "scene.state.hull_critical";
  if (classes.has("scene-flooded")) return "scene.state.flooded";
  if (classes.has("scene-damaged")) return "scene.state.damaged";
  return "";
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
