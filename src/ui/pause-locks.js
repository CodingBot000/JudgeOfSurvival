export function resolvePauseLockTransition({
  previousLockCount,
  nextLockCount,
  isPaused,
  resumeAfterLocks,
}) {
  if (previousLockCount === 0 && nextLockCount > 0) {
    const wasRunning = !isPaused;
    return {
      shouldPause: wasRunning,
      shouldResume: false,
      resumeAfterLocks: wasRunning,
    };
  }

  if (previousLockCount > 0 && nextLockCount === 0) {
    return {
      shouldPause: false,
      shouldResume: Boolean(resumeAfterLocks),
      resumeAfterLocks: false,
    };
  }

  return {
    shouldPause: false,
    shouldResume: false,
    resumeAfterLocks: Boolean(resumeAfterLocks),
  };
}
