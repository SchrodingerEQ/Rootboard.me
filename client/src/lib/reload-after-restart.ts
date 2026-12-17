/**
 * After an update or a roll-back the app exits and its supervisor starts it
 * again a few seconds later. A page that reloads inside that gap lands on the
 * browser's "Unable to connect" page, and a kiosk has no way off it by touch.
 * So the page waits here until the app answers again, and only then reloads.
 */
export interface RestartWatch {
  /** The version the app reports, or null when it does not answer. */
  askVersion: () => Promise<string | null>;
  /** The version this page was built with. */
  pageVersion: string;
  reload: () => void;
  sleep: (ms: number) => Promise<void>;
}

export const RESTART_POLL_MS = 1000;

/**
 * The app keeps answering for about two seconds before it exits, with the
 * page's own version, so an answer alone does not mean it has restarted.
 * Normally the gap or a new version shows that. If neither is seen for this
 * long, the app that is answering is taken to be the restarted one.
 */
export const RESTART_SETTLE_MS = 20_000;

/** Resolves once it has reloaded the page. It waits as long as the app is gone. */
export async function reloadWhenAppIsBack(watch: RestartWatch): Promise<void> {
  let wentQuiet = false;
  let waitedMs = 0;
  for (;;) {
    const version = await watch.askVersion();
    if (version === null) {
      wentQuiet = true;
    } else if (wentQuiet || version !== watch.pageVersion || waitedMs >= RESTART_SETTLE_MS) {
      watch.reload();
      return;
    }
    await watch.sleep(RESTART_POLL_MS);
    waitedMs += RESTART_POLL_MS;
  }
}
