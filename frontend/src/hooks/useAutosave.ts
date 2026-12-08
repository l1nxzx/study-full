import { useEffect, useMemo, useRef, useState } from "react";

// Live saving for an editor: the person never presses Save.
//
// Changes are collected and sent in one request after a moment of stillness (`delay`), or after
// `maxWait` at the latest while typing goes on, so a long burst of typing is a handful of requests
// rather than one per key. Only one request is on its way at a time; changes made meanwhile go in
// the next one, straight after. A value equal to what was last saved is not sent. A failed save
// is tried again with growing pauses, and nothing is lost meanwhile (the editor keeps the text).
//
// Leaving the editor is handled too: `flush` sends what is pending at once and says whether it
// worked; switching away from the tab, the page closing and the editor going away all flush, and
// the browser warns before a close that would lose something.

export type AutosaveStatus = "saved" | "pending" | "saving" | "error" | "blocked";

interface SaveInfo<T> {
  /** The editor is closing: the moment for housekeeping the server does only once. */
  final: boolean;
  /** The value that was saved before this one. */
  previous: T;
}

interface Options<T> {
  /** What the server already has. */
  initial: T;
  /** The current value now, or null while it can't be saved (a required field is empty). */
  read: () => T | null;
  save: (value: T, info: SaveInfo<T>) => Promise<void>;
  isEqual?: (a: T, b: T) => boolean;
  /**
   * Whether closing must still send the value when it is already saved (for the server's
   * housekeeping, such as deleting pictures the text no longer uses), given what the editor
   * opened with. Default: whenever something was changed. Return false to skip a request that
   * would change nothing.
   */
  finalNeeded?: (value: T, opened: T) => boolean;
  /** Stillness, in ms, before a save. */
  delay?: number;
  /** The longest a change waits while more keep coming, in ms. */
  maxWait?: number;
}

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30_000;

export function useAutosave<T>(options: Options<T>) {
  const [status, setStatus] = useState<AutosaveStatus>("saved");
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const engine = useMemo(() => {
    const opened = options.initial;
    let lastSaved = options.initial;
    let version = 0;
    let dirty = false;
    // Whether anything changed since the editor opened: closing then runs the server's housekeeping once.
    let touched = false;
    let wantFinal = false;
    let pump: Promise<boolean> | null = null;
    let debounce: number | undefined;
    let maxTimer: number | undefined;
    let retryTimer: number | undefined;
    let failures = 0;

    const equal = (a: T, b: T) => (latest.current.isEqual ? latest.current.isEqual(a, b) : Object.is(a, b));
    const stopTimers = () => {
      window.clearTimeout(debounce);
      window.clearTimeout(maxTimer);
      window.clearTimeout(retryTimer);
      debounce = maxTimer = retryTimer = undefined;
    };

    async function loop(): Promise<boolean> {
      for (;;) {
        const startVersion = version;
        const final = wantFinal;
        const value = latest.current.read();
        if (value === null) {
          setStatus("blocked");
          return false;
        }
        const needsFinal = final && touched && (latest.current.finalNeeded ? latest.current.finalNeeded(value, opened) : true);
        if (equal(value, lastSaved) && !needsFinal) {
          if (final) touched = false;
          dirty = false;
          wantFinal = false;
          setStatus("saved");
          return true;
        }
        setStatus("saving");
        try {
          await latest.current.save(value, { final, previous: lastSaved });
        } catch {
          failures++;
          setStatus("error");
          window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(() => void request(false), Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (failures - 1)));
          return false;
        }
        failures = 0;
        lastSaved = value;
        if (final) {
          wantFinal = false;
          touched = false;
        }
        // Changed while this was on its way, or the editor started closing meanwhile: go again, straight away.
        if (version !== startVersion || (wantFinal && !final)) continue;
        dirty = false;
        setStatus("saved");
        return true;
      }
    }

    function request(final: boolean): Promise<boolean> {
      stopTimers();
      if (final) wantFinal = true;
      if (!pump) {
        pump = loop().finally(() => {
          pump = null;
        });
      }
      return pump;
    }

    return {
      /** Something changed. Saves after `delay` ms of stillness (default from the options). */
      notify(delay?: number) {
        version++;
        dirty = true;
        touched = true;
        setStatus((s) => (s === "saving" ? s : "pending"));
        window.clearTimeout(debounce);
        window.clearTimeout(retryTimer);
        debounce = window.setTimeout(() => void request(false), delay ?? latest.current.delay ?? 1000);
        if (maxTimer === undefined) maxTimer = window.setTimeout(() => void request(false), latest.current.maxWait ?? 6000);
      },
      flush: (final = false) => request(final),
      /** Whether anything is waiting to be saved or on its way. */
      hasUnsaved: () => dirty || pump !== null,
      /** Whether anything was changed since the editor opened or was last closed. */
      wasEdited: () => touched,
      dispose() {
        stopTimers();
      },
    };
    // The engine lives as long as the editor; everything it needs from props is read through `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const flushIfNeeded = () => {
      if (engine.hasUnsaved()) void engine.flush();
    };
    const onVisibility = () => document.visibilityState === "hidden" && flushIfNeeded();
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!engine.hasUnsaved()) return;
      flushIfNeeded();
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flushIfNeeded);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flushIfNeeded);
      window.removeEventListener("beforeunload", onBeforeUnload);
      // The editor is going away (the person navigated elsewhere): what is pending is saved.
      if (engine.hasUnsaved() || engine.wasEdited()) void engine.flush(true);
      else engine.dispose();
    };
  }, [engine]);

  return { status, notify: engine.notify, flush: engine.flush, hasUnsaved: engine.hasUnsaved };
}
