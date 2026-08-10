import { useRef } from "react";

const CHAPTERS = [
  {
    id: 1,
    ko: "구명보트",
    en: "Lifeboat of Greed",
    image: "/background/ch_1.webp",
    unlocked: true,
  },
  {
    id: 2,
    ko: "산악 대피소",
    en: "Shelter of Selfishness",
    image: "/background/ch_2.webp",
    unlocked: false,
  },
  {
    id: 3,
    ko: "지하 벙커",
    en: "Bunker of Betrayal",
    image: "/background/ch_3.webp",
    unlocked: false,
  },
  {
    id: 4,
    ko: "병원 대피",
    en: "Ward of Desperation",
    image: "/background/ch_4.webp",
    unlocked: false,
  },
  {
    id: 5,
    ko: "고층 빌딩 화재",
    en: "Tower of Panic",
    image: "/background/ch_5.webp",
    unlocked: false,
  },
  {
    id: 6,
    ko: "우주정거장",
    en: "Station of Isolation",
    image: "/background/ch_6.webp",
    unlocked: false,
  },
  {
    id: 7,
    ko: "중세 지하감옥",
    en: "Dungeon of Cruelty",
    image: "/background/ch_7.webp",
    unlocked: false,
  },
];

export function MainMenuScreen({
  hasSavedGame,
  hasLegacySavedGame,
  t,
  onContinue,
  onPlayChapter,
}) {
  const dragScroll = useHorizontalDragScroll();

  return (
    <main className="main-menu-screen" aria-label="Main menu">
      <img
        className="main-menu-background"
        src="/background/background_main.webp"
        alt=""
        aria-hidden="true"
        draggable="false"
      />
      <section className="main-menu-content" aria-labelledby="main-menu-title">
        <header className="main-menu-header">
          <h1 id="main-menu-title">CHAPTER SELECT</h1>
          {hasLegacySavedGame && (
            <p className="main-menu-legacy-notice" role="status">
              {t("menu.legacy_save")}
            </p>
          )}
          <button
            id="continue-save-btn"
            type="button"
            disabled={!hasSavedGame}
            onClick={onContinue}
          >
            {hasSavedGame ? t("menu.continue") : t("menu.no_save")}
          </button>
        </header>
        <div
          className="chapter-scroll drag-scroll-x"
          ref={dragScroll.ref}
          onPointerDown={dragScroll.onPointerDown}
          onPointerMove={dragScroll.onPointerMove}
          onPointerUp={dragScroll.onPointerUp}
          onPointerCancel={dragScroll.onPointerUp}
          onPointerLeave={dragScroll.onPointerUp}
        >
          {CHAPTERS.map((chapter) =>
            chapter.unlocked ? (
              <button
                type="button"
                className="chapter-tile unlocked"
                key={chapter.id}
                onClick={() => onPlayChapter(chapter.id)}
              >
                <ChapterTileContent chapter={chapter} t={t} />
              </button>
            ) : (
              <article
                className="chapter-tile locked"
                key={chapter.id}
                aria-disabled="true"
              >
                <ChapterTileContent chapter={chapter} t={t} />
              </article>
            ),
          )}
        </div>
      </section>
    </main>
  );
}

function ChapterTileContent({ chapter, t }) {
  return (
    <>
      <img
        className="chapter-image"
        src={chapter.image}
        alt=""
        aria-hidden="true"
        draggable="false"
      />
      <span className="chapter-number">CHAPTER {chapter.id}</span>
      <span className="chapter-action">
        {chapter.unlocked ? t("menu.play") : t("menu.coming_soon")}
      </span>
      <span className="chapter-name-ko">{chapter.ko}</span>
      <span className="chapter-name-en">{chapter.en}</span>
    </>
  );
}

function useHorizontalDragScroll() {
  const ref = useRef(null);
  const drag = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    scrollLeft: 0,
  });

  const stopDrag = (event) => {
    const element = ref.current;
    if (!element || !drag.current.active) {
      return;
    }
    if (
      event?.pointerId === drag.current.pointerId &&
      element.hasPointerCapture?.(event.pointerId)
    ) {
      element.releasePointerCapture(event.pointerId);
    }
    drag.current.active = false;
    drag.current.pointerId = null;
    element.classList.remove("dragging");
  };

  return {
    ref,
    onPointerDown: (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) {
        return;
      }
      if (event.target.closest("button")) {
        return;
      }
      const element = ref.current;
      if (!element || element.scrollWidth <= element.clientWidth) {
        return;
      }
      drag.current = {
        active: true,
        pointerId: event.pointerId,
        startX: event.clientX,
        scrollLeft: element.scrollLeft,
      };
      element.classList.add("dragging");
      element.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event) => {
      const element = ref.current;
      if (!element || !drag.current.active || event.pointerId !== drag.current.pointerId) {
        return;
      }
      element.scrollLeft = drag.current.scrollLeft - (event.clientX - drag.current.startX);
      event.preventDefault();
    },
    onPointerUp: stopDrag,
  };
}
