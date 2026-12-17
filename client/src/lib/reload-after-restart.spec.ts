import { describe, expect, test } from "vitest";
import { RESTART_POLL_MS, RESTART_SETTLE_MS, reloadWhenAppIsBack } from "./reload-after-restart";

// Seen on a kiosk on 2026-12-17: after an update the app was gone for about
// three seconds (it exits, its supervisor waits two seconds, it starts). The
// page reloaded itself on a fixed timer inside that gap, and the kiosk was
// left on Firefox's "Unable to connect" page, which has no way out by touch.

/** Plays back what the app answers, one entry per ask; null is "no answer". */
function watchOf(answers: (string | null)[], pageVersion = "1.9.3") {
  let asks = 0;
  const reloadedAfterAsks: number[] = [];
  let slept = 0;
  const watch = {
    pageVersion,
    askVersion: async () => {
      if (asks >= answers.length) throw new Error("asked again after the answers ran out: no reload happened");
      return answers[asks++];
    },
    reload: () => { reloadedAfterAsks.push(asks); },
    sleep: async (ms: number) => { slept += ms; },
  };
  return { watch, reloadedAfterAsks, sleptMs: () => slept };
}

describe("reloadWhenAppIsBack", () => {
  test("waits out the gap: no reload while the app is gone, one reload when it answers again", async () => {
    const run = watchOf(["1.9.3", null, null, null, "1.9.4"]);
    await reloadWhenAppIsBack(run.watch);
    expect(run.reloadedAfterAsks).toEqual([5]);
  });

  test("a long gap (the supervisor rolling back) is waited out too", async () => {
    const gap = Array<null>(600).fill(null);
    const run = watchOf([...gap, "1.9.3"]);
    await reloadWhenAppIsBack(run.watch);
    expect(run.reloadedAfterAsks).toEqual([601]);
  });

  test("the app that is about to exit still answers: that is not the restart", async () => {
    const run = watchOf(["1.9.3", "1.9.3", null, "1.9.3"]);
    await reloadWhenAppIsBack(run.watch);
    expect(run.reloadedAfterAsks).toEqual([4]);
  });

  test("a different version answering is the new app, even if the gap was never seen", async () => {
    const run = watchOf(["1.9.3", "1.9.4"]);
    await reloadWhenAppIsBack(run.watch);
    expect(run.reloadedAfterAsks).toEqual([2]);
  });

  test("asks once a second", async () => {
    const run = watchOf([null, null, "1.9.4"]);
    await reloadWhenAppIsBack(run.watch);
    expect(run.sleptMs()).toBe(2 * RESTART_POLL_MS);
  });

  test("an app that never went quiet and never changed version: reload once the settle time has passed", async () => {
    const asksBeforeSettled = RESTART_SETTLE_MS / RESTART_POLL_MS;
    const run = watchOf(Array<string>(asksBeforeSettled + 1).fill("1.9.3"));
    await reloadWhenAppIsBack(run.watch);
    expect(run.reloadedAfterAsks).toEqual([asksBeforeSettled + 1]);
  });
});
