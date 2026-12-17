import { describe, expect, test } from "vitest";
import { requestPower } from "./power";

/** A stand-in for fetch that records what was sent and answers as told. */
function kiosk(answer: { status: number; body?: unknown } | "no answer") {
  const sent: { url: string; init: RequestInit }[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    if (answer === "no answer") throw new TypeError("NetworkError when attempting to fetch resource.");
    return new Response(answer.body === undefined ? "not json" : JSON.stringify(answer.body), { status: answer.status });
  };
  return { fetchImpl, sent };
}

describe("requestPower", () => {
  test.each([["restart"], ["power-off"]] as const)("asks the kiosk to %s as same-origin JSON", async (action) => {
    const k = kiosk({ status: 200, body: { status: "started" } });
    expect(await requestPower(action, k.fetchImpl)).toEqual({ started: true });
    expect(k.sent).toHaveLength(1);
    expect(k.sent[0].url).toBe("/api/system/power");
    expect(k.sent[0].init.method).toBe("POST");
    expect(new Headers(k.sent[0].init.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(k.sent[0].init.body))).toEqual({ action });
  });

  test("a refusal passes on the kiosk's own sentence (not set up, an update running)", async () => {
    const k = kiosk({ status: 409, body: { message: "An update is being installed. Wait until it has finished." } });
    expect(await requestPower("power-off", k.fetchImpl)).toEqual({
      started: false,
      message: "An update is being installed. Wait until it has finished.",
    });
  });

  test("a failure with no sentence still says nothing was changed", async () => {
    const k = kiosk({ status: 500 });
    const result = await requestPower("restart", k.fetchImpl);
    expect(result).toEqual({ started: false, message: "Rootboard couldn't do that. Nothing was changed." });
  });

  test("no answer at all is not taken for a restart", async () => {
    const k = kiosk("no answer");
    expect(await requestPower("restart", k.fetchImpl)).toEqual({
      started: false,
      message: "Rootboard didn't answer. Nothing was changed.",
    });
  });
});
