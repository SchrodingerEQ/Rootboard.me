import { readFileSync } from "fs";
import { describe, expect, test } from "vitest";
import {
  CALLBACK_FAILURE_COPY,
  missingClientSentence,
  readCallbackOutcome,
  shouldShowSyncedEvents,
  startFailureSentence,
  withoutCallbackParams,
} from "./google-sign-in";

describe("the return from Google", () => {
  test("connected, failed with a known reason, an unknown reason, and nothing", () => {
    expect(readCallbackOutcome("?google=connected")).toEqual({ kind: "connected" });
    expect(readCallbackOutcome("?google=failed&reason=denied")).toEqual({ kind: "failed", sentence: CALLBACK_FAILURE_COPY.denied });
    expect(readCallbackOutcome("?google=failed&reason=whatever")).toMatchObject({ kind: "failed" });
    expect(readCallbackOutcome("")).toBeNull();
    expect(readCallbackOutcome("?other=1")).toBeNull();
  });

  test("every reason the server sends has a sentence", () => {
    for (const reason of ["denied", "expired", "bad-request", "no-refresh-token", "exchange-failed", "no-client"]) {
      expect(CALLBACK_FAILURE_COPY[reason]).toMatch(/\.$/);
    }
  });

  test("the kiosk bringing itself back from Google's page says what happened", () => {
    // The address is the one scripts/kiosk/return-to-rootboard.sh opens: read it from the script.
    const script = readFileSync("scripts/kiosk/return-to-rootboard.sh", "utf8");
    const search = /firefox "http:\/\/localhost:5000\/(\?[^"]+)"/.exec(script)?.[1];
    expect(search).toBe("?google=failed&reason=no-return");
    expect(readCallbackOutcome(search!)).toEqual({ kind: "failed", sentence: CALLBACK_FAILURE_COPY["no-return"] });
    expect(CALLBACK_FAILURE_COPY["no-return"]).toMatch(/didn't come back to Rootboard/);
  });

  test("the parameters come off the URL, anything else stays", () => {
    expect(withoutCallbackParams("http://localhost:5000/?google=connected")).toBe("/");
    expect(withoutCallbackParams("http://localhost:5000/?google=failed&reason=denied&x=1#h")).toBe("/?x=1#h");
  });
});

describe("which state shows the last synced events", () => {
  test("connected either way, and a lost Google sign-in, but not signed out", () => {
    expect(shouldShowSyncedEvents({ authenticated: true, mode: "service-account" })).toBe(true);
    expect(shouldShowSyncedEvents({ authenticated: true })).toBe(true);
    expect(shouldShowSyncedEvents({ authenticated: false, mode: "oauth" })).toBe(true);
    expect(shouldShowSyncedEvents({ authenticated: false, mode: "none" })).toBe(false);
    expect(shouldShowSyncedEvents(undefined)).toBe(false);
  });
});

test("no sign-in client on the unit, in words", () => {
  expect(missingClientSentence("missing")).toMatch(/no Google sign-in client configured/);
  expect(missingClientSentence("invalid")).toMatch(/isn't valid/);
  expect(missingClientSentence("configured")).toBeNull();
  expect(missingClientSentence(undefined)).toBeNull();
});

test("start failures in words", () => {
  expect(startFailureSentence(403)).toMatch(/kiosk's own screen/);
  expect(startFailureSentence(409)).toMatch(/no Google sign-in client/);
  expect(startFailureSentence(500)).toMatch(/try again/);
});
