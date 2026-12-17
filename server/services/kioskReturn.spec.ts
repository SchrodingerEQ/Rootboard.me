import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createKioskReturn, SIGN_IN_RETURN_MS } from "./kioskReturn";

describe("returning the kiosk's browser from a Google sign-in that never came back", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const COMMAND = "/opt/example/return-to-rootboard.sh";

  test("a sign-in that is still away after the wait runs the return command, once", () => {
    const run = vi.fn();
    const kiosk = createKioskReturn({ command: COMMAND, run });
    kiosk.signInStarted();
    vi.advanceTimersByTime(SIGN_IN_RETURN_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledExactlyOnceWith(COMMAND);
    vi.advanceTimersByTime(SIGN_IN_RETURN_MS * 3);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test("a sign-in that came back is left alone", () => {
    const run = vi.fn();
    const kiosk = createKioskReturn({ command: COMMAND, run });
    kiosk.signInStarted();
    vi.advanceTimersByTime(60_000);
    kiosk.signInReturned();
    vi.advanceTimersByTime(SIGN_IN_RETURN_MS * 2);
    expect(run).not.toHaveBeenCalled();
  });

  test("starting again restarts the wait: only the newest sign-in counts", () => {
    const run = vi.fn();
    const kiosk = createKioskReturn({ command: COMMAND, run });
    kiosk.signInStarted();
    vi.advanceTimersByTime(SIGN_IN_RETURN_MS - 1000);
    kiosk.signInStarted();
    vi.advanceTimersByTime(SIGN_IN_RETURN_MS - 1000);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test.each([undefined, "", "   "])("with no command set (%j) nothing is ever run", (command) => {
    const run = vi.fn();
    const kiosk = createKioskReturn({ command, run });
    kiosk.signInStarted();
    vi.advanceTimersByTime(SIGN_IN_RETURN_MS * 2);
    expect(run).not.toHaveBeenCalled();
  });
});
