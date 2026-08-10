export function storyAdvanceDelayMs(lineCount) {
  return Math.max(450, (Math.max(1, Number(lineCount || 1)) - 1) * 1000 + 650);
}
