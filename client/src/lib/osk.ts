// Core logic for the in-app on-screen (touch) keyboard.
//
// Split into PURE helpers (eligibility, visibility, layouts — unit-tested) and
// DOM mutation helpers (writing into the focused field) which are verified in
// the browser since they need a real DOM.

export type OskMode = "auto" | "on" | "off";

// Input types we pop the keyboard for. Deliberately excludes date/datetime-local/
// time/month/week/number (native touch pickers/spinners), and non-text controls.
export const EDITABLE_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
]);

/**
 * Is this element a text field the on-screen keyboard should type into?
 * Duck-typed (reads tagName/type/disabled/readOnly) so it works on both real
 * DOM elements and plain objects in tests.
 */
export function isEditableTarget(
  el: { tagName?: string; type?: string; disabled?: boolean; readOnly?: boolean } | null | undefined,
): boolean {
  if (!el || typeof el !== "object") return false;
  if (el.disabled || el.readOnly) return false;
  const tag = (el.tagName || "").toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const type = (el.type || "text").toLowerCase();
    return EDITABLE_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * Should the keyboard be visible, given the user's mode preference, whether the
 * device supports touch input, and whether a text field is focused?
 *  - off  → never
 *  - on   → whenever a field is focused
 *  - auto → only on touch devices (so it stays hidden on a dev box with a mouse)
 */
export function shouldShowKeyboard(
  mode: OskMode,
  isTouchDevice: boolean,
  hasEditableTarget: boolean,
): boolean {
  if (!hasEditableTarget) return false;
  if (mode === "off") return false;
  if (mode === "on") return true;
  return isTouchDevice; // auto
}

/**
 * Static touch-capability detection — the fast path for "auto" mode (used
 * alongside a runtime latch on the first real touch event, see useTouchDevice).
 *
 * Deliberately uses `any-pointer: coarse` (true if ANY available input is
 * coarse/touch, even when a fine mouse is also present) plus maxTouchPoints and
 * ontouchstart — NOT `pointer: coarse`, which only reflects the PRIMARY pointer
 * and is reported as "fine" on many kiosk setups even with a touchscreen (that
 * was the original bug). Any one signal is enough. Note these are unreliable on
 * Firefox/Linux, which is why the runtime touch latch is the real guarantee.
 */
export function isTouchCapable(env: {
  anyPointerCoarse?: boolean;
  maxTouchPoints?: number;
  hasTouchStart?: boolean;
}): boolean {
  return (
    env.anyPointerCoarse === true ||
    (env.maxTouchPoints ?? 0) > 0 ||
    env.hasTouchStart === true
  );
}

/**
 * Is this element (the new focus target) inside the on-screen keyboard itself?
 *
 * The focus tracker uses this to IGNORE focus transfers into the keyboard: the
 * key buttons preventDefault on pointerdown/mousedown so taps shouldn't move
 * focus, but some touch stacks (notably Firefox on Linux kiosks) move focus to
 * the tapped button anyway. Without this check every keypress blurred the
 * input and closed the keyboard. Duck-typed so tests can pass plain objects.
 */
export function isInsideOsk(
  el: { closest?: (selector: string) => unknown } | null | undefined,
): boolean {
  return !!el?.closest?.('[data-osk="true"]');
}

/** The selector for one key's touch target: its cell, which is the key's
 *  visible shape and carries the key's row and column. */
const OSK_KEY_CELL = "[data-osk-row][data-osk-col]";

/**
 * The key a tap on the keyboard panel landed on, or null when it landed in
 * the dead space between keys (or on the panel's edge), where no cell is.
 * A near miss must type nothing rather than press the neighbouring key.
 */
export function keyAtTap(
  rows: KeyDef[][],
  target: { closest?: (selector: string) => { getAttribute(name: string): string | null } | null } | null | undefined,
): KeyDef | null {
  const cell = target?.closest?.(OSK_KEY_CELL);
  if (!cell) return null;
  const row = Number(cell.getAttribute("data-osk-row"));
  const col = Number(cell.getAttribute("data-osk-col"));
  return rows[row]?.[col] ?? null;
}

export type OskLayer = "letters" | "symbols" | "more-symbols" | "emoji";

// A keyboard key is either a literal character to type, or a named control.
// Layer-switch keys carry the layer they switch TO.
export type KeyDef =
  | { type: "char"; label: string; value: string }
  | { type: "ctrl"; label: string; action: "shift" | "backspace" | "space" | "done"; flex?: number }
  | { type: "ctrl"; label: string; action: "layer"; layer: OskLayer; flex?: number };

const ch = (value: string, label = value): KeyDef => ({ type: "char", label, value });

export const LETTER_ROWS: KeyDef[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"].map((c) => ch(c)),
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"].map((c) => ch(c)),
  [
    { type: "ctrl", label: "⇧", action: "shift", flex: 1.5 },
    ...["z", "x", "c", "v", "b", "n", "m"].map((c) => ch(c)),
    { type: "ctrl", label: "⌫", action: "backspace", flex: 1.5 },
  ],
  [
    { type: "ctrl", label: "123", action: "layer", layer: "symbols", flex: 1.5 },
    ch("@"),
    { type: "ctrl", label: "😀", action: "layer", layer: "emoji" },
    { type: "ctrl", label: "space", action: "space", flex: 4 },
    ch("."),
    { type: "ctrl", label: "Done", action: "done", flex: 1.5 },
  ],
];

export const SYMBOL_ROWS: KeyDef[][] = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((c) => ch(c)),
  ["@", "#", "$", "_", "&", "-", "+", "(", ")", "/"].map((c) => ch(c)),
  [
    { type: "ctrl", label: "#+=", action: "layer", layer: "more-symbols", flex: 1.5 },
    ch(":"),
    ch(";"),
    ch("'"),
    ch('"'),
    ch(","),
    ch("?"),
    ch("!"),
    { type: "ctrl", label: "⌫", action: "backspace", flex: 1.5 },
  ],
  [
    { type: "ctrl", label: "ABC", action: "layer", layer: "letters", flex: 1.5 },
    { type: "ctrl", label: "😀", action: "layer", layer: "emoji" },
    { type: "ctrl", label: "space", action: "space", flex: 5 },
    ch("."),
    { type: "ctrl", label: "Done", action: "done", flex: 1.5 },
  ],
];

// The second symbols page, reached with "#+=" from the first. A Wi-Fi password
// may hold any printable ASCII character and the setup wizard's Network step
// cannot be skipped, so between them the layers must cover all 95, space
// included (osk.test.ts checks). This page holds the 14 the other layers lack.
export const MORE_SYMBOL_ROWS: KeyDef[][] = [
  ["[", "]", "{", "}", "#", "%", "^", "*", "+", "="].map((c) => ch(c)),
  ["_", "\\", "|", "~", "<", ">", "`", "€", "£", "¥"].map((c) => ch(c)),
  [
    { type: "ctrl", label: "123", action: "layer", layer: "symbols", flex: 1.5 },
    ch("."),
    ch(","),
    ch("?"),
    ch("!"),
    ch("'"),
    ch('"'),
    ch("-"),
    { type: "ctrl", label: "⌫", action: "backspace", flex: 1.5 },
  ],
  [
    { type: "ctrl", label: "ABC", action: "layer", layer: "letters", flex: 1.5 },
    { type: "ctrl", label: "😀", action: "layer", layer: "emoji" },
    { type: "ctrl", label: "space", action: "space", flex: 5 },
    ch("."),
    { type: "ctrl", label: "Done", action: "done", flex: 1.5 },
  ],
];

// Emojis likely to show up in family calendar events (birthdays, sports,
// meals, travel, holidays). Kept to widely-supported single emoji — no
// ZWJ sequences — so they render on the kiosk's Firefox and round-trip
// through Google Calendar (which stores titles as plain Unicode) cleanly.
export const EMOJI_ROWS: KeyDef[][] = [
  ["🎂", "🎁", "🎉", "🎈", "⭐", "❤️", "😀", "😂", "😍", "😎"].map((c) => ch(c)),
  ["⚽", "🏀", "🏈", "⚾", "🎾", "🏊", "🚴", "🎮", "🎵", "🎬"].map((c) => ch(c)),
  ["🍕", "🌮", "🍔", "🍦", "☕", "🎄", "✈️", "🚗", "🏫", "🏥"].map((c) => ch(c)),
  [
    { type: "ctrl", label: "ABC", action: "layer", layer: "letters", flex: 1.5 },
    { type: "ctrl", label: "space", action: "space", flex: 5.5 },
    { type: "ctrl", label: "⌫", action: "backspace", flex: 1.5 },
    { type: "ctrl", label: "Done", action: "done", flex: 1.5 },
  ],
];

/** The keys each layer shows. */
export const LAYER_ROWS: Record<OskLayer, KeyDef[][]> = {
  letters: LETTER_ROWS,
  symbols: SYMBOL_ROWS,
  "more-symbols": MORE_SYMBOL_ROWS,
  emoji: EMOJI_ROWS,
};

// --- DOM mutation helpers (browser-only) ---------------------------------

function nativeSetter(el: HTMLInputElement | HTMLTextAreaElement): ((v: string) => void) | null {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, "value");
  return desc?.set ? desc.set.bind(el) : null;
}

/**
 * Set the input's value via React's bypassed native setter and dispatch a
 * bubbling `input` event so a controlled component's onChange fires.
 */
function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setter = nativeSetter(el);
  if (setter) setter(value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

// selectionStart/End throw on some input types (email/number). Guard everything.
function getSelection(el: HTMLInputElement | HTMLTextAreaElement): [number, number] {
  try {
    const s = el.selectionStart;
    const e = el.selectionEnd;
    if (s == null || e == null) return [el.value.length, el.value.length];
    return [s, e];
  } catch {
    return [el.value.length, el.value.length];
  }
}

function setCaret(el: HTMLInputElement | HTMLTextAreaElement, pos: number) {
  try {
    el.setSelectionRange(pos, pos);
  } catch {
    /* selection unsupported on this input type — ignore */
  }
}

export function insertText(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const [start, end] = getSelection(el);
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  setValue(el, next);
  setCaret(el, start + text.length);
}

/**
 * UTF-16 length of the last grapheme in `text`. Backspace must delete whole
 * graphemes: emoji are 2+ code units, and slicing one unit off leaves a lone
 * surrogate — an invalid string that would corrupt the event title on its way
 * to Google Calendar. Uses Intl.Segmenter where available (handles variation
 * selectors like ❤️ too); the fallback at least never splits surrogate pairs.
 */
export function lastGraphemeLength(text: string): number {
  if (!text) return 0;
  const Segmenter = (Intl as { Segmenter?: new (locale?: string, opts?: { granularity: string }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Segmenter) {
    const segments = Array.from(new Segmenter(undefined, { granularity: "grapheme" }).segment(text));
    const last = segments[segments.length - 1];
    return last ? last.segment.length || 1 : 1;
  }
  const lastUnit = text.charCodeAt(text.length - 1);
  const prevUnit = text.length >= 2 ? text.charCodeAt(text.length - 2) : -1;
  const isSurrogatePair = lastUnit >= 0xdc00 && lastUnit <= 0xdfff && prevUnit >= 0xd800 && prevUnit <= 0xdbff;
  return isSurrogatePair ? 2 : 1;
}

/** Pure backspace: delete the selection, or the whole grapheme before the
 *  caret when the selection is collapsed. */
export function deleteBackward(value: string, start: number, end: number): { value: string; caret: number } {
  if (start !== end) {
    return { value: value.slice(0, start) + value.slice(end), caret: start };
  }
  if (start === 0) return { value, caret: 0 };
  const len = lastGraphemeLength(value.slice(0, start));
  return { value: value.slice(0, start - len) + value.slice(end), caret: start - len };
}

export function backspace(el: HTMLInputElement | HTMLTextAreaElement) {
  const [start, end] = getSelection(el);
  if (start === end && start === 0) return;
  const next = deleteBackward(el.value, start, end);
  setValue(el, next.value);
  setCaret(el, next.caret);
}
