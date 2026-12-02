import { useCallback, useEffect, useRef, useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { MoreMenuItem } from "./MoreMenu";

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

// What the handlers read from an event, so the same ones serve React's events and the browser's.
interface PressEvent {
  target: EventTarget | null;
  clientX?: number;
  clientY?: number;
  touches?: ArrayLike<{ clientX: number; clientY: number }>;
  preventDefault(): void;
  stopPropagation(): void;
}

interface PressMenuOptions {
  /** Which parts of the element open the menu (by what was pressed). Default: all of it. */
  accept?: (target: EventTarget | null) => boolean;
}

/**
 * A menu opened by right-click on a computer or a long press on a phone, at the pointer. For
 * actions that shouldn't sit on screen as buttons (easy to hit by accident). Spread `handlers`
 * on the element and render `menu` next to it. A long press never also counts as a tap.
 * `bind(element)` does the same with the browser's own events, for an element React doesn't
 * render (the page's scrolling area); it returns the function that undoes it.
 */
export function usePressMenu(items: (MoreMenuItem | false | null | undefined)[], options: PressMenuOptions = {}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function cancel() {
    window.clearTimeout(timer.current);
    start.current = null;
  }

  const accepts = (e: PressEvent) => !options.accept || options.accept(e.target);

  const handlers = {
    onContextMenu(e: PressEvent) {
      if (!accepts(e)) return;
      e.preventDefault();
      setAt({ x: e.clientX ?? 0, y: e.clientY ?? 0 });
    },
    onTouchStart(e: PressEvent) {
      const t = e.touches?.[0];
      if (!t || (e.touches?.length ?? 0) > 1 || !accepts(e)) return cancel();
      fired.current = false;
      start.current = { x: t.clientX, y: t.clientY };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!start.current) return;
        fired.current = true;
        setAt(start.current);
        navigator.vibrate?.(8);
      }, LONG_PRESS_MS);
    },
    onTouchMove(e: PressEvent) {
      const t = e.touches?.[0];
      if (start.current && t && Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > MOVE_TOLERANCE) cancel();
    },
    onTouchEnd: cancel,
    onTouchCancel: cancel,
    // The tap that ends a long press must not also follow a link or press a button.
    onClickCapture(e: PressEvent) {
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  };

  // The latest handlers, for listeners that are attached once.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  // Stable: it only reads `latest`, so an effect can bind once.
  const bind = useCallback((element: HTMLElement) => {
    const on = (name: keyof typeof handlers) => (e: Event) => latest.current[name](e as unknown as PressEvent);
    const listeners: [string, (e: Event) => void, AddEventListenerOptions?][] = [
      ["contextmenu", on("onContextMenu")],
      ["touchstart", on("onTouchStart"), { passive: true }],
      ["touchmove", on("onTouchMove"), { passive: true }],
      ["touchend", on("onTouchEnd")],
      ["touchcancel", on("onTouchCancel")],
      ["click", on("onClickCapture"), { capture: true }],
    ];
    for (const [name, listener, opts] of listeners) element.addEventListener(name, listener, opts);
    return () => {
      for (const [name, listener, opts] of listeners) element.removeEventListener(name, listener, opts);
    };
  }, []);

  const actions = items.filter(Boolean) as MoreMenuItem[];
  const plain = actions.filter((a) => !a.destructive);
  const destructive = actions.filter((a) => a.destructive);

  const menu = at ? (
    <DropdownMenu open onOpenChange={(open) => !open && setAt(null)}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-px" style={{ left: at.x, top: at.y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        {plain.map((a) => (
          <DropdownMenuItem key={a.label} onSelect={a.onSelect} disabled={a.disabled}>
            {a.icon}
            {a.label}
          </DropdownMenuItem>
        ))}
        {plain.length > 0 && destructive.length > 0 && <DropdownMenuSeparator />}
        {destructive.map((a) => (
          <DropdownMenuItem key={a.label} variant="destructive" onSelect={a.onSelect} disabled={a.disabled}>
            {a.icon}
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;

  return { handlers, menu, bind };
}
