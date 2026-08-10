export function SpeechBubbleLayer({ bubble }) {
  if (!bubble) {
    return null;
  }

  return (
    <div
      className={bubble.kind === "reaction" ? "speech-bubble reaction" : "speech-bubble"}
      aria-hidden="true"
      data-character-id={bubble.characterId}
      data-event-id={bubble.eventId || undefined}
    >
      {bubble.text}
    </div>
  );
}
