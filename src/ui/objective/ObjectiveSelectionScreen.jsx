import { useState } from "react";
import { Eye, HeartHandshake, ShieldCheck } from "lucide-react";

const OBJECTIVE_ICONS = {
  reveal_greed: Eye,
  prove_humanity: HeartHandshake,
  preserve_order: ShieldCheck,
};

export function ObjectiveSelectionScreen({ objectives, t, onConfirm, onBack }) {
  const [selectedId, setSelectedId] = useState(objectives[0]?.id || null);

  return (
    <main className="objective-selection-screen" aria-labelledby="objective-selection-title">
      <div className="objective-selection-backdrop" aria-hidden="true" />
      <header className="objective-selection-header">
        <span>{t("objective.selection.kicker")}</span>
        <h1 id="objective-selection-title">{t("objective.selection.title")}</h1>
        <p>{t("objective.selection.help")}</p>
      </header>

      <section className="objective-card-grid" aria-label={t("objective.selection.title")}>
        {objectives.map((objective) => {
          const Icon = OBJECTIVE_ICONS[objective.id] || Eye;
          const selected = selectedId === objective.id;
          return (
            <button
              id={`objective-${objective.id}`}
              type="button"
              className={`objective-choice ${objective.tone} ${selected ? "selected" : ""}`}
              aria-pressed={selected}
              key={objective.id}
              onClick={() => setSelectedId(objective.id)}
            >
              <span className="objective-choice-icon" aria-hidden="true">
                <Icon size={22} />
              </span>
              <strong>{t(objective.titleKey)}</strong>
              <span className="objective-choice-description">
                {t(objective.descriptionKey)}
              </span>
              <span className="objective-choice-requirement">
                {t(objective.requirementKey)}
              </span>
              <span className="objective-choice-bonus">{t(objective.bonusKey)}</span>
              <em>
                {t("objective.selection.integrity", {
                  limit: objective.integrityLimit,
                })}
              </em>
            </button>
          );
        })}
      </section>

      <footer className="objective-selection-actions">
        <button type="button" className="objective-back" onClick={onBack}>
          {t("objective.selection.back")}
        </button>
        <button
          id="confirm-objective-btn"
          type="button"
          className="objective-confirm"
          disabled={!selectedId}
          onClick={() => onConfirm(selectedId)}
        >
          {t("objective.selection.confirm")}
        </button>
      </footer>
    </main>
  );
}
