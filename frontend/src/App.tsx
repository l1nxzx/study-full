import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { RouterProvider } from "react-router-dom";
import { TOKEN_STORAGE_KEY } from "@/api/client";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { ToastProvider } from "@/hooks/useToast";
import { clearPersistedCache, persistOptions, queryClient } from "@/lib/queryClient";
import { recordNavigation, startNavigation } from "@/lib/navHistory";
import { restoreScroll, setScrollPage } from "@/lib/scrollMemory";
import { trackSectionLocation } from "@/lib/sectionMemory";
import { router } from "@/router";
import { isLocale, setLocale, useLocale } from "@/i18n";
import { useEffect } from "react";

// No token means signed out (or the session expired): drop any saved data before it can be restored.
if (!localStorage.getItem(TOKEN_STORAGE_KEY)) void clearPersistedCache();

// Text can be copied only in notes, while taking a test and in the admin panel (see index.css, `copyable`).
const COPYABLE_PAGES = /^\/(notes(\/|$)|tests\/attempts\/|admin(\/|$))/;
function syncCopyScope(pathname: string) {
  document.body.classList.toggle("copyable", COPYABLE_PAGES.test(pathname));
}
syncCopyScope(window.location.pathname);
const startIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
startNavigation(router.state.location, startIndex);
setScrollPage(router.state.location.key);
if (startIndex > 0) restoreScroll(router.state.location.key);
trackSectionLocation(router.state.location.pathname);
router.subscribe((state) => {
  syncCopyScope(state.location.pathname);
  trackSectionLocation(state.location.pathname);
  recordNavigation(state.location, state.historyAction);
  setScrollPage(state.location.key);
  if (state.historyAction === "POP") restoreScroll(state.location.key);
});

// The account's saved language wins once the account is loaded, on every device.
function LocaleSync() {
  const { user } = useAuth();
  const language = user?.preferences?.language;
  useEffect(() => {
    if (isLocale(language)) setLocale(language, { remember: true });
  }, [language]);
  return null;
}

// Changing the language remounts the pages, so every string (including ones computed outside
// components) is read again in the new language.
function LocalizedRouter() {
  const locale = useLocale();
  return <RouterProvider key={locale} router={router} useTransitions={false} />;
}

export function App() {
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <ToastProvider>
        <AuthProvider>
          {/* Navigations render right away instead of as a low-priority transition, which left the
              old page on screen for a few frames after the address had already changed. */}
          <LocaleSync />
          <LocalizedRouter />
        </AuthProvider>
      </ToastProvider>
    </PersistQueryClientProvider>
  );
}
