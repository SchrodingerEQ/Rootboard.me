import fs from "fs";
import path from "path";
import { describe, expect, test } from "vitest";

// Source guard for decision 0028. No React renderer or layout engine exists
// in this test setup, so this pins the one thing that makes the space
// between keys dead: the gap is the key cell's MARGIN. Padding would put
// the gap back inside the cell, where a near miss presses the key.
const src = fs.readFileSync(path.resolve(import.meta.dirname, "on-screen-keyboard.tsx"), "utf-8");

describe("on-screen keyboard: the space between keys belongs to no key", () => {
  const cell = src.match(/data-osk-col=\{c\}\s*className="([^"]*)"/);

  test("the key cell is found", () => {
    expect(cell).not.toBeNull();
  });

  test("the gap is the cell's margin, never its padding", () => {
    const classes = (cell?.[1] ?? "").split(/\s+/);
    expect(classes.some((c) => /^m-\[\d+px\]$/.test(c))).toBe(true);
    expect(classes.filter((c) => /^p[xytrbl]?-/.test(c))).toEqual([]);
  });
});
