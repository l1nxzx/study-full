import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initLocale } from "./i18n/detect";
import { registerServiceWorker } from "./lib/serviceWorker";
import { preloadPages } from "./router";
import "./index.css";

registerServiceWorker();

// Load the remaining pages once the app has settled (Safari has no requestIdleCallback).
const whenIdle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
whenIdle(() => preloadPages());

// The language is known before the first paint (a first visit may wait up to ~1 s for the
// country lookup), so the page never flips from one language to the other.
void initLocale().finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
