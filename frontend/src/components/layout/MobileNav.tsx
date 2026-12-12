import * as DialogPrimitive from "@radix-ui/react-dialog";
import { BackButton } from "./BackButton";
import { useCloseOnBack } from "@/lib/closeOnBack";
import { Menu, MessagesSquare, Search, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAiPanel } from "@/hooks/useAiPanel";
import { useMyClasses } from "@/hooks/useClassGroups";
import { usePreferences } from "@/hooks/usePreferences";
import { POPUP_SHOWN_KEY } from "@/lib/popups";
import { tr, useT } from "@/i18n";
import { useShell } from "@/hooks/useShell";
import { mainNavItems } from "@/lib/nav";
import { sectionReturnPath } from "@/lib/sectionMemory";
import { cn } from "@/lib/utils";
import { AccountRows, Brand, NavigationList } from "./Sidebar";

const CLASSES_TIP = "bottom-bar-classes";

const headerButton =
  "flex size-10 shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-tint hover:text-fg active:bg-tint";

function currentSectionLabel(pathname: string): string {
  const item = mainNavItems.find((i) => pathname.startsWith(i.to));
  if (item) return item.label;
  if (pathname.startsWith("/settings")) return tr().shell.layout.settings;
  if (pathname.startsWith("/profile")) return tr().shell.layout.profile;
  return tr().common.appName;
}

export function MobileHeader() {
  const t = useT();
  const [open, setOpen] = useState(false);
  useCloseOnBack(open, () => setOpen(false));
  const { openSearch } = useShell();
  const { isOpen: assistantOpen, toggle: toggleAssistant } = useAiPanel();
  const { pathname } = useLocation();

  // Going to another page closes the drawer only once that page has opened. Closing on the tap
  // let the drawer's Back run while the router was still loading the page (a lazy chunk), which
  // undid the navigation: the first tap then seemed to do nothing.
  const closeWhenArrived = useRef(false);
  useEffect(() => {
    if (!closeWhenArrived.current) return;
    closeWhenArrived.current = false;
    setOpen(false);
  }, [pathname]);
  function onNavigate(to: string) {
    if (to === pathname) setOpen(false);
    else closeWhenArrived.current = true;
  }

  return (
    <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-1 border-b border-rule bg-canvas px-2 pt-[env(safe-area-inset-top)] lg:hidden">
      <BackButton variant="header" />
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Trigger className={headerButton} aria-label={t.shell.layout.openMenu}>
          <Menu className="size-5" strokeWidth={1.75} />
        </DialogPrimitive.Trigger>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[oklch(0.14_0.01_265/0.55)] data-[state=open]:animate-[scrim-in_320ms_ease-out] data-[state=closed]:animate-[scrim-out_240ms_ease-in-out_forwards]" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-[17.5rem] max-w-[85vw] flex-col border-r border-rule bg-panel pt-[env(safe-area-inset-top)] outline-none data-[state=open]:animate-[drawer-in_320ms_cubic-bezier(0.2,0,0,1)] data-[state=closed]:animate-[drawer-out_240ms_cubic-bezier(0.4,0,0.6,1)_forwards]"
          >
            <div className="flex h-16 items-center justify-between pl-5 pr-2">
              <DialogPrimitive.Title asChild>
                <span>
                  <Brand />
                </span>
              </DialogPrimitive.Title>
              <DialogPrimitive.Close className={headerButton} aria-label={t.shell.layout.closeMenu}>
                <X className="size-5" strokeWidth={1.75} />
              </DialogPrimitive.Close>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
              <NavigationList onNavigate={onNavigate} />
            </div>
            <div className="border-t border-rule px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              <AccountRows onNavigate={onNavigate} />
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <p className="min-w-0 flex-1 truncate px-1 text-[0.9375rem] font-semibold">{currentSectionLabel(pathname)}</p>

      <button type="button" onClick={openSearch} className={headerButton} aria-label={t.shell.layout.search}>
        <Search className="size-5" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        onClick={toggleAssistant}
        aria-pressed={assistantOpen}
        aria-label={t.shell.layout.assistant}
        className={cn(headerButton, assistantOpen && "bg-tint text-accent")}
      >
        <MessagesSquare className="size-5" strokeWidth={1.75} />
      </button>
    </header>
  );
}

/**
 * The phone's bottom bar. In a class, Classes takes Tasks' place (Tasks stays in the menu); the
 * first time, a pointer at its icon says so, with the page dimmed, and goes away on a tap.
 */
export function BottomNav() {
  const navigate = useNavigate();
  const t = useT();
  const { data: myClasses } = useMyClasses();
  const inClass = (myClasses?.classes.length ?? 0) > 0;
  const items = inClass
    ? mainNavItems.map((item) => (item.to === "/tasks" ? { to: "/my-classes", label: t.shell.layout.classes, icon: Users } : item))
    : mainNavItems;
  const { isTipDismissed, dismissTip } = usePreferences();
  const classesRef = useRef<HTMLAnchorElement>(null);
  const [tip, setTip] = useState<{ left: number; bottom: number } | null>(null);

  useEffect(() => {
    if (!inClass || isTipDismissed(CLASSES_TIP)) return;
    // Only where the bottom bar shows, and only when no other window came up this visit.
    if (!window.matchMedia("(max-width: 1023.98px)").matches) return;
    try {
      if (sessionStorage.getItem(POPUP_SHOWN_KEY)) return;
    } catch {
      // storage unavailable: show it anyway
    }
    const timer = window.setTimeout(() => {
      try {
        if (sessionStorage.getItem(POPUP_SHOWN_KEY)) return;
        sessionStorage.setItem(POPUP_SHOWN_KEY, "classes");
      } catch {
        // storage unavailable
      }
      const rect = classesRef.current?.getBoundingClientRect();
      if (rect) setTip({ left: rect.left + rect.width / 2, bottom: window.innerHeight - rect.top + 10 });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [inClass, isTipDismissed]);

  function closeTip() {
    setTip(null);
    dismissTip(CLASSES_TIP);
  }
  // It covers the page, so the system Back button closes it.
  useCloseOnBack(Boolean(tip), closeTip);

  return (
    <>
      <nav
        aria-label={t.shell.layout.sections}
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-rule bg-canvas pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            ref={item.to === "/my-classes" ? classesRef : undefined}
            onClick={(e) => {
              // Back to the note you had open, if you left Notes only a little while ago (lib/sectionMemory.ts).
              const back = sectionReturnPath(item.to);
              if (back) {
                e.preventDefault();
                navigate(back);
              }
            }}
            className={({ isActive }) =>
              cn(
                "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-[color,opacity] active:opacity-60",
                isActive ? "text-fg" : "text-fg-faint",
                tip && item.to === "/my-classes" && "relative z-[60] text-fg"
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className={cn("size-5", (isActive || (tip && item.to === "/my-classes")) && "text-accent")} strokeWidth={isActive ? 2 : 1.75} />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {tip && (
        <div className="fixed inset-0 z-50 animate-[scrim-in_200ms_ease-out] bg-[oklch(0.14_0.01_265/0.55)] lg:hidden" onClick={closeTip} role="dialog" aria-label={t.shell.layout.classesMovedTitle}>
          <div className="absolute w-64 -translate-x-1/2" style={{ left: Math.min(Math.max(tip.left, 140), window.innerWidth - 140), bottom: tip.bottom }}>
          <div className="pop-in relative rounded-md border border-rule bg-raised px-4 py-3 shadow-lg">
            <p className="text-sm font-medium text-fg">{t.shell.layout.classesMovedTitle}</p>
            <p className="mt-1 text-[0.8125rem] leading-relaxed text-fg-muted">{t.shell.layout.classesMovedText}</p>
            <p className="mt-2 text-meta text-accent">{t.shell.layout.gotIt}</p>
            <span
              aria-hidden
              className="absolute -bottom-1.5 size-3 rotate-45 border-b border-r border-rule bg-raised"
              style={{ left: `calc(${tip.left - Math.min(Math.max(tip.left, 140), window.innerWidth - 140)}px + 50% - 6px)` }}
            />
          </div>
          </div>
        </div>
      )}
    </>
  );
}
