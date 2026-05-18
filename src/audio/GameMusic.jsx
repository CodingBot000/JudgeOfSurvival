import { useCallback, useEffect, useRef } from "react";

const RESUME_EVENTS = ["pointerdown", "keydown", "touchstart"];

export function GameMusic({ track }) {
  const audioRef = useRef(null);
  const trackRef = useRef(track);

  useEffect(() => {
    trackRef.current = track;
  }, [track]);

  const updateDebugState = useCallback((blocked = false) => {
    if (typeof window === "undefined") {
      return;
    }

    const audio = audioRef.current;
    const currentTrack = trackRef.current;
    window.__game_music_state = {
      blocked,
      paused: audio ? audio.paused : true,
      src: currentTrack?.src || "",
      trackId: currentTrack?.id || "",
    };
  }, []);

  const playActiveAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !trackRef.current) {
      return;
    }

    const playPromise = audio.play();
    if (playPromise?.catch) {
      playPromise
        .then(() => updateDebugState(false))
        .catch(() => updateDebugState(true));
      return;
    }

    updateDebugState(false);
  }, [updateDebugState]);

  useEffect(() => {
    if (!track) {
      audioRef.current?.pause();
      audioRef.current = null;
      updateDebugState(false);
      return undefined;
    }

    const audio = new Audio(track.src);
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = track.volume ?? 0.72;
    audioRef.current = audio;

    const syncDebugState = () => updateDebugState(false);
    audio.addEventListener("play", syncDebugState);
    audio.addEventListener("pause", syncDebugState);
    audio.addEventListener("error", syncDebugState);

    playActiveAudio();

    return () => {
      audio.pause();
      audio.removeEventListener("play", syncDebugState);
      audio.removeEventListener("pause", syncDebugState);
      audio.removeEventListener("error", syncDebugState);
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
      updateDebugState(false);
    };
  }, [playActiveAudio, track, updateDebugState]);

  useEffect(() => {
    if (!track) {
      return undefined;
    }

    const resume = () => playActiveAudio();
    const resumeWhenVisible = () => {
      if (!document.hidden) {
        playActiveAudio();
      }
    };

    for (const eventName of RESUME_EVENTS) {
      window.addEventListener(eventName, resume, { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", resumeWhenVisible);

    return () => {
      for (const eventName of RESUME_EVENTS) {
        window.removeEventListener(eventName, resume, { capture: true });
      }
      document.removeEventListener("visibilitychange", resumeWhenVisible);
    };
  }, [playActiveAudio, track]);

  return null;
}
