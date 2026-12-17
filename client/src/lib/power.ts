import type { PowerAction } from "@shared/system-power";

/** The words for each action: its button, its confirmation, and what the screen says while it happens. */
export const POWER_COPY: Record<
  PowerAction,
  { button: string; title: string; description: string; working: string; refused: string; stillOn: string }
> = {
  restart: {
    button: "Restart",
    title: "Restart this Rootboard?",
    description: "The screen goes blank and Rootboard comes back by itself in about a minute.",
    working: "Restarting…",
    refused: "Couldn't restart",
    stillOn: "This Rootboard didn't restart.",
  },
  "power-off": {
    button: "Turn off",
    title: "Turn off this Rootboard?",
    description:
      "The screen goes dark in a few seconds. To turn it on again, unplug it and plug it back in (a Raspberry Pi 5 also has a power button).",
    working: "Turning off…",
    refused: "Couldn't turn off",
    stillOn: "This Rootboard is still on.",
  },
};

/**
 * The kiosk answers "started" and then goes down within seconds. If this page
 * is still running this long afterwards, it did not happen, and the screen
 * should say so instead of showing "Turning off…" for ever.
 */
export const POWER_GIVE_UP_MS = 60_000;

export type PowerRequestResult = { started: true } | { started: false; message: string };

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Asks the kiosk to restart or turn off. Only the kiosk's own screen is allowed to (server/system-routes.ts). */
export async function requestPower(action: PowerAction, fetchImpl: FetchLike = fetch): Promise<PowerRequestResult> {
  let response: Response;
  try {
    response = await fetchImpl("/api/system/power", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
  } catch {
    // The kiosk answers before it starts going down, so no answer means it never got the request.
    return { started: false, message: "Rootboard didn't answer. Nothing was changed." };
  }
  if (response.ok) return { started: true };
  const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message : "Rootboard couldn't do that. Nothing was changed.";
  return { started: false, message };
}
