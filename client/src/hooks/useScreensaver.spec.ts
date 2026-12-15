import fs from "fs";
import path from "path";
import { describe, expect, test } from "vitest";

// Source guard. No React renderer or DOM exists in this test setup, so this
// pins the one property that matters: the activity handler, which runs from
// capture-phase document listeners on every tap, sets React state only to
// wake the screensaver. An unconditional setState there re-rendered the app
// in the middle of each click and reset controlled checkboxes before their
// onChange could fire (found in the fresh-start simulation, 2026-12-15).
const src = fs.readFileSync(path.resolve(import.meta.dirname, "useScreensaver.ts"), "utf-8");

describe("useScreensaver: activity while awake does not re-render the app", () => {
  const start = src.indexOf("resetActivityRef.current = () => {");
  const end = src.indexOf("const resetActivity = useCallback");
  const handler = src.slice(start, end);

  test("the activity handler is found", () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
  });

  test("its only setState is inside the waking branch", () => {
    const wakingBranch = handler.slice(handler.indexOf("if (isActiveRef.current) {"), handler.indexOf("startTimer();"));
    expect(handler.match(/setState\(/g)).toHaveLength(1);
    expect(wakingBranch).toContain("setState(");
  });

  test("the hook keeps no per-activity timestamp in state", () => {
    expect(src).not.toMatch(/lastActivity/);
  });
});
