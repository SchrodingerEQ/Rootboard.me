import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  EMOJI_ROWS,
  LETTER_ROWS,
  SYMBOL_ROWS,
  backspace,
  insertText,
  isInsideOsk,
  isTouchCapable,
  keyAtTap,
  shouldShowKeyboard,
  type KeyDef,
  type OskLayer,
} from "@/lib/osk";
import { useFocusedInput } from "@/hooks/use-focused-input";
import { useOskMode } from "@/hooks/use-osk-mode";

function readTouchCapable(): boolean {
  if (typeof window === "undefined") return false;
  return isTouchCapable({
    anyPointerCoarse: !!window.matchMedia?.("(any-pointer: coarse)").matches,
    maxTouchPoints: typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0,
    hasTouchStart: "ontouchstart" in window,
  });
}

function useTouchDevice(): boolean {
  // Start from static capability detection (works where the browser reports it),
  // then latch true on the first real touch interaction. The dynamic latch is
  // the reliable path on Firefox/Linux kiosks, where the static media/touch
  // queries frequently under-report touch even though the touchscreen works.
  const [touch, setTouch] = useState(readTouchCapable);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (touch) return; // already known — no need to listen

    const markTouch = () => setTouch(true);
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") markTouch();
    };
    // capture phase so we still see it even if a handler stops propagation.
    window.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
    window.addEventListener("touchstart", markTouch, { capture: true, passive: true });

    const mq = window.matchMedia?.("(any-pointer: coarse)");
    const onMq = () => {
      if (readTouchCapable()) setTouch(true);
    };
    mq?.addEventListener?.("change", onMq);

    return () => {
      window.removeEventListener("pointerdown", onPointerDown, { capture: true } as EventListenerOptions);
      window.removeEventListener("touchstart", markTouch, { capture: true } as EventListenerOptions);
      mq?.removeEventListener?.("change", onMq);
    };
  }, [touch]);
  return touch;
}

const isLetter = (s: string) => /^[a-z]$/.test(s);

/**
 * App-wide on-screen touch keyboard. Mounted once at the app root. Shows when a
 * text field is focused and the user's mode (auto/on/off) says so, then types
 * into whatever field is focused — no per-field wiring.
 */
export function OnScreenKeyboard() {
  const focused = useFocusedInput();
  const [mode] = useOskMode();
  const isTouchDevice = useTouchDevice();
  const [layer, setLayer] = useState<OskLayer>("letters");
  const [shift, setShift] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const visible = shouldShowKeyboard(mode, isTouchDevice, !!focused);

  // Cancel touchstart on the keyboard NATIVELY and non-passively. React's
  // root-level touch listeners are passive, so onTouchStart preventDefault
  // would be silently ignored. Canceling touchstart stops touch browsers from
  // focusing the tapped button (and suppresses the compatibility mouse events)
  // — the primary defense against the tap blurring the input on touchscreens.
  // Key dispatch is unaffected: pointerdown fires before touchstart.
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    node.addEventListener("touchstart", onTouchStart, { passive: false });
    return () => node.removeEventListener("touchstart", onTouchStart);
  }, [visible]);

  // Shift the centered dialog up (CSS in index.css keys off this attribute) so
  // the keyboard doesn't cover the focused field and footer buttons.
  useEffect(() => {
    const root = document.documentElement;
    if (visible) root.setAttribute("data-osk-open", "true");
    else root.removeAttribute("data-osk-open");
    // The attribute changes popover sizes via index.css (height cap, and the
    // Settings panel's min-height). Radix/floating-ui re-anchors popovers only
    // on window resize/scroll, not on a size change, so nudge it — otherwise
    // an upward-opening panel keeps its old top and runs off the screen.
    window.dispatchEvent(new Event("resize"));
    return () => root.removeAttribute("data-osk-open");
  }, [visible]);

  // Reset to the letter layer each time the keyboard re-opens.
  useEffect(() => {
    if (visible) {
      setLayer("letters");
      setShift(false);
    }
  }, [visible]);

  // Bring the focused field into view once the keyboard is up — inside capped
  // scroll containers (dialog forms, the Settings popover) the field can start
  // out below the keyboard line.
  useEffect(() => {
    if (visible && focused) {
      const id = setTimeout(() => {
        try {
          focused.scrollIntoView({ block: "center", behavior: "smooth" });
        } catch {
          /* older engines without options support — ignore */
        }
      }, 180); // after the dialog-lift transition settles
      return () => clearTimeout(id);
    }
  }, [visible, focused]);

  if (!visible || !focused) return null;

  const rows = layer === "letters" ? LETTER_ROWS : layer === "symbols" ? SYMBOL_ROWS : EMOJI_ROWS;

  const handleKey = (key: KeyDef) => {
    const target = focused;
    if (key.type === "char") {
      const value = shift && isLetter(key.value) ? key.value.toUpperCase() : key.value;
      insertText(target, value);
      // One-shot shift, like phone keyboards: it applies to the next
      // character only, then releases itself.
      if (shift) setShift(false);
      restoreFocus(target);
      return;
    }
    switch (key.action) {
      case "shift":
        setShift((s) => !s);
        break;
      case "backspace":
        backspace(target);
        break;
      case "space":
        insertText(target, " ");
        break;
      case "layer":
        setLayer(key.layer);
        setShift(false);
        break;
      case "done": {
        // Deliberately closing: release focus from wherever it actually sits.
        // On touch stacks that moved focus onto the Done key itself, blurring
        // only the field would be a no-op and the keyboard would never close.
        target.blur();
        const active = document.activeElement as HTMLElement | null;
        if (active && isInsideOsk(active)) active.blur();
        return; // don't re-focus
      }
    }
    restoreFocus(target);
  };

  // If the browser moved focus to the tapped key anyway (Firefox/Linux touch
  // does, despite all the preventDefaults), put it back on the field so the
  // caret stays visible and the keyboard stays anchored to its target.
  const restoreFocus = (target: HTMLElement) => {
    if (document.activeElement !== target) {
      target.focus({ preventScroll: true });
    }
  };

  const labelFor = (key: KeyDef) => {
    if (key.type === "ctrl") return key.label;
    return shift && isLetter(key.value) ? key.value.toUpperCase() : key.label;
  };

  return createPortal(
    <div
      ref={containerRef}
      data-osk="true"
      // mousedown preventDefault is what actually keeps focus on the input: a
      // tap on a button would otherwise move focus to it (even tabIndex=-1),
      // firing focusout and hiding the keyboard. Block that on both the pointer
      // and the compatibility mouse event. stopPropagation stops Radix
      // dialogs/popovers from treating the tap as an outside click and closing.
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        // Null means the tap landed in the dead space between keys or on
        // the panel's edge: swallowed above, and nothing typed.
        const key = keyAtTap(rows, e.target as HTMLElement);
        if (key) handleKey(key);
      }}
      // Floating boxed panel, lifted off the bottom edge. The background is a
      // SOLID color on purpose (the old hsl(var(--google-light-gray),...) was
      // an undefined variable — invalid CSS, so the whole panel was
      // transparent and the app showed through between the keys).
      className="fixed bottom-4 left-1/2 z-[60] w-[min(64rem,calc(100vw-24px))] -translate-x-1/2 select-none rounded-2xl border-2 border-[var(--rb-key-panel-border)] bg-[var(--rb-key-panel-bg)] p-0.5 shadow-[0_8px_28px_var(--rb-shadow-panel)]"
      // pointerEvents auto is LOAD-BEARING: modal Radix dialogs set
      // `pointer-events: none` on document.body, and this keyboard is portaled
      // into body — without the explicit re-enable, every tap falls through
      // the (visible) keyboard to the dialog overlay beneath it, which blurs
      // the field and closes the keyboard. That was the kiosk bug: the
      // keyboard's own handlers never ran at all.
      style={{ touchAction: "manipulation", pointerEvents: "auto" }}
    >
      <div className="flex flex-col">
        {rows.map((row, r) => (
          <div key={r} className="flex">
            {row.map((key, c) => {
              const active = key.type === "ctrl" && key.action === "shift" && shift;
              return (
                // The CELL is the touch target (it carries the row/col dispatch
                // attributes) and is exactly the key's visible shape. The 12px
                // between keys is the cells' margin, which belongs to no cell:
                // a tap there is dead space. It types nothing, and the panel's
                // handlers above still swallow it, so it cannot reach the
                // screen behind or close the keyboard. A near miss on ⌫ used
                // to land on Done, which sits directly under it.
                <div
                  key={c}
                  data-osk-row={r}
                  data-osk-col={c}
                  className="group m-[6px]"
                  style={{ flexGrow: key.type === "ctrl" ? (key.flex ?? 1) : 1, flexBasis: 0, minWidth: 0 }}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    className={
                      "pointer-events-none flex h-14 w-full items-center justify-center rounded-lg border font-medium shadow-sm transition-colors " +
                      (layer === "emoji" && key.type === "char" ? "text-2xl " : "text-lg ") +
                      (active
                        ? "border-[var(--rb-key-active-bg)] bg-[var(--rb-key-active-bg)] text-rb-on-color-ink"
                        : key.type === "ctrl"
                          ? "border-[var(--rb-key-border)] bg-[var(--rb-key-ctrl-bg)] text-rb-ink-soft group-active:bg-[var(--rb-key-ctrl-active-bg)]"
                          : "border-[var(--rb-key-border)] bg-rb-surface text-rb-ink group-active:bg-rb-chip")
                    }
                  >
                    {labelFor(key)}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}
