import { ChartNoAxesColumn, ChevronDown, MessagesSquare, Pin, Search, Settings, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { BackButton } from "@/components/layout/BackButton";
import { usePressMenu } from "@/components/shared/PressMenu";
import { SubjectSwatch } from "@/components/shared/SubjectSwatch";
import { Kbd } from "@/components/ui/kbd";
import { useAiPanel } from "@/hooks/useAiPanel";
import { usePreferences } from "@/hooks/usePreferences";
import { useShell } from "@/hooks/useShell";
import { useSubjects } from "@/hooks/useSubjects";
import { mainNavItems } from "@/lib/nav";
import { useOpenTimetablePrompt } from "@/hooks/useTimetablePrompt";
import { modKey } from "@/lib/platform";
import { sectionReturnPath } from "@/lib/sectionMemory";
import { useMyClasses } from "@/hooks/useClassGroups";
import { useAuth } from "@/hooks/useAuth";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import type { Subject } from "@/types";

const navRowClasses = (active: boolean) =>
  cn(
    "group flex h-11 items-center gap-3 rounded-md px-2.5 text-[0.9375rem] transition-colors active:bg-tint lg:h-9",
    active ? "bg-tint font-medium text-fg" : "text-fg-muted hover:bg-tint/60 hover:text-fg"
  );

const navIconClasses = (active: boolean) =>
  cn("size-[1.125rem] shrink-0", active ? "text-accent" : "text-fg-faint group-hover:text-fg-muted");

/** Sections, then subjects, then the assistant. Shared by the desktop sidebar and phone drawer. */
export function NavigationList({ onNavigate }: { onNavigate?: (to: string) => void }) {
  const { data: subjects } = useSubjects();
  const navigate = useNavigate();
  // Classes are shown to people in one, or allowed to create one; nobody else sees the section.
  const { user } = useAuth();
  const { data: classes } = useMyClasses(Boolean(user));
  const t = useT();
  const showClasses = Boolean(user?.canCreateClasses || (classes?.classes.length ?? 0) > 0);

  return (
    <>
      <nav aria-label={t.shell.layout.sections} className="space-y-px">
        {mainNavItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={(e) => {
              // Back to the note you had open, if you left Notes only a little while ago (lib/sectionMemory.ts).
              const back = sectionReturnPath(item.to);
              if (back) {
                e.preventDefault();
                navigate(back);
              }
              onNavigate?.(back ?? item.to);
            }}
            className={({ isActive }) => navRowClasses(isActive)}
          >
            {({ isActive }) => (
              <>
                <item.icon className={navIconClasses(isActive)} strokeWidth={1.75} />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
        {showClasses && (
          <NavLink to="/my-classes" onClick={() => onNavigate?.("/my-classes")} className={({ isActive }) => navRowClasses(isActive)}>
            {({ isActive }) => (
              <>
                <Users className={navIconClasses(isActive)} strokeWidth={1.75} />
                {t.shell.layout.classes}
              </>
            )}
          </NavLink>
        )}
      </nav>

      <div className="mt-7">
        <div className="mb-1 flex h-6 items-center justify-between pl-2.5">
          <p className="group-label text-[0.8125rem]">{t.shell.layout.subjects}</p>
        </div>
        <SubjectList subjects={subjects} onNavigate={onNavigate} />
      </div>
    </>
  );
}

const DEFAULT_SUBJECT_COUNT = 6;

function SubjectRow({
  subject,
  pinned,
  canMoveUp,
  canMoveDown,
  onNavigate,
  onPin,
  onMove,
}: {
  subject: Subject;
  pinned: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onNavigate?: (to: string) => void;
  onPin: (pin: boolean) => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const navigate = useNavigate();
  const t = useT();
  const to = `/subjects/${subject.id}`;
  const { handlers, menu } = usePressMenu([
    {
      label: t.common.open,
      onSelect: () => {
        navigate(to);
        onNavigate?.(to);
      },
    },
    { label: pinned ? t.shell.layout.unpin : t.shell.layout.pinToTop, onSelect: () => onPin(!pinned) },
    pinned && canMoveUp && { label: t.shell.layout.moveUp, onSelect: () => onMove(-1) },
    pinned && canMoveDown && { label: t.shell.layout.moveDown, onSelect: () => onMove(1) },
  ]);
  return (
    <>
      <NavLink
        to={to}
        onClick={() => onNavigate?.(to)}
        className={({ isActive }) => cn(navRowClasses(isActive), "select-none [-webkit-touch-callout:none]")}
        {...handlers}
      >
        <span className="flex size-[1.125rem] items-center justify-center">
          <SubjectSwatch color={subject.color} />
        </span>
        <span className="flex-1 truncate">{subject.name}</span>
        {pinned && <Pin className="size-3 shrink-0 text-fg-faint" aria-label={t.shell.layout.pinned} />}
      </NavLink>
      {menu}
    </>
  );
}

/**
 * Subjects in the sidebar: pinned ones first, in the order chosen, then the rest. Only the
 * first few show (a preference) - the rest behind "Show more"; the open subject always shows.
 * Right-click or long-press a subject to pin it or move it.
 */
function SubjectList({ subjects, onNavigate }: { subjects: Subject[] | undefined; onNavigate?: (to: string) => void }) {
  const { preferences, updatePreferences } = usePreferences();
  const [expanded, setExpanded] = useState(false);
  const { pathname } = useLocation();
  const t = useT();
  const openTimetablePrompt = useOpenTimetablePrompt();
  if (!subjects) return null;
  // Subjects come only from the timetable: with none, the way to add it.
  if (subjects.length === 0)
    return (
      <button type="button" onClick={() => openTimetablePrompt()} className="px-2.5 py-1 text-left text-[0.8125rem] text-accent hover:underline">
        {t.shell.layout.addTimetable}
      </button>
    );

  const byId = new Map(subjects.map((s) => [s.id, s]));
  const pinnedIds = (preferences.pinnedSubjects ?? []).filter((id) => byId.has(id));
  const ordered = [...pinnedIds.map((id) => byId.get(id)!), ...subjects.filter((s) => !pinnedIds.includes(s.id))];
  const limit = preferences.sidebarSubjectCount ?? DEFAULT_SUBJECT_COUNT;
  const shownCount = limit === 0 ? ordered.length : Math.max(limit, pinnedIds.length);
  const activeId = pathname.match(/^\/subjects\/([^/]+)/)?.[1];
  const visible = expanded ? ordered : ordered.filter((s, i) => i < shownCount || s.id === activeId);
  const hidden = ordered.length - visible.length;

  function setPinned(next: string[]) {
    updatePreferences({ pinnedSubjects: next });
  }

  return (
    <div className="space-y-px">
      {visible.map((subject) => {
        const index = pinnedIds.indexOf(subject.id);
        return (
          <SubjectRow
            key={subject.id}
            subject={subject}
            pinned={index !== -1}
            canMoveUp={index > 0}
            canMoveDown={index !== -1 && index < pinnedIds.length - 1}
            onNavigate={onNavigate}
            onPin={(pin) => setPinned(pin ? [...pinnedIds, subject.id] : pinnedIds.filter((id) => id !== subject.id))}
            onMove={(delta) => {
              const next = [...pinnedIds];
              next.splice(index, 1);
              next.splice(index + delta, 0, subject.id);
              setPinned(next);
            }}
          />
        );
      })}
      {(hidden > 0 || expanded) && ordered.length > shownCount && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex h-10 w-full items-center gap-3 rounded-md px-2.5 text-sm text-fg-faint transition-colors hover:bg-tint/60 hover:text-fg lg:h-8"
        >
          <ChevronDown className={cn("size-[1.125rem] transition-transform", expanded && "rotate-180")} strokeWidth={1.75} />
          {expanded ? t.common.showLess : t.shell.layout.showMoreCount(hidden)}
        </button>
      )}
    </div>
  );
}

export function AccountRows({ onNavigate }: { onNavigate?: (to: string) => void }) {
  const t = useT();
  const { user } = useAuth();
  return (
    <div className="space-y-px">
      <NavLink to="/profile" onClick={() => onNavigate?.("/profile")} className={({ isActive }) => navRowClasses(isActive)}>
        {({ isActive }) => (
          <>
            <ChartNoAxesColumn className={navIconClasses(isActive)} strokeWidth={1.75} />
            {t.shell.layout.profileAndStats}
          </>
        )}
      </NavLink>
      <NavLink to="/settings" onClick={() => onNavigate?.("/settings")} className={({ isActive }) => navRowClasses(isActive)}>
        {({ isActive }) => (
          <>
            <Settings className={navIconClasses(isActive)} strokeWidth={1.75} />
            {t.shell.layout.settings}
          </>
        )}
      </NavLink>
      {user?.role === "superadmin" && (
        <NavLink to="/admin" onClick={() => onNavigate?.("/admin")} className={({ isActive }) => navRowClasses(isActive)}>
          {({ isActive }) => (
            <>
              <ShieldCheck className={navIconClasses(isActive)} strokeWidth={1.75} />
              {t.account.admin.title}
            </>
          )}
        </NavLink>
      )}
    </div>
  );
}

/** Desktop navigation: narrow, quiet, always there. */
/** The app's mark and name. */
export function Brand() {
  return (
    <span className="flex items-center gap-3">
      <img src="/logo.svg" alt="" className="h-10 w-auto" />
      <span className="text-[1.375rem] font-semibold tracking-[-0.02em] text-fg">Study</span>
    </span>
  );
}

export function Sidebar() {
  const { openSearch } = useShell();
  const { isOpen: assistantOpen, toggle: toggleAssistant } = useAiPanel();
  const t = useT();

  return (
    <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-rule bg-panel lg:flex">
      <div className="flex h-20 items-center justify-between px-5">
        <Brand />
        <div className="me-2">
          <BackButton variant="sidebar" />
        </div>
      </div>

      <div className="space-y-px px-3">
        <button
          type="button"
          onClick={openSearch}
          className="flex h-9 w-full items-center gap-3 rounded-md border border-rule px-2.5 text-[0.9375rem] text-fg-faint transition-colors hover:border-rule-strong hover:text-fg-muted"
        >
          <Search className="size-[1.125rem]" strokeWidth={1.75} />
          <span className="flex-1 text-left">{t.shell.layout.search}</span>
          <Kbd>{modKey} K</Kbd>
        </button>
        <button
          type="button"
          onClick={toggleAssistant}
          aria-pressed={assistantOpen}
          className={cn(navRowClasses(assistantOpen), "mt-1 w-full")}
        >
          <MessagesSquare className={navIconClasses(assistantOpen)} strokeWidth={1.75} />
          <span className="flex-1 text-left">{t.shell.layout.assistant}</span>
          <Kbd>{modKey} J</Kbd>
        </button>
      </div>

      <div className="mt-5 flex-1 overflow-y-auto px-3 pb-4">
        <NavigationList />
      </div>

      <div className="border-t border-rule px-3 py-3">
        <AccountRows />
      </div>
    </aside>
  );
}
