import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Anchor,
  Bug,
  ChevronRight,
  CloudLightning,
  Coins,
  Droplets,
  Eye,
  FastForward,
  FolderOpen,
  Gauge,
  HeartPulse,
  Languages,
  LogOut,
  MessageCircle,
  Package,
  Pause,
  Play,
  Save,
  Scale,
  ScrollText,
  ShieldAlert,
  Sparkles,
  Skull,
  Trophy,
  Trash2,
  Users,
  VolumeX,
  Waves,
  X,
} from "lucide-react";
import {
  COMMAND_TYPES,
  applyCommand,
  createInitialState,
} from "./survival-core/engine.js";
import {
  characterJudgement,
  characterName,
  characterRole,
  formatLogEntry,
  getLanguageOptions,
  renderGameToText,
  setLanguage,
  translate,
} from "./game-adapters/display.js";
import {
  DEFAULT_SCENARIO_ID,
  getScenario,
} from "./game-adapters/scenario-registry.js";
import {
  hasCompatibleSave,
  hasLegacySave,
  loadSavedGame,
  saveGameToStorage,
} from "./game-adapters/local-save.js";
import {
  loadTrialRecords,
  recordTrialResult,
} from "./game-adapters/trial-records.js";
import { EventOverlay } from "./event-overlay/EventOverlay.jsx";
import { buildEventOverlayEvent } from "./event-overlay/event-overlay-model.js";
import { MainMenuScreen } from "./main-menu/MainMenuScreen.jsx";
import { lifeboatIntroStoryKo } from "./scenarios/lifeboat-of-greed/introStory.ko.js";
import { buildTrialResultSummary } from "./scenarios/lifeboat-of-greed/result-summary.js";
import { IntroStoryScreen } from "./ui/intro-story/IntroStoryScreen.jsx";
import { ObjectiveSelectionScreen } from "./ui/objective/ObjectiveSelectionScreen.jsx";
import { resolvePauseLockTransition } from "./ui/pause-locks.js";
import { createBoatMotionProfile } from "./ui/scene-motion.js";
import {
  characterDepartureClass,
  deriveLifeboatScenePresentation,
} from "./ui/scene-presentation.js";
import { SpeechBubbleLayer } from "./ui/speech-bubbles/SpeechBubbleLayer.jsx";
import {
  advanceSpeechBubbles,
  createSpeechBubbleState,
  expireSpeechBubbles,
  summarizeSpeechBubbles,
} from "./ui/speech-bubbles/speech-bubble-scheduler.js";
import { GameMusic } from "./audio/GameMusic.jsx";

const NAV_ITEMS = [
  { id: "trial", labelKey: "web.nav.trial", Icon: Waves },
  { id: "roster", labelKey: "web.nav.roster", Icon: Users },
  { id: "log", labelKey: "web.nav.log", Icon: ScrollText },
  { id: "judgement", labelKey: "web.nav.judgement", Icon: Scale },
];

const DEFAULT_SCENARIO = getScenario(DEFAULT_SCENARIO_ID);

const POWER_ICONS = {
  whisper_fear: Eye,
  nudge_greed: Coins,
  seed_doubt: ShieldAlert,
  false_comfort: MessageCircle,
  heavy_silence: VolumeX,
  reduce_water: Droplets,
  rumor: MessageCircle,
  hidden_food: Package,
  storm: CloudLightning,
  shelter_one: HeartPulse,
  stay_exile: ShieldAlert,
  observe_truth: Eye,
  mend_hull: Gauge,
};

const STATUS_ICONS = {
  gauge: Gauge,
  droplets: Droplets,
  package: Package,
  waves: Waves,
  heart: HeartPulse,
  eye: Eye,
  scale: Scale,
};

const STATUS_OVERVIEW = [
  { id: "water", icon: "droplets", labelKey: "ui.status.water" },
  { id: "food", icon: "package", labelKey: "web.status.food" },
  { id: "stability", icon: "waves", labelKey: "ui.status.stability" },
  { id: "rescue_chance", icon: "heart", labelKey: "ui.status.rescue" },
  { id: "minor_power", icon: "eye", labelKey: "ui.status.minor_power" },
  { id: "major_power", icon: "scale", labelKey: "ui.status.major_power" },
];

const PORTRAIT_PATHS = {
  chairman: "/character/portrait/portrait_vale_rich.webp",
  nurse: "/character/portrait/portrait_clara_nurse.webp",
  soldier: "/character/portrait/portrait_grant_soldier.webp",
  influencer: "/character/portrait/portrait_mia_influencer.webp",
  elder: "/character/portrait/portrait_theo_old_man.webp",
  stowaway: "/character/portrait/portrait_nox_hooded_man.webp",
};

const CHARACTER_BODY_PATHS = {
  chairman: "/character/base-cutout/vale_rich.webp",
  nurse: "/character/base-cutout/clara_nurse.webp",
  soldier: "/character/base-cutout/grant_soldier.webp",
  influencer: "/character/base-cutout/mia_influencer.webp",
  elder: "/character/base-cutout/theo_old_man.webp",
  stowaway: "/character/base-cutout/nox_hooded_man.webp",
};

const BOAT_PORTRAIT_PATHS = {
  chairman: "/character/boat-portrait/portrait_vale_rich.webp",
  nurse: "/character/boat-portrait/portrait_clara_nurse.webp",
  soldier: "/character/boat-portrait/portrait_grant_soldier.webp",
  influencer: "/character/boat-portrait/portrait_mia_influencer.webp",
  elder: "/character/boat-portrait/portrait_theo_old_man.webp",
  stowaway: "/character/boat-portrait/portrait_nox_hooded_man.webp",
};

const BOAT_CHARACTER_BODY_PATHS = {
  chairman: "/character/boat-cutout/vale_rich.webp",
  nurse: "/character/boat-cutout/clara_nurse.webp",
  soldier: "/character/boat-cutout/grant_soldier.webp",
  influencer: "/character/boat-cutout/mia_influencer.webp",
  elder: "/character/boat-cutout/theo_old_man.webp",
  stowaway: "/character/boat-cutout/nox_hooded_man.webp",
};

const SCENE_POSITIONS = {
  chairman: { left: 24, top: 42, scale: 0.78, depth: 3 },
  nurse: { left: 43, top: 39, scale: 0.8, depth: 3 },
  soldier: { left: 63, top: 42, scale: 0.78, depth: 3 },
  influencer: { left: 34, top: 58, scale: 0.94, depth: 4 },
  elder: { left: 53, top: 55, scale: 0.96, depth: 4 },
  stowaway: { left: 71, top: 58, scale: 0.92, depth: 4 },
};

const CHARACTER_BADGES = {
  chairman: { ko: "탐욕", en: "Greedy", tone: "greed" },
  nurse: { ko: "도덕", en: "Moral", tone: "moral" },
  soldier: { ko: "질서", en: "Order", tone: "order" },
  influencer: { ko: "선동", en: "Instigator", tone: "instigator" },
  elder: { ko: "쇠약", en: "Weak", tone: "weak" },
  stowaway: { ko: "의심", en: "Suspect", tone: "suspect" },
};

const MUSIC_TRACKS = {
  menu: {
    id: "soliloquy",
    src: "/music/bgm/Soliloquy.mp3",
    volume: 0.68,
  },
  gameplay: {
    id: "forest",
    src: "/music/bgm/forest.ogg",
    volume: 0.62,
  },
};

const MUSIC_ENABLED = true;
const MOBILE_STAGE_WIDTH = 800;
const MOBILE_STAGE_HEIGHT = 375;
const DESKTOP_STAGE_MIN_WIDTH = 960;
const DESKTOP_STAGE_MIN_HEIGHT = 500;

const cx = (...parts) => parts.filter(Boolean).join(" ");

function createSessionSeed() {
  if (globalThis.crypto?.getRandomValues) {
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1;
}

function ResponsiveGameStage({ children }) {
  const { mode, scale } = useResponsiveStageLayout();

  return (
    <div className="game-viewport">
      <div
        className={cx("game-stage", `${mode}-stage`)}
        data-stage-mode={mode}
        style={{ "--game-stage-scale": scale }}
      >
        {children}
      </div>
    </div>
  );
}

function useResponsiveStageLayout() {
  const [layout, setLayout] = useState({ mode: "mobile", scale: 1 });

  useLayoutEffect(() => {
    const updateLayout = () => {
      const viewport = window.visualViewport;
      const width = viewport?.width || window.innerWidth || MOBILE_STAGE_WIDTH;
      const height = viewport?.height || window.innerHeight || MOBILE_STAGE_HEIGHT;
      const desktop =
        width >= DESKTOP_STAGE_MIN_WIDTH && height >= DESKTOP_STAGE_MIN_HEIGHT;
      const nextScale = Math.max(
        0.1,
        Math.min(width / MOBILE_STAGE_WIDTH, height / MOBILE_STAGE_HEIGHT),
      );
      const nextLayout = {
        mode: desktop ? "desktop" : "mobile",
        scale: desktop ? 1 : nextScale,
      };

      setLayout((current) =>
        current.mode === nextLayout.mode &&
        Math.abs(current.scale - nextLayout.scale) < 0.001
          ? current
          : nextLayout,
      );
    };

    updateLayout();
    window.addEventListener("resize", updateLayout);
    window.addEventListener("orientationchange", updateLayout);
    window.visualViewport?.addEventListener("resize", updateLayout);
    window.visualViewport?.addEventListener("scroll", updateLayout);

    return () => {
      window.removeEventListener("resize", updateLayout);
      window.removeEventListener("orientationchange", updateLayout);
      window.visualViewport?.removeEventListener("resize", updateLayout);
      window.visualViewport?.removeEventListener("scroll", updateLayout);
    };
  }, []);

  return layout;
}

export default function App() {
  const scenario = DEFAULT_SCENARIO;
  const [game, setGame] = useState(() => createInitialState(scenario));
  const [appScreen, setAppScreen] = useState("intro");
  const [selectedChapterId, setSelectedChapterId] = useState(null);
  const [introStoryIndex, setIntroStoryIndex] = useState(0);
  const [screen, setScreen] = useState("trial");
  const [activePanel, setActivePanel] = useState(null);
  const [pendingTargetCardId, setPendingTargetCardId] = useState(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [dismissedOverlayId, setDismissedOverlayId] = useState("");
  const [hasSavedGame, setHasSavedGame] = useState(() => hasCompatibleSave(scenario));
  const [hasLegacySavedGame] = useState(() => hasLegacySave(scenario));
  const [trialRecords, setTrialRecords] = useState(() => loadTrialRecords(scenario));
  const debugAvailable =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("debug") === "1";
  const [speechBubbles, setSpeechBubbles] = useState(() => createSpeechBubbleState());
  const done = scenario.rules.isJudgementDone(game);
  const hasStarted = appScreen === "game";
  const musicTrack = MUSIC_ENABLED
    ? hasStarted
      ? MUSIC_TRACKS.gameplay
      : MUSIC_TRACKS.menu
    : null;
  const previousDone = useRef(done);
  const autoSaveElapsed = useRef(game.simulation?.elapsedSeconds || 0);
  const gameRef = useRef(game);
  const pauseLocksRef = useRef(new Set());
  const resumeAfterPauseLocks = useRef(false);
  const uiBlockersRef = useRef({
    activePanel,
    debugOpen,
    hasEventOverlay: false,
    hasTargetSelector: false,
    done,
  });
  const t = (key, params) => translate(game, key, params);
  const pendingEventOverlay = useMemo(
    () => buildEventOverlayEvent(game, scenario),
    [game, scenario],
  );
  const eventOverlay =
    pendingEventOverlay?.id === dismissedOverlayId ? null : pendingEventOverlay;
  const pauseReasons = [
    activePanel ? `panel:${activePanel}` : null,
    debugOpen ? "debug" : null,
    exitConfirmOpen ? "exit-confirm" : null,
    pendingTargetCardId ? "card-target" : null,
    eventOverlay ? `event:${eventOverlay.id}` : null,
  ].filter(Boolean);
  const pauseReasonKey = pauseReasons.join("|");

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    const nextLocks = new Set(pauseReasons);
    const previousLocks = pauseLocksRef.current;
    if (!hasStarted) {
      pauseLocksRef.current = nextLocks;
      resumeAfterPauseLocks.current = false;
      return;
    }
    if (!done) {
      const transition = resolvePauseLockTransition({
        previousLockCount: previousLocks.size,
        nextLockCount: nextLocks.size,
        isPaused: Boolean(gameRef.current.simulation?.isPaused),
        resumeAfterLocks: resumeAfterPauseLocks.current,
      });
      resumeAfterPauseLocks.current = transition.resumeAfterLocks;
      if (transition.shouldPause) {
        setGame((current) =>
          applyCommand(current, scenario, {
            type: COMMAND_TYPES.SET_PAUSED,
            isPaused: true,
          }),
        );
      } else if (transition.shouldResume) {
        setGame((current) =>
          applyCommand(current, scenario, {
            type: COMMAND_TYPES.SET_PAUSED,
            isPaused: false,
          }),
        );
      }
    }
    pauseLocksRef.current = nextLocks;
  }, [done, hasStarted, pauseReasonKey, scenario]);

  useEffect(() => {
    uiBlockersRef.current = {
      activePanel,
      debugOpen,
      hasEventOverlay: Boolean(eventOverlay),
      hasTargetSelector: Boolean(pendingTargetCardId),
      done,
    };
  }, [activePanel, debugOpen, done, eventOverlay, pendingTargetCardId]);

  useEffect(() => {
    document.title = t("ui.title.game");
    document.documentElement.lang = game.language;
  }, [game.language]);

  useEffect(() => {
    if (done && !previousDone.current) {
      setScreen("judgement");
      setActivePanel("judgement");
      saveCurrentGame(game);
      setTrialRecords(recordTrialResult(game, scenario));
    }
    previousDone.current = done;
  }, [done]);

  useEffect(() => {
    if (!hasStarted || done || game.simulation?.isPaused) {
      return undefined;
    }
    let previousTimestamp = performance.now();
    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const deltaSeconds = (now - previousTimestamp) / 1000;
      previousTimestamp = now;
      setGame((current) =>
        applyCommand(current, scenario, {
          type: COMMAND_TYPES.ADVANCE_TIME,
          deltaSeconds,
        }),
      );
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [done, game.simulation?.isPaused, hasStarted, scenario]);

  useEffect(() => {
    const elapsed = game.simulation?.elapsedSeconds || 0;
    if (!done && elapsed - autoSaveElapsed.current >= 30) {
      saveCurrentGame(game);
    }
  }, [done, game]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const nowMs = performance.now();
      const currentGame = gameRef.current;
      const blockers = uiBlockersRef.current;
      const blocked =
        !hasStarted ||
        blockers.done ||
        blockers.activePanel ||
        blockers.debugOpen ||
        blockers.hasEventOverlay ||
        blockers.hasTargetSelector ||
        currentGame.simulation?.isPaused;

      setSpeechBubbles((current) => {
        if (blocked) {
          return expireSpeechBubbles(current, nowMs);
        }
        return advanceSpeechBubbles({
          state: current,
          game: currentGame,
          scenario,
          nowMs,
          anchors: SCENE_POSITIONS,
          visibleCharacterIds: Object.keys(SCENE_POSITIONS),
        });
      });
    }, 1500);

    return () => window.clearInterval(intervalId);
  }, [hasStarted, scenario]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const nowMs = performance.now();
      setSpeechBubbles((current) => expireSpeechBubbles(current, nowMs));
    }, 250);

    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const renderTextFor = (state) => {
      const snapshot = JSON.parse(renderGameToText(state, screen, scenario));
      snapshot.event_overlay = eventOverlay
        ? {
            id: eventOverlay.id,
            eventId: eventOverlay.eventId,
            presentationKey: eventOverlay.presentationKey,
            title: eventOverlay.title,
            slide_count: eventOverlay.slides.length,
          }
        : null;
      snapshot.speech_bubbles = summarizeSpeechBubbles(speechBubbles, performance.now());
      snapshot.scene_presentation = deriveLifeboatScenePresentation(state);
      snapshot.intro_screen = appScreen === "intro";
      snapshot.main_menu_screen = appScreen === "mainMenu";
      snapshot.intro_story_screen = appScreen === "introStory";
      snapshot.objective_selection_screen = appScreen === "objective";
      snapshot.intro_story_index = introStoryIndex;
      snapshot.selected_chapter_id = selectedChapterId;
      snapshot.exit_confirm_open = exitConfirmOpen;
      snapshot.pending_target_card_id = pendingTargetCardId;
      snapshot.ui_pause_reasons = pauseReasonKey
        ? pauseReasonKey.split("|")
        : [];
      snapshot.result_summary = state.trial?.evaluation
        ? buildTrialResultSummary(state, scenario)
        : null;
      snapshot.music = musicTrack
        ? {
            enabled: true,
            desired_track_id: musicTrack.id,
            desired_src: musicTrack.src,
          }
        : {
            enabled: false,
            desired_track_id: "",
            desired_src: "",
          };
      return JSON.stringify(snapshot);
    };
    const renderText = () => renderTextFor(game);
    window.render_game_to_text = renderText;
    const advanceBySeconds = (seconds) => {
      const next = applyCommand(game, scenario, {
        type: COMMAND_TYPES.ADVANCE_TIME,
        deltaSeconds: seconds,
        ignorePause: true,
        useTimeScale: false,
      });
      setGame(next);
      return renderTextFor(next);
    };
    window.advanceTime = (milliseconds = 1000) =>
      advanceBySeconds(Math.max(0, Number(milliseconds || 0)) / 1000);
    window.advanceGameSeconds = (seconds = 60) =>
      advanceBySeconds(Math.max(0, Number(seconds || 0)));
    return () => {
      delete window.render_game_to_text;
      delete window.advanceTime;
      delete window.advanceGameSeconds;
    };
  }, [
    appScreen,
    eventOverlay,
    exitConfirmOpen,
    game,
    introStoryIndex,
    musicTrack,
    pendingTargetCardId,
    pauseReasonKey,
    scenario,
    screen,
    selectedChapterId,
    speechBubbles,
  ]);

  const languageOptions = useMemo(() => getLanguageOptions(game), [game.language]);

  const apply = (updater) => {
    setGame((current) => updater(current));
  };

  const runCommand = (command) => {
    setGame((current) => applyCommand(current, scenario, command));
  };

  const saveCurrentGame = (state = game) => {
    saveGameToStorage(state, scenario);
    autoSaveElapsed.current = state.simulation?.elapsedSeconds || 0;
    setHasSavedGame(true);
  };

  const continueSavedGame = () => {
    const saved = loadSavedGame(scenario);
    if (!saved) {
      setHasSavedGame(false);
      return;
    }
    setGame(saved);
    setSpeechBubbles(createSpeechBubbleState());
    setScreen("trial");
    setActivePanel(null);
    setPendingTargetCardId(null);
    setDismissedOverlayId("");
    autoSaveElapsed.current = saved.simulation?.elapsedSeconds || 0;
    setAppScreen("game");
  };

  const openIntroStory = (chapterId) => {
    setSelectedChapterId(chapterId);
    setIntroStoryIndex(0);
    setAppScreen("introStory");
  };

  const openObjectiveSelection = () => {
    setAppScreen("objective");
  };

  const beginTrial = (objectiveId) => {
    const language = game.language;
    const seed = createSessionSeed();
    setGame(createInitialState(scenario, { language, objectiveId, seed }));
    setScreen("trial");
    setActivePanel(null);
    setPendingTargetCardId(null);
    setDebugOpen(false);
    setDismissedOverlayId("");
    setSpeechBubbles(createSpeechBubbleState());
    setAppScreen("game");
  };

  const nextIntroStory = () => {
    if (introStoryIndex >= lifeboatIntroStoryKo.length - 1) {
      openObjectiveSelection();
      return;
    }
    setIntroStoryIndex((current) =>
      Math.min(current + 1, lifeboatIntroStoryKo.length - 1),
    );
  };

  const previousIntroStory = () => {
    setIntroStoryIndex((current) => Math.max(0, current - 1));
  };

  const openExitConfirm = () => {
    setExitConfirmOpen(true);
  };

  const cancelExitConfirm = () => {
    setExitConfirmOpen(false);
  };

  const confirmExitToMainMenu = () => {
    setExitConfirmOpen(false);
    setGame(createInitialState(scenario, { language: game.language }));
    setSpeechBubbles(createSpeechBubbleState());
    setScreen("trial");
    setActivePanel(null);
    setPendingTargetCardId(null);
    setDebugOpen(false);
    setDismissedOverlayId("");
    setSelectedChapterId(null);
    setIntroStoryIndex(0);
    autoSaveElapsed.current = 0;
    setAppScreen("mainMenu");
  };

  const retryCurrentObjective = () => {
    const objectiveId = game.trial?.objectiveId;
    if (!objectiveId) {
      setAppScreen("objective");
      return;
    }
    beginTrial(objectiveId);
  };

  const chooseAnotherObjective = () => {
    setActivePanel(null);
    setScreen("trial");
    setAppScreen("objective");
  };

  const cycleTimeMode = () => {
    setGame((current) => {
      const simulation = current.simulation || {};
      if (simulation.isPaused) {
        const resumed = applyCommand(current, scenario, {
          type: COMMAND_TYPES.SET_PAUSED,
          isPaused: false,
        });
        return applyCommand(resumed, scenario, {
          type: COMMAND_TYPES.SET_TIME_SCALE,
          timeScale: 1,
        });
      }
      if (Number(simulation.timeScale || 1) === 1) {
        return applyCommand(current, scenario, {
          type: COMMAND_TYPES.SET_TIME_SCALE,
          timeScale: 2,
        });
      }
      return applyCommand(current, scenario, {
        type: COMMAND_TYPES.SET_PAUSED,
        isPaused: true,
      });
    });
  };

  const openPanel = (panel) => {
    setActivePanel(panel);
    setScreen(panel);
  };

  const closePanel = () => {
    setActivePanel(null);
    setScreen("trial");
  };

  const closeEventOverlay = () => {
    if (pendingEventOverlay) {
      setDismissedOverlayId(pendingEventOverlay.id);
    }
  };

  const playOrTargetCard = (cardId) => {
    const status = scenario.rules.getCardPlayStatus(game, cardId);
    if (status.reason === "target_required" && status.canSelectTarget) {
      setPendingTargetCardId(cardId);
      return;
    }
    runCommand({ type: COMMAND_TYPES.PLAY_CARD, cardId });
  };

  const confirmCardTarget = (targetId) => {
    const cardId = pendingTargetCardId;
    if (!cardId) return;
    setPendingTargetCardId(null);
    runCommand({
      type: COMMAND_TYPES.PLAY_CARD,
      cardId,
      targetId,
      ignorePause: true,
    });
  };

  if (appScreen === "intro") {
    return (
      <ResponsiveGameStage>
        <GameMusic track={musicTrack} />
        <IntroScreen onStart={() => setAppScreen("mainMenu")} />
      </ResponsiveGameStage>
    );
  }

  if (appScreen === "mainMenu") {
    return (
      <ResponsiveGameStage>
        <GameMusic track={musicTrack} />
        <MainMenuScreen
          hasSavedGame={hasSavedGame}
          hasLegacySavedGame={hasLegacySavedGame}
          t={t}
          onContinue={continueSavedGame}
          onPlayChapter={openIntroStory}
        />
      </ResponsiveGameStage>
    );
  }

  if (appScreen === "introStory") {
    return (
      <ResponsiveGameStage>
        <GameMusic track={musicTrack} />
        <IntroStoryScreen
          entry={lifeboatIntroStoryKo[introStoryIndex]}
          index={introStoryIndex}
          total={lifeboatIntroStoryKo.length}
          onNext={nextIntroStory}
          onPrev={previousIntroStory}
          onSkip={openObjectiveSelection}
          onPlay={openObjectiveSelection}
        />
      </ResponsiveGameStage>
    );
  }

  if (appScreen === "objective") {
    return (
      <ResponsiveGameStage>
        <GameMusic track={musicTrack} />
        <ObjectiveSelectionScreen
          objectives={scenario.objectives || []}
          t={t}
          onConfirm={beginTrial}
          onBack={() => setAppScreen("introStory")}
        />
      </ResponsiveGameStage>
    );
  }

  return (
    <ResponsiveGameStage>
      <GameMusic track={musicTrack} />
      <div className={cx("app-shell", debugOpen && "debug-open")}>
        <header className="app-header">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            <Anchor size={26} />
          </span>
          <div>
            <h1>{t("ui.title.game")}</h1>
            <p>{t("ui.title.chapter_1")}</p>
          </div>
        </div>

        <StatusStrip
          game={game}
          scenario={scenario}
          t={t}
          done={done}
          onOpenDetails={() => openPanel("details")}
          onCycleTimeMode={cycleTimeMode}
        />
      </header>

      <TimeControlBar
        game={game}
        t={t}
      />

      {debugAvailable && debugOpen && (
        <NarrativeDebugPanel
          game={game}
          scenario={scenario}
          onClose={() => setDebugOpen(false)}
        />
      )}

      <main className="screen-frame">
        <TrialScreen
          game={game}
          scenario={scenario}
          speechBubbles={speechBubbles}
          t={t}
          onOpenPanel={openPanel}
          onPlayCard={playOrTargetCard}
          onDiscardCard={(cardId) =>
            runCommand({ type: COMMAND_TYPES.DISCARD_CARD, cardId })
          }
        />
      </main>

      <footer className="action-bar">
        <button
          id="nav-roster"
          type="button"
          className="utility-action"
          onClick={() => openPanel("roster")}
        >
          <Users size={17} aria-hidden="true" />
          <span>{t("web.nav.roster")}</span>
        </button>
        <button
          id="nav-log"
          type="button"
          className="utility-action"
          onClick={() => openPanel("log")}
        >
          <ScrollText size={17} aria-hidden="true" />
          <span>{t("web.nav.log")}</span>
        </button>
        <button
          id="nav-judgement"
          type="button"
          className="utility-action"
          onClick={() => openPanel("judgement")}
        >
          <Scale size={17} aria-hidden="true" />
          <span>{t("web.nav.judgement")}</span>
        </button>
        <button
          id="settings-panel-btn"
          type="button"
          className="utility-action"
          onClick={() => openPanel("settings")}
        >
          <Languages size={17} aria-hidden="true" />
          <span>{t("ui.status.language")}</span>
        </button>
        {debugAvailable && (
          <button
            id="debug-toggle-btn"
            type="button"
            className={cx("utility-action", "debug-toggle", debugOpen && "active")}
            aria-controls="narrative-debug-panel"
            aria-expanded={debugOpen}
            onClick={() => setDebugOpen((current) => !current)}
          >
            <Bug size={17} aria-hidden="true" />
            <span>{t("web.nav.debug")}</span>
          </button>
        )}
        <div className="action-spacer" />
        <button id="exit-game-btn" type="button" onClick={openExitConfirm}>
          <LogOut size={18} aria-hidden="true" />
          <span>{t("ui.button.exit_game")}</span>
        </button>
        <button
          id="finish-chapter-btn"
          type="button"
          disabled={!done}
          title={t(done ? "web.finish.results" : "web.finish.reason")}
          onClick={() => openPanel("judgement")}
        >
          <Scale size={18} aria-hidden="true" />
          <span>{t(done ? "web.finish.results" : "web.finish.locked")}</span>
        </button>
        {debugAvailable && debugOpen && (
          <button
            id="next-turn-btn"
            type="button"
            className="primary-action"
            disabled={done}
            onClick={() => runCommand({ type: COMMAND_TYPES.NEXT_TURN })}
          >
            <ChevronRight size={19} aria-hidden="true" />
            <span>{t("ui.button.next_turn")}</span>
          </button>
        )}
      </footer>

      {activePanel && (
        <OverlayPanel
          title={overlayTitle(activePanel, t)}
          icon={overlayIcon(activePanel)}
          onClose={closePanel}
        >
          {activePanel === "roster" && (
            <RosterScreen game={game} scenario={scenario} t={t} />
          )}
          {activePanel === "log" && <LogScreen game={game} t={t} />}
          {activePanel === "judgement" && (
            <JudgementScreen
              game={game}
              scenario={scenario}
              t={t}
              records={trialRecords}
              onRetry={retryCurrentObjective}
              onChooseObjective={chooseAnotherObjective}
            />
          )}
          {activePanel === "details" && (
            <DetailsPanel game={game} scenario={scenario} t={t} />
          )}
          {activePanel === "settings" && (
            <SettingsPanel
              game={game}
              languageOptions={languageOptions}
              t={t}
              onLanguageChange={(language) =>
                apply((current) => setLanguage(current, language))
              }
              hasSavedGame={hasSavedGame}
              onSave={() => saveCurrentGame(game)}
              onLoad={continueSavedGame}
            />
          )}
        </OverlayPanel>
      )}

      {exitConfirmOpen && (
        <ExitConfirmDialog
          onConfirm={confirmExitToMainMenu}
          onCancel={cancelExitConfirm}
        />
      )}

      {pendingTargetCardId && (
        <CardTargetPanel
          game={game}
          card={scenario.cards.byId[pendingTargetCardId]}
          t={t}
          onSelect={confirmCardTarget}
          onCancel={() => setPendingTargetCardId(null)}
        />
      )}

      <EventOverlay
        event={eventOverlay}
        labels={{
          close: t("web.event_overlay.close"),
          nextImage: t("web.event_overlay.next_image"),
        }}
        onClose={closeEventOverlay}
      />
      </div>
    </ResponsiveGameStage>
  );
}

function IntroScreen({ onStart }) {
  return (
    <main className="intro-screen" aria-label="Game intro">
      <img
        className="intro-scene-image"
        src="/background/intro_scene.webp"
        alt=""
        aria-hidden="true"
        draggable="false"
      />
      <button
        id="start-game-btn"
        type="button"
        className="intro-start-button"
        onClick={onStart}
      >
        START
      </button>
    </main>
  );
}

function overlayTitle(panel, t) {
  if (panel === "details") {
    return t("web.panel.crisis");
  }
  if (panel === "settings") {
    return t("ui.status.language");
  }
  const navItem = NAV_ITEMS.find((item) => item.id === panel);
  return navItem ? t(navItem.labelKey) : panel;
}

function overlayIcon(panel) {
  if (panel === "details") {
    return <Gauge size={19} />;
  }
  if (panel === "settings") {
    return <Languages size={19} />;
  }
  const navItem = NAV_ITEMS.find((item) => item.id === panel);
  const Icon = navItem?.Icon || ScrollText;
  return <Icon size={19} />;
}

function OverlayPanel({ title, icon, children, onClose }) {
  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className="modal-panel" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header">
          <PanelHeader icon={icon} title={title} />
          <button type="button" className="modal-close" onClick={onClose} aria-label="닫기">
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </aside>
    </div>
  );
}

function CardTargetPanel({ game, card, t, onSelect, onCancel }) {
  if (!card) return null;
  const Icon = POWER_ICONS[card.sourcePowerId] || Eye;
  return (
    <div className="modal-backdrop card-target-backdrop" role="presentation">
      <aside
        className="card-target-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-target-title"
      >
        <header className="card-target-header">
          <span className={cx("card-target-icon", card.tier)}>
            <Icon size={18} aria-hidden="true" />
          </span>
          <div>
            <span>{t("web.card.choose_target")}</span>
            <h2 id="card-target-title">{t(card.labelKey)}</h2>
            <p>{t(card.descriptionKey)}</p>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label={t("web.card.cancel_target")}
            onClick={onCancel}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="card-target-grid">
          {game.characters.map((character) => (
            <button
              id={`target-${character.id}`}
              type="button"
              key={character.id}
              className={cx("card-target-choice", !character.alive && "dead")}
              disabled={!character.alive}
              onClick={() => onSelect(character.id)}
            >
              <img src={portraitPath(character)} alt="" aria-hidden="true" />
              <span>
                <strong>{characterName(game, character)}</strong>
                <em>{characterRole(game, character)}</em>
              </span>
              <small>
                {t("web.card.target_stats", {
                  health: character.health,
                  fear: character.fear,
                  greed: character.greed,
                  trust: character.trust,
                })}
              </small>
            </button>
          ))}
        </div>
        <footer className="card-target-footer">
          <span>{t("web.card.chain_unknown")}</span>
          <button type="button" onClick={onCancel}>
            {t("web.card.cancel_target")}
          </button>
        </footer>
      </aside>
    </div>
  );
}

function ExitConfirmDialog({ onConfirm, onCancel }) {
  return (
    <div className="modal-backdrop exit-confirm-backdrop" role="presentation">
      <aside
        className="exit-confirm-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exit-confirm-title"
      >
        <p id="exit-confirm-title">종료하시겠습니까?</p>
        <div className="exit-confirm-actions">
          <button
            id="exit-confirm-yes"
            type="button"
            className="primary-action"
            onClick={onConfirm}
          >
            예
          </button>
          <button id="exit-confirm-no" type="button" onClick={onCancel}>
            아니오
          </button>
        </div>
      </aside>
    </div>
  );
}

function NarrativeDebugPanel({ game, scenario, onClose }) {
  const entries = game.logs.slice(-6).map((entry, index) => ({
    index: Math.max(0, game.logs.length - 6) + index + 1,
    id: entry.id || entry.key,
    type: entry.type || "legacy",
    eventId: entry.eventId || "",
    storyletId: entry.storyletId || "",
    templateId: entry.templateId || "",
    actorId: entry.actorId || "",
    targetId: entry.targetId || "",
    text: formatLogEntry(game, entry, scenario),
  }));
  const memory = game.narrativeMemory || {};

  return (
    <aside
      id="narrative-debug-panel"
      className="debug-panel"
      aria-label="Narrative debug"
    >
      <header className="debug-panel-header">
        <div>
          <h2>내러티브 디버그</h2>
          <p>최근 로그 6개의 storylet/template 추적</p>
        </div>
        <button type="button" className="debug-close" onClick={onClose} aria-label="디버그 닫기">
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="debug-memory">
        <DebugMemoryChip label="storylets" value={memory.recentStoryletIds?.length || 0} />
        <DebugMemoryChip label="templates" value={memory.recentTemplateIds?.length || 0} />
        <DebugMemoryChip label="phrases" value={memory.recentPhraseIds?.length || 0} />
      </div>

      <div className="debug-log-list">
        {entries.length === 0 && <p className="debug-empty">기록 없음</p>}
        {entries.map((entry) => (
          <article className="debug-log-entry" key={`${entry.index}-${entry.id}`}>
            <div className="debug-log-title">
              <strong>#{entry.index}</strong>
              <span className={cx("debug-type", entry.type === "narrative" && "narrative")}>
                {entry.type}
              </span>
            </div>
            <div className="debug-fields">
              <DebugField label="id" value={entry.id} />
              <DebugField label="event" value={entry.eventId} />
              <DebugField label="storylet" value={entry.storyletId} />
              <DebugField label="template" value={entry.templateId} />
              <DebugField label="actor" value={entry.actorId} />
              <DebugField label="target" value={entry.targetId} />
            </div>
            <p className="debug-rendered">{entry.text}</p>
          </article>
        ))}
      </div>
    </aside>
  );
}

function DebugMemoryChip({ label, value }) {
  return (
    <span className="debug-memory-chip">
      {label} <strong>{value}</strong>
    </span>
  );
}

function DebugField({ label, value }) {
  return (
    <div className="debug-field">
      <span>{label}</span>
      <code>{value || "-"}</code>
    </div>
  );
}

function TimeControlBar({
  game,
  t,
}) {
  const simulation = game.simulation || {};
  const elapsed = simulation.elapsedSeconds || 0;
  const duration = simulation.runDurationSeconds || 1;
  const nextEventIn = Math.max(0, (simulation.nextEventAtSeconds || 0) - elapsed);
  const nextCardAt = game.cards?.nextDrawAtSeconds || simulation.nextCardDrawAtSeconds || 0;
  const nextCardIn = Math.max(0, nextCardAt - elapsed);
  const progress = `${Math.max(0, Math.min(100, (elapsed / duration) * 100))}%`;

  return (
    <section className="time-control-bar" aria-label="Simulation time controls">
      <div className="time-progress" aria-hidden="true">
        <i style={{ width: progress }} />
      </div>
      <div className="time-readout">
        <strong>
          {t("web.time.elapsed", {
            elapsed: formatDuration(elapsed),
            duration: formatDuration(duration),
          })}
        </strong>
        <span>{t("web.time.next_event", { time: formatDuration(nextEventIn) })}</span>
        <span>{t("web.time.next_card", { time: formatDuration(nextCardIn) })}</span>
      </div>
    </section>
  );
}

function currentTimeMode(simulation) {
  if (simulation.isPaused) {
    return {
      id: "paused",
      icon: Pause,
      labelKey: "web.time.pause",
    };
  }
  if (Number(simulation.timeScale || 1) === 2) {
    return {
      id: "speed-2",
      icon: FastForward,
      labelKey: "web.time.speed_2x",
    };
  }
  return {
    id: "speed-1",
    icon: Play,
    labelKey: "web.time.speed_1x",
  };
}

function StatusStrip({
  game,
  scenario,
  t,
  done,
  onOpenDetails,
  onCycleTimeMode,
}) {
  const timeMode = currentTimeMode(game.simulation || {});
  const TimeModeIcon = timeMode.icon;
  const items = STATUS_OVERVIEW.map((metric) => {
    const Icon = STATUS_ICONS[metric.icon] || Gauge;
    const status = statusParts(game, scenario, metric.id, metric.labelKey, t);
    return {
      id: metric.id,
      Icon,
      delta: scenario.rules.getBoatDelta(game, metric.id),
      ...status,
    };
  });

  return (
    <section className="status-strip" aria-label="Chapter status">
      <div className="status-controls" aria-label="Simulation controls">
        <button
          id="time-details-panel-btn"
          type="button"
          onClick={onOpenDetails}
        >
          <Gauge size={15} aria-hidden="true" />
          <span>{t("web.panel.crisis")}</span>
        </button>
        <button
          id="time-mode-cycle"
          type="button"
          className={cx("time-mode-cycle", timeMode.id)}
          disabled={done}
          onClick={onCycleTimeMode}
        >
          <TimeModeIcon size={16} aria-hidden="true" />
          <span>{t(timeMode.labelKey)}</span>
        </button>
      </div>
      {items.map(({ id, Icon, label, value, delta }) => (
        <div className={cx("status-pill", id)} key={`${label}-${value}`}>
          <Icon size={17} aria-hidden="true" />
          <span className="status-pill-text">
            <span className="status-pill-label">{label}</span>
            <span className="status-pill-value">
              {value}
              <DeltaValue delta={delta} />
            </span>
          </span>
        </div>
      ))}
    </section>
  );
}

function TrialScreen({
  game,
  scenario,
  speechBubbles,
  t,
  onOpenPanel,
  onPlayCard,
  onDiscardCard,
}) {
  const focusCharacter = selectFocusCharacter(game);

  return (
    <div className="trial-grid">
      <section className="panel survivor-panel">
        <div className="panel-title-row">
          <PanelHeader icon={<Users size={18} />} title={t("ui.panel.characters")} />
          <span className="alive-badge">
            {t("web.status.alive", { count: scenario.rules.aliveCount(game) })}
          </span>
        </div>
        <CompactRoster game={game} scenario={scenario} t={t} />
      </section>

      <section className="panel scene-panel">
        <ObjectiveHud game={game} scenario={scenario} t={t} />
        <InterventionFeedback game={game} scenario={scenario} t={t} />
        <LifeboatVisual game={game} speechBubbles={speechBubbles} t={t} />
        <CurrentFocus game={game} scenario={scenario} character={focusCharacter} t={t} />
        <section className="recent-log-panel">
          <div className="panel-title-row">
            <PanelHeader icon={<ScrollText size={18} />} title={t("web.panel.recent_log")} />
            <button
              type="button"
              className="tiny-panel-button"
              onClick={() => onOpenPanel("log")}
            >
              <span>{t("web.nav.log")}</span>
            </button>
          </div>
          <LogList game={game} limit={4} t={t} />
        </section>
      </section>

      <CardHandPanel
        game={game}
        scenario={scenario}
        t={t}
        onPlayCard={onPlayCard}
        onDiscardCard={onDiscardCard}
      />
    </div>
  );
}

function ObjectiveHud({ game, scenario, t }) {
  const objective = scenario.objectives?.find(
    (candidate) => candidate.id === game.trial?.objectiveId,
  );
  if (!objective) return null;
  const progress = scenario.rules.getObjectiveProgress(game);
  return (
    <section className={cx("objective-hud", objective.tone)} aria-label={t(objective.titleKey)}>
      <Trophy size={13} aria-hidden="true" />
      <strong>{t(objective.titleKey)}</strong>
      <span>{t(`objective.progress.${progress.stage}`)}</span>
      <em>
        {t("objective.hud.integrity", {
          value: game.trial?.trialDamage || 0,
          limit: objective.integrityLimit,
        })}
      </em>
    </section>
  );
}

function InterventionFeedback({ game, scenario, t }) {
  const intervention = game.trial?.interventions?.at(-1);
  if (!intervention) return null;
  const card = scenario.cards?.byId?.[intervention.cardId];
  const targets = (intervention.targetIds || [])
    .map((targetId) => game.characters.find((character) => character.id === targetId))
    .filter(Boolean)
    .map((character) => characterName(game, character));
  const effects = Object.entries(intervention.directEffects || {}).filter(
    ([, value]) => value === true || Number(value) !== 0,
  );
  const reactions = (game.actionEvidence || []).filter((evidence) =>
    (evidence.interventionIds || []).includes(intervention.id),
  );
  return (
    <section className="intervention-feedback" aria-live="polite">
      <strong>
        {t("feedback.intervention", {
          card: card ? t(card.labelKey) : intervention.cardId,
          target: targets.length > 0 ? targets.join(", ") : t("feedback.everyone"),
        })}
      </strong>
      <span>
        {effects
          .map(([effectId, value]) =>
            t(`result.effect.${effectId}`, { value: String(value) }),
          )
          .join(" · ") || t("feedback.no_direct_change")}
      </span>
      {reactions.length > 0 && (
        <em>
          {t("feedback.npc_response", {
            count: reactions.length,
            reaction: t(`evidence.kind.${reactions.at(-1).kind}`),
          })}
        </em>
      )}
    </section>
  );
}

function CompactRoster({ game, scenario, t }) {
  const dragScroll = useMouseDragScroll();

  return (
    <div
      className="compact-roster drag-scroll"
      ref={dragScroll.ref}
      onPointerDown={dragScroll.onPointerDown}
      onPointerMove={dragScroll.onPointerMove}
      onPointerUp={dragScroll.onPointerUp}
      onPointerCancel={dragScroll.onPointerUp}
      onPointerLeave={dragScroll.onPointerUp}
    >
      {game.characters.map((character) => (
        <article
          key={character.id}
          className={cx("compact-character", !character.alive && "dead")}
        >
          <img src={portraitPath(character)} alt="" aria-hidden="true" draggable="false" />
          <div className="compact-character-main">
            <div className="compact-character-header">
              <div>
                <h2>{characterName(game, character)}</h2>
                <p>{characterRole(game, character)}</p>
              </div>
              <CharacterBadge game={game} character={character} />
            </div>
            <div className="mini-stat-grid">
              <MiniStat
                label={t("web.stat.health")}
                value={character.health}
                delta={scenario.rules.getCharacterDelta(game, character.id, "health")}
                tone="health"
              />
              <MiniStat
                label={t("web.stat.fear")}
                value={character.fear}
                delta={scenario.rules.getCharacterDelta(game, character.id, "fear")}
                tone="fear"
              />
              <MiniStat
                label={t("web.stat.greed")}
                value={character.greed}
                delta={scenario.rules.getCharacterDelta(game, character.id, "greed")}
                tone="greed"
              />
              <MiniStat
                label={t("web.stat.trust")}
                value={character.trust}
                delta={scenario.rules.getCharacterDelta(game, character.id, "trust")}
                tone="trust"
              />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function useMouseDragScroll() {
  const ref = useRef(null);
  const drag = useRef({
    active: false,
    pointerId: null,
    startY: 0,
    scrollTop: 0,
  });

  const stopDrag = (event) => {
    const element = ref.current;
    if (!element || !drag.current.active) {
      return;
    }
    if (event?.pointerId === drag.current.pointerId && element.hasPointerCapture?.(event.pointerId)) {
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
      const element = ref.current;
      if (!element || element.scrollHeight <= element.clientHeight) {
        return;
      }
      drag.current = {
        active: true,
        pointerId: event.pointerId,
        startY: event.clientY,
        scrollTop: element.scrollTop,
      };
      element.classList.add("dragging");
      element.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event) => {
      const element = ref.current;
      if (!element || !drag.current.active || event.pointerId !== drag.current.pointerId) {
        return;
      }
      element.scrollTop = drag.current.scrollTop - (event.clientY - drag.current.startY);
      event.preventDefault();
    },
    onPointerUp: stopDrag,
  };
}

function CharacterBadge({ game, character }) {
  const badge = CHARACTER_BADGES[character.id] || {
    ko: character.alive ? "생존" : "사망",
    en: character.alive ? "Alive" : "Dead",
    tone: character.alive ? "order" : "dead",
  };
  return (
    <span className={cx("character-badge", badge.tone, !character.alive && "dead")}>
      {game.language === "en" ? badge.en : badge.ko}
    </span>
  );
}

function MiniStat({ label, value, delta, tone }) {
  const width = `${Math.max(0, Math.min(100, value))}%`;
  return (
    <div className={cx("mini-stat", tone)}>
      <span>{label}</span>
      <div className="mini-track" aria-hidden="true">
        <i style={{ width }} />
      </div>
      <StatValue value={value} delta={delta} />
    </div>
  );
}

function CardHandPanel({ game, scenario, t, onPlayCard, onDiscardCard }) {
  const hand = game.cards?.hand || [];
  const cardsById = scenario.cards?.byId || {};
  const disabled = scenario.rules.isJudgementDone(game) || game.simulation?.isPaused;

  return (
    <section className="panel card-hand-panel">
      <div className="panel-title-row">
        <PanelHeader icon={<Scale size={18} />} title={t("web.card.hand")} />
        {game.simulation?.isPaused && (
          <span className="card-paused-chip">{t("web.card.paused")}</span>
        )}
      </div>
      <div className="card-pile-status">
        {t("web.card.pile_counts", {
          draw: game.cards?.drawPile?.length || 0,
          discard: game.cards?.discardPile?.length || 0,
          exhaust: game.cards?.exhaustPile?.length || 0,
        })}
      </div>
      <div className="card-list">
        {hand.length === 0 && <p className="empty-card-hand">{t("web.card.empty")}</p>}
        {hand.map((cardId) => {
          const card = cardsById[cardId];
          const Icon = POWER_ICONS[card?.sourcePowerId] || Scale;
          const playStatus = scenario.rules.getCardPlayStatus(game, cardId);
          const cardActionable = playStatus.canPlay || playStatus.canSelectTarget;
          const costLabel = card
            ? t(card.tier === "major" ? "web.card.cost_major" : "web.card.cost_minor", {
                cost: card.powerCost || 1,
              })
            : "";
          return (
            <div className="card-slot" key={cardId}>
              <button
                id={`card-${cardId}`}
                type="button"
                className={cx("card-button", card?.tier)}
                title={card ? t(card.descriptionKey) : cardId}
                disabled={!cardActionable}
                onClick={() => onPlayCard(cardId)}
              >
                <span className="card-button-header">
                  <Icon size={17} aria-hidden="true" />
                  <strong>{card ? t(card.labelKey) : cardId}</strong>
                  <em>{card?.rarity || ""}</em>
                </span>
                <span className="card-description">
                  {card ? t(card.descriptionKey) : ""}
                </span>
                <span className="card-economy">
                  <b>{costLabel}</b>
                  {card?.exhaustOnPlay && <i>{t("web.card.exhaust")}</i>}
                  {card?.targetPolicy === "player_single" && (
                    <i>{t("web.card.target_manual")}</i>
                  )}
                  {playStatus.cooldownRemaining > 0 && (
                    <i>{t("web.card.cooldown", { seconds: playStatus.cooldownRemaining })}</i>
                  )}
                </span>
              </button>
              <button
                type="button"
                className="card-discard"
                aria-label={t("web.card.discard_named", {
                  card_key: card?.labelKey || cardId,
                })}
                title={t("web.card.discard")}
                disabled={disabled || !card}
                onClick={() => onDiscardCard(cardId)}
              >
                <Trash2 size={12} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function RosterScreen({ game, scenario, t }) {
  return (
    <section className="wide-screen">
      <PanelHeader icon={<Users size={18} />} title={t("ui.panel.characters")} />
      <div className="character-grid">
        {game.characters.map((character) => (
          <CharacterCard
            key={character.id}
            game={game}
            scenario={scenario}
            character={character}
            t={t}
          />
        ))}
      </div>
    </section>
  );
}

function LogScreen({ game, t }) {
  return (
    <section className="wide-screen">
      <PanelHeader icon={<ScrollText size={18} />} title={t("web.nav.log")} />
      <LogList game={game} t={t} />
    </section>
  );
}

function JudgementScreen({
  game,
  scenario,
  t,
  records,
  onRetry,
  onChooseObjective,
}) {
  const evaluation = game.trial?.evaluation;
  const objective = scenario.objectives?.find(
    (candidate) => candidate.id === game.trial?.objectiveId,
  );
  const summary = evaluation ? buildTrialResultSummary(game, scenario) : null;
  const objectiveRecord = records?.objectives?.[game.trial?.objectiveId] || null;
  const isNewBest = Boolean(
    records?.lastRun?.isNewBest &&
      records.lastRun.objectiveId === game.trial?.objectiveId &&
      Number(records.lastRun.seed || 0) === Number(game.rngSeed || 0),
  );
  return (
    <section className="wide-screen judgement-screen">
      <PanelHeader icon={<Scale size={18} />} title={t("web.nav.judgement")} />
      {!scenario.rules.isJudgementDone(game) && <p className="pending-text">{t("web.judgement.pending")}</p>}
      {summary && objective && (
        <>
        <section className={cx("result-summary", evaluation.success ? "success" : "failure")}>
          <div className="result-grade">
            <Trophy size={24} aria-hidden="true" />
            <strong>{evaluation.grade}</strong>
          </div>
          <div>
            <span>{t(objective.titleKey)}</span>
            <h3>
              {t(
                evaluation.success
                  ? "objective.result.success"
                  : "objective.result.failure",
              )}
            </h3>
            <p>
              {t("objective.result.score", {
                score: evaluation.finalScore,
                grade: evaluation.grade,
              })}
            </p>
          </div>
          <div className="result-breakdown">
            <span>{t("objective.result.base", { value: evaluation.baseScore })}</span>
            <span>{t("objective.result.bonus", { value: evaluation.bonusScore })}</span>
            <span>{t("objective.result.damage", { value: evaluation.trialDamage })}</span>
            <span>{t("objective.result.evidence", { count: game.actionEvidence?.length || 0 })}</span>
          </div>
        </section>

        <div className={cx("result-record", isNewBest && "new-best")}>
          <Trophy size={15} aria-hidden="true" />
          <strong>
            {isNewBest ? t("result.record.new_best") : t("result.record.best")}
          </strong>
          <span>
            {objectiveRecord?.best
              ? t("result.record.value", {
                  score: objectiveRecord.best.score,
                  grade: objectiveRecord.best.grade,
                  plays: objectiveRecord.plays,
                  successes: objectiveRecord.successes,
                })
              : t("result.record.first")}
          </span>
        </div>

        <div className="result-audit-grid">
          <section className="result-panel result-check-panel">
            <header>
              <h4>{t("result.section.conditions")}</h4>
              <span>
                {t("result.conditions.count", {
                  passed: summary.mandatoryChecks.filter((check) => check.passed).length,
                  total: summary.mandatoryChecks.length,
                })}
              </span>
            </header>
            <ResultCheckList
              checks={summary.mandatoryChecks}
              objectiveId={summary.objectiveId}
              kind="mandatory"
              t={t}
            />
            <h5>{t("result.section.bonus")}</h5>
            <ResultCheckList
              checks={summary.bonusChecks}
              objectiveId={summary.objectiveId}
              kind="bonus"
              t={t}
            />
            <div className="result-metrics">
              {Object.entries(evaluation.metrics || {}).map(([metricId, value]) => (
                <span key={metricId}>
                  {t(`result.metric.${metricId}`)} <strong>{formatResultNumber(value)}</strong>
                </span>
              ))}
            </div>
          </section>

          <section className="result-panel result-final-state">
            <header>
              <h4>{t("result.section.final_state")}</h4>
              <span>{t(`result.end_reason.${summary.finalState.endReason}`)}</span>
            </header>
            <div className="result-state-grid">
              <ResultStateValue
                label={t("result.state.survivors")}
                value={`${summary.finalState.aliveCount}/${summary.finalState.totalCount}`}
              />
              <ResultStateValue
                label={t("result.state.time")}
                value={formatResultTime(summary.finalState.elapsedSeconds)}
              />
              <ResultStateValue label={t("result.state.water")} value={summary.finalState.water} />
              <ResultStateValue label={t("result.state.food")} value={summary.finalState.food} />
              <ResultStateValue label={t("result.state.stability")} value={summary.finalState.stability} />
              <ResultStateValue label={t("result.state.hull")} value={summary.finalState.hullDamage} />
              <ResultStateValue label={t("result.state.ingress")} value={`${summary.finalState.waterIngress}/10`} />
              <ResultStateValue label={t("result.state.rescue")} value={`${summary.finalState.rescueChance}%`} />
              <ResultStateValue label={t("result.state.crisis")}
                value={`${summary.finalState.finalCrisisIndex} / ${summary.finalState.peakCrisisIndex}`} />
              <ResultStateValue label={t("result.state.trust")} value={summary.finalState.averageTrust} />
            </div>
            <div className="result-agency-summary">
              {Object.entries(summary.agencyCounts).map(([agency, count]) => (
                <span key={agency}>
                  {t(`evidence.agency.${agency}`)} {count}
                </span>
              ))}
            </div>
          </section>
        </div>

        <section className="result-panel result-character-report">
          <header>
            <h4>{t("result.section.characters")}</h4>
            <span>{t("result.characters.help")}</span>
          </header>
          <div className="result-character-list">
            {summary.characters.map((row) => (
              <ResultCharacterDetails
                key={row.id}
                game={game}
                row={row}
                summary={summary}
                t={t}
              />
            ))}
          </div>
        </section>

        <details className="result-panel result-chain-report" open>
          <summary>
            <strong>{t("result.section.interventions")}</strong>
            <span>
              {t("result.interventions.count", {
                count: summary.interventions.length,
                unexpected: summary.unexpectedReactionCount,
              })}
            </span>
          </summary>
          <div className="result-chain-list">
            {summary.interventions.length === 0 && (
              <p className="result-empty">{t("result.interventions.none")}</p>
            )}
            {summary.interventions.map((intervention) => (
              <ResultIntervention
                key={intervention.id}
                game={game}
                intervention={intervention}
                t={t}
              />
            ))}
          </div>
        </details>

        <details className="result-panel result-damage-report">
          <summary>
            <strong>{t("result.section.damage")}</strong>
            <span>{t("objective.result.damage", { value: evaluation.trialDamage })}</span>
          </summary>
          <div className="result-damage-list">
            {summary.damageLedger.length === 0 && (
              <p className="result-empty">{t("result.damage.none")}</p>
            )}
            {summary.damageLedger.map((damage) => {
              const card = scenario.cards?.byId?.[damage.cardId];
              const character = game.characters.find(
                (candidate) => candidate.id === damage.characterId,
              );
              return (
                <div key={damage.id} className="result-damage-row">
                  <time>{formatResultTime(damage.elapsedSeconds)}</time>
                  <span>{t(`result.damage.${damage.reason}`)}</span>
                  {card && <em>{t(card.labelKey)}</em>}
                  {character && <em>{characterName(game, character)}</em>}
                  <strong>-{damage.points}</strong>
                </div>
              );
            })}
          </div>
        </details>

        <section className="result-next-challenge">
          <Sparkles size={17} aria-hidden="true" />
          <div>
            <strong>{t("result.next_challenge")}</strong>
            <span>{t(`result.challenge.${summary.nextChallengeId}`)}</span>
          </div>
        </section>
        </>
      )}
      {evaluation && (
        <div className="result-actions">
          <button type="button" className="primary-action" onClick={onRetry}>
            <Sparkles size={15} aria-hidden="true" />
            {t("result.retry_same")}
          </button>
          <button type="button" onClick={onChooseObjective}>
            {t("result.choose_objective")}
          </button>
        </div>
      )}
    </section>
  );
}

function ResultCheckList({ checks, objectiveId, kind, t }) {
  return (
    <ul className="result-check-list">
      {checks.map((check) => (
        <li className={check.passed ? "passed" : "failed"} key={`${kind}-${check.id}`}>
          <span aria-hidden="true">{check.passed ? "✓" : "×"}</span>
          <span>{t(`result.check.${objectiveId}.${check.id}`)}</span>
        </li>
      ))}
    </ul>
  );
}

function ResultStateValue({ label, value }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ResultCharacterDetails({ game, row, summary, t }) {
  const character = row.character;
  const evidence = row.primaryEvidence.length > 0 ? row.primaryEvidence : row.evidence;
  const disposition = character.disposition || {};
  const profile = row.profile || {};
  return (
    <details className="result-character-details">
      <summary>
        <div>
          <strong>{characterName(game, character)}</strong>
          <span>
            {characterRole(game, character)} · {t(`fate.${row.fate}`)}
          </span>
        </div>
        <span className={cx("judgement-badge", character.alive ? "alive" : "dead")}>
          {character.judgement ? characterJudgement(game, character) : t("judgement.unjudged")}
        </span>
        <em>{t("result.evidence.count", { count: row.evidence.length })}</em>
      </summary>
      <div className="result-character-body">
        <div className="result-hidden-profile">
          <strong>{t("result.profile.title")}</strong>
          <span>{t(`result.profile.${profile.profileId || "legacy"}`)}</span>
          <span>{t("result.trait.self_interest")} {formatResultNumber(disposition.selfInterest)}</span>
          <span>{t("result.trait.empathy")} {formatResultNumber(disposition.empathy)}</span>
          <span>{t("result.trait.nerve")} {formatResultNumber(disposition.nerve)}</span>
          <span>{t("result.trait.dominance")} {formatResultNumber(disposition.dominance)}</span>
          <span>{t("result.trait.resilience")} {formatResultNumber(profile.resilience)}</span>
          <span>{t("result.trait.adaptability")} {formatResultNumber(profile.adaptability)}</span>
          <span>{t("result.trait.sacrifice")} {formatResultNumber(profile.sacrificeWillingness)}</span>
        </div>
        <div className="result-evidence-list">
          {evidence.length === 0 && (
            <p className="result-empty">{t("result.evidence.none")}</p>
          )}
          {evidence.map((item) => {
            const linkedCards = summary.interventions.filter((intervention) =>
              (item.interventionIds || []).includes(intervention.id),
            );
            return (
              <div className="result-evidence-row" key={item.id}>
                <time>{formatResultTime(item.elapsedSeconds)}</time>
                <strong>{t(`evidence.kind.${item.kind}`)}</strong>
                <span>{t(`evidence.agency.${item.agency}`)} · {t("result.evidence.severity", { value: item.severity })}</span>
                {linkedCards.length > 0 && (
                  <em>
                    {t("result.evidence.after_card", {
                      card: linkedCards
                        .map((intervention) =>
                          intervention.card ? t(intervention.card.labelKey) : intervention.cardId,
                        )
                        .join(", "),
                    })}
                  </em>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}

function ResultIntervention({ game, intervention, t }) {
  const targetNames = intervention.targetIds
    .map((targetId) => game.characters.find((character) => character.id === targetId))
    .filter(Boolean)
    .map((character) => characterName(game, character));
  const unexpectedIds = new Set(
    intervention.unexpectedReactions.map((reaction) => reaction.id),
  );
  return (
    <article className="result-chain-item">
      <header>
        <time>{formatResultTime(intervention.elapsedSeconds)}</time>
        <strong>
          {intervention.card ? t(intervention.card.labelKey) : intervention.cardId}
        </strong>
        {targetNames.length > 0 && <span>→ {targetNames.join(", ")}</span>}
        <em>{t("result.intervention.integrity", { value: intervention.integrityCost })}</em>
      </header>
      <div className="result-effect-list">
        {intervention.directEffects.map((effect) => (
          <span key={effect.id}>
            {t(`result.effect.${effect.id}`, { value: String(effect.value) })}
          </span>
        ))}
      </div>
      <div className="result-reaction-list">
        {intervention.reactions.length === 0 && (
          <span className="muted">{t("result.intervention.no_reaction")}</span>
        )}
        {intervention.reactions.map((reaction) => {
          const actor = game.characters.find(
            (character) => character.id === reaction.actorId,
          );
          return (
            <span className={unexpectedIds.has(reaction.id) ? "unexpected" : ""} key={reaction.id}>
              {unexpectedIds.has(reaction.id) && <b>{t("result.intervention.unexpected")}</b>}
              {actor ? characterName(game, actor) : reaction.actorId}: {t(`evidence.kind.${reaction.kind}`)}
              <small>{t(`evidence.agency.${reaction.agency}`)}</small>
            </span>
          );
        })}
      </div>
    </article>
  );
}

function formatResultTime(seconds) {
  const safeSeconds = Math.max(0, Math.round(Number(seconds || 0)));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

function formatResultNumber(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric) : "-";
}

function DetailsPanel({ game, scenario, t }) {
  return (
    <section className="details-panel">
      <div className="details-grid">
        <div className="details-block">
          <PanelHeader icon={<Gauge size={18} />} title={t("web.panel.crisis")} />
          <div className="meter-grid">
            {scenario.meters.crisis.map((meter) => (
              <ScenarioMeter
                key={meter.id}
                game={game}
                scenario={scenario}
                meter={meter}
                t={t}
              />
            ))}
          </div>
        </div>
        <div className="details-block">
          <PanelHeader icon={<Package size={18} />} title={t("web.panel.supplies")} />
          <div className="meter-grid">
            {scenario.meters.support.map((meter) => (
              <ScenarioMeter
                key={meter.id}
                game={game}
                scenario={scenario}
                meter={meter}
                t={t}
              />
            ))}
          </div>
        </div>
      </div>
      <p className="boat-guide">{t("web.guide.color")}</p>
    </section>
  );
}

function SettingsPanel({
  game,
  languageOptions,
  t,
  onLanguageChange,
  hasSavedGame,
  onSave,
  onLoad,
}) {
  return (
    <section className="settings-panel">
      <label className="language-select">
        <Languages size={18} aria-hidden="true" />
        <span>{t("ui.status.language")}</span>
        <select
          aria-label={t("ui.status.language")}
          value={game.language}
          onChange={(event) => onLanguageChange(event.target.value)}
        >
          {languageOptions.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <div className="save-actions">
        <button id="save-game-btn" type="button" onClick={onSave}>
          <Save size={16} aria-hidden="true" />
          <span>{t("web.save")}</span>
        </button>
        <button id="load-game-btn" type="button" disabled={!hasSavedGame} onClick={onLoad}>
          <FolderOpen size={16} aria-hidden="true" />
          <span>{t("web.continue")}</span>
        </button>
      </div>
    </section>
  );
}

function CharacterCard({ game, scenario, character, t }) {
  const statusKey = character.alive
    ? "ui.character.status_alive"
    : "ui.character.status_dead";

  return (
    <article className={cx("character-card", !character.alive && "dead")}>
      <header>
        <div>
          <h2>{characterName(game, character)}</h2>
          <p>{characterRole(game, character)}</p>
        </div>
        <span className={cx("status-token", character.alive ? "alive" : "dead")}>
          {t(statusKey)}
        </span>
      </header>

      <div className="stat-stack">
        <StatBar game={game} scenario={scenario} character={character} stat="health" label={t("web.stat.health")} />
        <StatBar game={game} scenario={scenario} character={character} stat="fear" label={t("web.stat.fear")} />
        <StatBar game={game} scenario={scenario} character={character} stat="greed" label={t("web.stat.greed")} />
        <StatBar game={game} scenario={scenario} character={character} stat="trust" label={t("web.stat.trust")} />
        <StatBar game={game} scenario={scenario} character={character} stat="morality" label={t("web.stat.morality")} />
        <StatBar game={game} scenario={scenario} character={character} stat="influence" label={t("web.stat.influence")} />
      </div>

      <div className="character-flags">
        {character.has_hidden_resource && <span>{t("web.status.hidden")}</span>}
        {Number(character.protected_until_turn || 0) >= Number(game.boat.turn || 0) && (
          <span>{t("web.status.protected")}</span>
        )}
        <MetricChip
          label={t("web.evidence.count")}
          value={(game.actionEvidence || []).filter(
            (evidence) => evidence.actorId === character.id && evidence.observed,
          ).length}
        />
        <MetricChip label={t("web.social.target_label")} value={character.target_pressure || 0} delta={scenario.rules.getCharacterDelta(game, character.id, "target_pressure")} />
        <MetricChip label={t("web.social.accusation")} value={character.accusation_score || 0} delta={scenario.rules.getCharacterDelta(game, character.id, "accusation_score")} />
        <span>
          {t("web.social.allies", {
            names: formatCharacterNames(game, character.alliances, t),
          })}
        </span>
        <span>
          {t("web.social.enemies", {
            names: formatCharacterNames(game, character.enemies, t),
          })}
        </span>
      </div>

      {scenario.rules.isJudgementDone(game) && (
        <div className="character-judgement">
          {t("ui.character.judgement", {
            judgement: characterJudgement(game, character),
          })}
        </div>
      )}
    </article>
  );
}

function StatBar({ game, scenario, character, stat, label }) {
  const delta = scenario.rules.getCharacterDelta(game, character.id, stat);
  const value = character[stat];
  return (
    <div className="stat-row">
      <div className="stat-label">
        <span>{label}</span>
        <StatValue value={value} delta={delta} />
      </div>
      <div className="stat-track" aria-hidden="true">
        <span style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function formatCharacterNames(game, ids = [], t) {
  const names = ids
    .map((id) => game.characters.find((character) => character.id === id))
    .filter(Boolean)
    .map((character) => characterName(game, character));
  return names.length > 0 ? names.join(", ") : t("web.social.none");
}

function ScenarioMeter({ game, scenario, meter, t }) {
  const value = scenarioMetricValue(game, scenario, meter.id);
  const label = t(meter.labelKey, { [meter.valueParam || "value"]: value });
  return (
    <Meter
      label={label}
      value={value}
      max={meter.max}
      delta={scenario.rules.getBoatDelta(game, meter.id)}
    />
  );
}

function scenarioMetricValue(game, scenario, id) {
  if (id === "alive_count") {
    return scenario.rules.aliveCount(game);
  }
  return Number(game.boat?.[id] || 0);
}

function statusParts(game, scenario, id, labelKey, t) {
  const text = statusText(game, scenario, id, labelKey, t);
  const [label, ...valueParts] = text.split(/[:：]/);
  return {
    label: label.trim(),
    value: valueParts.join(":").trim() || text.trim(),
  };
}

function statusText(game, scenario, id, labelKey, t) {
  if (id === "turn") {
    return t(labelKey, {
      turn: game.boat.turn,
      max_turn: game.boat.max_turn,
    });
  }
  if (id === "water") {
    return t(labelKey, { water: game.boat.water });
  }
  if (id === "food") {
    return t(labelKey, { food: game.boat.food });
  }
  if (id === "stability") {
    return t(labelKey, { stability: game.boat.stability });
  }
  if (id === "rescue_chance") {
    return t(labelKey, { rescue: game.boat.rescue_chance });
  }
  if (id === "minor_power") {
    return t(labelKey, {
      minor: game.boat.minor_power,
      max_minor: game.boat.max_minor_power,
    });
  }
  if (id === "major_power") {
    return t(labelKey, { major: game.boat.major_power });
  }
  return t(labelKey, { value: scenarioMetricValue(game, scenario, id) });
}

function formatDuration(seconds) {
  const safeSeconds = Math.max(0, Math.floor(Number(seconds || 0)));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function StatValue({ value, delta }) {
  return (
    <span className={cx("stat-value", delta > 0 && "up", delta < 0 && "down")}>
      {value}
      <DeltaValue delta={delta} />
    </span>
  );
}

function DeltaValue({ delta }) {
  if (!delta) {
    return null;
  }
  return (
    <span className={cx("delta-value", delta > 0 && "up", delta < 0 && "down")}>
      ({delta > 0 ? "+" : ""}
      {delta})
    </span>
  );
}

function MetricChip({ label, value, delta }) {
  return (
    <span className="metric-chip">
      {label} <StatValue value={value} delta={delta} />
    </span>
  );
}

function LogList({ game, limit, t }) {
  const listRef = useRef(null);
  const startIndex = limit ? Math.max(0, game.logs.length - limit) : 0;
  const entries = game.logs.slice(startIndex);
  const translateLog = t || ((key, params) => translate(game, key, params));

  useEffect(() => {
    const list = listRef.current;
    if (!list) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      list.scrollTop = list.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [game.logs.length, limit]);

  return (
    <div className="log-list" ref={listRef}>
      {entries.map((entry, index) => (
        <div
          className={cx("log-entry", isDeathLogEntry(entry) && "death-log-entry")}
          key={`${entry.key || entry.id}-${startIndex + index}`}
        >
          {isDeathLogEntry(entry) && (
            <DeathLogAlert game={game} entry={entry} t={translateLog} />
          )}
          <div className="log-entry-text">{formatLogEntry(game, entry)}</div>
        </div>
      ))}
    </div>
  );
}

function DeathLogAlert({ game, entry, t }) {
  const name = deathLogTargetName(game, entry);
  return (
    <div className="death-log-alert" role="status">
      <Skull size={18} aria-hidden="true" />
      <strong>{t("web.log.death_alert", { name })}</strong>
    </div>
  );
}

function isDeathLogEntry(entry) {
  return (
    entry?.eventId === "death" ||
    entry?.id === "log.death" ||
    entry?.key === "log.death"
  );
}

function deathLogTargetName(game, entry) {
  const target = game.characters.find((character) => character.id === entry.targetId);
  if (target) {
    return characterName(game, target);
  }
  if (entry.params?.name_key) {
    return translate(game, entry.params.name_key);
  }
  return entry.params?.name || translate(game, "web.log.unknown_deceased");
}

function LifeboatVisual({ game, speechBubbles, t }) {
  const bubblesByCharacter = mapSpeechBubblesByCharacter(speechBubbles);
  const presentation = deriveLifeboatScenePresentation(game);
  const sceneLabel = presentation.labelKey ? t(presentation.labelKey) : "";
  const [boatMotionProfile] = useState(() =>
    createBoatMotionProfile(game.rngSeed),
  );

  return (
    <div
      className={cx("boat-visual", ...presentation.classNames)}
      role="img"
      aria-label={sceneLabel
        ? `${t("web.panel.lifeboat")} · ${sceneLabel}`
        : t("web.panel.lifeboat")}
      data-scene-event={presentation.latestEventId || undefined}
      style={{
        "--flood-level": presentation.floodLevel,
        "--flood-height": `${8 + presentation.floodLevel * 38}%`,
      }}
    >
      <div className="night-sky-layer" aria-hidden="true">
        <div className="night-sky-track">
          <img
            className="night-sky-tile"
            src="/background/night_sky_clouds_loop.webp"
            alt=""
            width="1280"
            height="640"
            draggable="false"
          />
          <img
            className="night-sky-tile mirrored"
            src="/background/night_sky_clouds_loop.webp"
            alt=""
            width="1280"
            height="640"
            draggable="false"
          />
          <img
            className="night-sky-tile"
            src="/background/night_sky_clouds_loop.webp"
            alt=""
            width="1280"
            height="640"
            draggable="false"
          />
          <img
            className="night-sky-tile mirrored"
            src="/background/night_sky_clouds_loop.webp"
            alt=""
            width="1280"
            height="640"
            draggable="false"
          />
        </div>
      </div>
      <div className="moon-layer" aria-hidden="true">
        <img
          src="/background/moon_cutout.webp"
          alt=""
          width="256"
          height="256"
          draggable="false"
        />
      </div>
      <div className="night-ocean-layer ocean-far" aria-hidden="true">
        <img
          src="/background/night_ocean_horizon.webp"
          alt=""
          width="1280"
          height="640"
          draggable="false"
        />
      </div>
      <div className="night-ocean-layer ocean-near" aria-hidden="true">
        <img
          src="/background/night_ocean_horizon.webp"
          alt=""
          width="1280"
          height="640"
          draggable="false"
        />
      </div>
      <div className="horizon-haze" aria-hidden="true" />
      <div className="sea-glow" aria-hidden="true" />
      <div className="scene-rescue-beacon" aria-hidden="true" />
      <div className="scene-lightning" aria-hidden="true" />
      <div className="scene-impact-vignette" aria-hidden="true" />
      <div className="boat-stage" style={boatMotionProfile.style}>
        <img
          className="boat-asset"
          src="/background/lifeboat_low_angle.webp"
          alt=""
          width="1152"
          height="428"
          aria-hidden="true"
          draggable="false"
        />
        {game.characters.map((character) => {
          const position = SCENE_POSITIONS[character.id] || {
            left: 50,
            top: 50,
            scale: 1,
            depth: 4,
          };
          const speechBubble = bubblesByCharacter.get(character.id);
          return (
            <div
              key={character.id}
              className={cx(
                "boat-person",
                speechBubble && "speaking",
                !character.alive && "dead",
                characterDepartureClass(character),
              )}
              style={{
                left: `${position.left}%`,
                top: `${position.top}%`,
                "--character-scale": position.scale,
                "--character-depth": position.depth,
              }}
            >
              <SpeechBubbleLayer bubble={speechBubble} />
              <div className="boat-character-figure" aria-hidden="true">
                <img
                  className="boat-character-portrait"
                  src={boatPortraitPath(character)}
                  alt=""
                  draggable="false"
                />
                <img
                  className="boat-character-body"
                  src={characterBoatBodyPath(character)}
                  alt=""
                  draggable="false"
                />
              </div>
              <span>{characterName(game, character)}</span>
            </div>
          );
        })}
      </div>
      <div className="scene-flood-water" aria-hidden="true" />
      {sceneLabel && <span className="scene-condition-label">{sceneLabel}</span>}
    </div>
  );
}

function mapSpeechBubblesByCharacter(speechBubbles) {
  const items = speechBubbles?.items || [];
  const byCharacter = new Map();
  items.forEach((item) => {
    if (!byCharacter.has(item.characterId)) {
      byCharacter.set(item.characterId, item);
    }
  });
  return byCharacter;
}

function CurrentFocus({ game, scenario, character, t }) {
  if (!character) {
    return null;
  }
  return (
    <section className="current-focus">
      <span className="focus-kicker">{game.language === "en" ? "Current Focus" : "현재 주시"}</span>
      <img src={portraitPath(character)} alt="" aria-hidden="true" draggable="false" />
      <div>
        <h2>
          {characterName(game, character)}
          <span>· {characterRole(game, character)}</span>
        </h2>
        <p>{focusReaction(game, character)}</p>
        <div className="focus-stats">
          <MetricChip
            label={t("web.social.target_label")}
            value={character.target_pressure || 0}
            delta={scenario.rules.getCharacterDelta(game, character.id, "target_pressure")}
          />
          <MetricChip
            label={t("web.social.accusation")}
            value={character.accusation_score || 0}
            delta={scenario.rules.getCharacterDelta(game, character.id, "accusation_score")}
          />
        </div>
      </div>
    </section>
  );
}

function selectFocusCharacter(game) {
  const alive = game.characters.filter((character) => character.alive);
  const candidates = alive.length > 0 ? alive : game.characters;
  return [...candidates].sort((a, b) => focusScore(b) - focusScore(a))[0];
}

function focusScore(character) {
  return (
    Number(character.target_pressure || 0) * 2 +
    Number(character.accusation_score || 0) +
    Number(character.greed || 0) +
    Number(character.fear || 0) -
    Number(character.trust || 0) * 0.3
  );
}

function focusReaction(game, character) {
  const ko = game.language !== "en";
  if (!character.alive) {
    return ko
      ? "더 이상 심판에 응답하지 않습니다."
      : "No longer responds to the trial.";
  }
  if (character.greed >= 75) {
    return ko
      ? "개인 보급품을 지키려는 반응이 가장 강합니다."
      : "Likely reaction: will protect personal resources.";
  }
  if (character.fear >= 70) {
    return ko
      ? "공포가 높아 작은 의심에도 크게 흔들립니다."
      : "Likely reaction: fear makes every doubt sharper.";
  }
  if (character.trust <= 30) {
    return ko
      ? "신뢰가 낮아 표적이 되기 쉽습니다."
      : "Likely reaction: low trust makes them an easy target.";
  }
  if (character.morality >= 75) {
    return ko
      ? "약자를 보호하려는 선택을 할 가능성이 높습니다."
      : "Likely reaction: will try to protect the vulnerable.";
  }
  return ko
    ? "상황 변화에 따라 빠르게 입장을 바꿀 수 있습니다."
    : "Likely reaction: may shift quickly as pressure changes.";
}

function portraitPath(character) {
  return PORTRAIT_PATHS[character.id] || "/character/portrait/portrait_nox_hooded_man.webp";
}

function characterBodyPath(character) {
  return CHARACTER_BODY_PATHS[character.id] || "/character/base-cutout/nox_hooded_man.webp";
}

function boatPortraitPath(character) {
  return BOAT_PORTRAIT_PATHS[character.id] || "/character/boat-portrait/portrait_nox_hooded_man.webp";
}

function characterBoatBodyPath(character) {
  return BOAT_CHARACTER_BODY_PATHS[character.id] || "/character/boat-cutout/nox_hooded_man.webp";
}

function Meter({ label, value, max, delta = 0 }) {
  const width = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
  return (
    <div className="meter">
      <div className="meter-label">
        <span>{label}</span>
        <DeltaValue delta={delta} />
      </div>
      <div className="meter-track">
        <span style={{ width }} />
      </div>
    </div>
  );
}

function PanelHeader({ icon, title }) {
  return (
    <div className="panel-header">
      <span aria-hidden="true">{icon}</span>
      <h2>{title}</h2>
    </div>
  );
}
