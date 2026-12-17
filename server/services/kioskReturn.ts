/**
 * Brings the kiosk's browser back to Rootboard when a Google sign-in never
 * returns.
 *
 * Connect Google sends the kiosk's only browser window to Google's page, and
 * Google sends it back to the callback. But Google does not always send it
 * back: an account that is not allowed gets a refusal page with no link home,
 * and a kiosk has no address bar or back button. Nothing running in the page
 * can help, because the page on screen is Google's. So the server keeps the
 * time: when a sign-in has been away too long, it runs one command, set by
 * whoever installed the kiosk, that asks the running browser to open
 * Rootboard again (scripts/kiosk/return-to-rootboard.sh).
 *
 * With no command set (a laptop, a hosted install) nothing happens.
 */

import { execFile } from "child_process";
import { accessSync, constants } from "fs";

/** Long enough to type an address, a password and a second step on a
 *  touchscreen; short enough that someone stuck on a refusal page is not left
 *  wondering for long. Shorter than the 15 minutes a started sign-in stays valid. */
export const SIGN_IN_RETURN_MS = 5 * 60 * 1000;

/** The environment variable that names the command (the systemd unit sets it). */
export const RETURN_COMMAND_ENV = "ROOTBOARD_RETURN_COMMAND";

const RETURN_COMMAND_TIMEOUT_MS = 30_000;

export interface KioskReturnDeps {
  /** Absolute path of the command; empty or absent turns the feature off. */
  command?: string;
  run?: (command: string) => void;
}

/** Runs the command with no arguments and no shell; a failure is logged, never thrown. */
function runCommand(command: string): void {
  execFile(command, [], { timeout: RETURN_COMMAND_TIMEOUT_MS }, (error) => {
    if (error) console.error(`[kiosk-return] the return command failed: ${error.message}`);
  });
}

/**
 * Why a command that is set cannot be run, or null. The script loses its
 * executable mark when the app is copied from Windows or unpacked from some
 * zip files; without this line at start, the first sign of it would be a
 * sign-in that never comes back.
 */
export function returnCommandProblem(command: string | undefined, canRun: (path: string) => boolean = isExecutable): string | null {
  const path = command?.trim() ?? "";
  if (!path || canRun(path)) return null;
  return `[kiosk-return] ${path} is missing or not marked executable, so Rootboard cannot bring the browser back from Google's sign-in page (fix: chmod +x on that file)`;
}

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function createKioskReturn(deps: KioskReturnDeps = {}) {
  const command = deps.command?.trim() ?? "";
  const run = deps.run ?? runCommand;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  return {
    /** The browser has just left for Google's page. */
    signInStarted(): void {
      cancel();
      if (!command) return;
      timer = setTimeout(() => {
        timer = null;
        console.log("[kiosk-return] the Google sign-in did not come back; returning the browser to Rootboard");
        run(command);
      }, SIGN_IN_RETURN_MS);
      // Never keep the server alive for this.
      timer.unref?.();
    },
    /** Google sent the browser back, whatever the outcome. */
    signInReturned(): void {
      cancel();
    },
  };
}

export type KioskReturn = ReturnType<typeof createKioskReturn>;

export const kioskReturn = createKioskReturn({ command: process.env[RETURN_COMMAND_ENV] });

const problemAtStart = returnCommandProblem(process.env[RETURN_COMMAND_ENV]);
if (problemAtStart) console.error(problemAtStart);
