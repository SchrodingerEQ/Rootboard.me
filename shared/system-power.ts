/**
 * What the kiosk's own screen may ask the computer it runs on to do
 * (Settings → System → Power, decision 0030).
 */
export const POWER_ACTIONS = ["restart", "power-off"] as const;
export type PowerAction = (typeof POWER_ACTIONS)[number];
