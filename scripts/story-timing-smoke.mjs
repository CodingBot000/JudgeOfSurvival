import assert from "node:assert/strict";
import { storyAdvanceDelayMs } from "../src/ui/intro-story/story-timing.js";

assert.equal(storyAdvanceDelayMs(1), 650);
assert.equal(storyAdvanceDelayMs(2), 1650);
assert.equal(storyAdvanceDelayMs(3), 2650);
assert.equal(storyAdvanceDelayMs(0), 650);

console.log("Intro story advance timing smoke test passed.");
