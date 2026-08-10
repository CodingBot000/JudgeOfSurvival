import assert from "node:assert/strict";
import { resolvePauseLockTransition } from "../src/ui/pause-locks.js";

const runningOpen = resolvePauseLockTransition({
  previousLockCount: 0,
  nextLockCount: 1,
  isPaused: false,
  resumeAfterLocks: false,
});
assert.deepEqual(runningOpen, {
  shouldPause: true,
  shouldResume: false,
  resumeAfterLocks: true,
});

const nestedOpen = resolvePauseLockTransition({
  previousLockCount: 1,
  nextLockCount: 2,
  isPaused: true,
  resumeAfterLocks: runningOpen.resumeAfterLocks,
});
assert.equal(nestedOpen.shouldResume, false);
assert.equal(nestedOpen.resumeAfterLocks, true);

const oneNestedLockRemains = resolvePauseLockTransition({
  previousLockCount: 2,
  nextLockCount: 1,
  isPaused: true,
  resumeAfterLocks: nestedOpen.resumeAfterLocks,
});
assert.equal(oneNestedLockRemains.shouldResume, false);
assert.equal(oneNestedLockRemains.resumeAfterLocks, true);

const finalRunningLockCloses = resolvePauseLockTransition({
  previousLockCount: 1,
  nextLockCount: 0,
  isPaused: true,
  resumeAfterLocks: oneNestedLockRemains.resumeAfterLocks,
});
assert.equal(finalRunningLockCloses.shouldResume, true);
assert.equal(finalRunningLockCloses.resumeAfterLocks, false);

const manuallyPausedOpen = resolvePauseLockTransition({
  previousLockCount: 0,
  nextLockCount: 1,
  isPaused: true,
  resumeAfterLocks: false,
});
assert.equal(manuallyPausedOpen.shouldPause, false);
assert.equal(manuallyPausedOpen.resumeAfterLocks, false);

const manuallyPausedClose = resolvePauseLockTransition({
  previousLockCount: 1,
  nextLockCount: 0,
  isPaused: true,
  resumeAfterLocks: manuallyPausedOpen.resumeAfterLocks,
});
assert.equal(manuallyPausedClose.shouldResume, false);

console.log("Pause lock smoke test passed.");
