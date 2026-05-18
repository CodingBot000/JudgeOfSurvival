import { useEffect } from "react";

export function IntroStoryScreen({
  entry,
  index,
  total,
  onNext,
  onPrev,
  onSkip,
  onPlay,
}) {
  const isFirst = index <= 0;
  const isLast = index >= total - 1;
  const isJudge = entry.speakerId === "judge";
  const lines = Array.isArray(entry.lines)
    ? entry.lines
    : [{ id: entry.id, text: entry.line }];

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onSkip();
        return;
      }
      if (event.key === "ArrowLeft" && !isFirst) {
        onPrev();
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (isLast) {
          onPlay();
        } else {
          onNext();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFirst, isLast, onNext, onPlay, onPrev, onSkip]);

  return (
    <main
      className={isJudge ? "intro-story-screen judge" : "intro-story-screen"}
      aria-label="Intro story"
    >
      <button
        type="button"
        className="intro-story-skip"
        onClick={onSkip}
      >
        SKIP
      </button>

      <section className="intro-story-layout" aria-live="polite">
        <div className="intro-story-character" aria-hidden={isJudge ? "true" : undefined}>
          {!isJudge && entry.image && (
            <img
              src={entry.image}
              alt=""
              aria-hidden="true"
              draggable="false"
            />
          )}
        </div>

        <article className="intro-story-dialogue" key={entry.id}>
          <span className="intro-story-count">
            {index + 1} / {total}
          </span>
          <h1>{entry.speakerName}</h1>

          <div className="intro-story-lines">
            {lines.map((line, lineIndex) => (
              <p
                className="intro-story-line"
                key={line.id || `${entry.id}-${lineIndex}`}
                style={{ animationDelay: `${lineIndex * 1000}ms` }}
              >
                {line.text}
              </p>
            ))}
          </div>

          {(entry.jobText || entry.roleText) && (
            <div className="intro-story-meta">
              {entry.jobText && <p>직업 : {entry.jobText}</p>}
              {entry.roleText && <p>역할 : {entry.roleText}</p>}
            </div>
          )}
        </article>
      </section>

      <button
        type="button"
        className="intro-story-prev"
        disabled={isFirst}
        onClick={onPrev}
      >
        PREV
      </button>

      <button
        type="button"
        className="intro-story-next"
        onClick={isLast ? onPlay : onNext}
      >
        {isLast ? "시험을 시작한다" : "NEXT"}
      </button>
    </main>
  );
}
