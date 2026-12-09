import { ArrowUpRight, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useState } from "react";
import { AskView } from "@/components/ai-panel/AskView";
import { FlashcardsTool } from "@/components/ai-panel/tools/FlashcardsTool";
import { NotesRevealToggle } from "@/components/ai-panel/tools/NotesRevealToggle";
import { QuizTool } from "@/components/ai-panel/tools/QuizTool";
import { ToolBody } from "@/components/ai-panel/tools/ToolParts";
import { useAiPanel, type AiToolMode } from "@/hooks/useAiPanel";
import { useAiStatus } from "@/hooks/useAiStatus";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useT } from "@/i18n";
import { useCloseOnBack } from "@/lib/closeOnBack";
import { cn } from "@/lib/utils";
import { AiAllowance } from "./AiAllowance";

const TABS: { mode: AiToolMode; key: "ask" | "quiz" | "flashcards" }[] = [
  { mode: "none", key: "ask" },
  { mode: "quiz", key: "quiz" },
  { mode: "flashcards", key: "flashcards" },
];

const iconButton =
  "flex size-9 shrink-0 items-center justify-center rounded-md text-fg-faint transition-colors hover:bg-tint hover:text-fg lg:size-8";

/**
 * The assistant workspace. On desktop it's a column beside the page (it pushes the content
 * over rather than covering it, so the note stays readable next to it); on phones it takes the
 * whole screen. With a note open it offers four tools as tabs - each with an interface built
 * for its job - and they stay mounted while you switch, so a half-finished quiz isn't lost.
 */
export function AiPanel() {
  const t = useT();
  const { isOpen, close, toolMode, setToolMode, activeNote } = useAiPanel();
  // Below 1280px the assistant covers the page, so Back closes it rather than moving the page
  // underneath. From 1280px it's a column beside the page and Back belongs to the page.
  const docked = useMediaQuery("(min-width: 1280px)");
  useCloseOnBack(isOpen && !docked, close);
  const aiEnabled = useAiStatus();
  // Tools are mounted the first time they're opened and kept until the note changes. Derived
  // during render (React's "adjusting state when a prop changes" pattern), not in an effect.
  const [visited, setVisited] = useState<{ noteId?: string; modes: Set<AiToolMode> }>({ modes: new Set(["none"]) });
  let nextVisited = visited;
  if (visited.noteId !== activeNote?.id) nextVisited = { noteId: activeNote?.id, modes: new Set(["none"]) };
  if (!nextVisited.modes.has(toolMode)) nextVisited = { ...nextVisited, modes: new Set(nextVisited.modes).add(toolMode) };
  if (nextVisited !== visited) setVisited(nextVisited);

  const mode: AiToolMode = activeNote ? toolMode : "none";
  const showNoteToggle = activeNote && mode === "quiz";

  return (
    <aside
      aria-label={t.assistant.panel.assistant}
      hidden={!isOpen}
      className={cn(
        // Phones: the whole screen. Mid-size screens: a sheet over the right edge. Wide screens:
        // a column that pushes the page over, so the note stays readable beside it.
        "fixed inset-0 z-50 flex-col bg-panel",
        "lg:left-auto lg:w-[26rem] lg:border-l lg:border-rule lg:shadow-lg",
        "xl:static xl:z-auto xl:h-full xl:shrink-0 xl:shadow-none 2xl:w-[30rem]",
        isOpen ? "flex" : "hidden"
      )}
    >
      <header className="shrink-0 border-b border-rule pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center gap-2 pl-5 pr-3 lg:h-16">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-fg">{t.assistant.panel.assistant}</p>
            <p className="truncate text-meta text-fg-faint">
              {activeNote ? t.assistant.panel.workingFrom(activeNote.title) : t.assistant.panel.generalHelp}
            </p>
          </div>
          {aiEnabled !== false && <AiAllowance className="shrink-0" />}
          <button type="button" onClick={close} className={iconButton} title={t.assistant.panel.closeAssistant} aria-label={t.assistant.panel.closeAssistant}>
            <X className="size-4" />
          </button>
        </div>

        {activeNote && aiEnabled !== false && (
          <div className="flex items-end justify-between gap-2 px-5">
            <div role="tablist" aria-label={t.assistant.panel.tools} className="-mb-px flex gap-5">
              {TABS.map((tab) => {
                const selected = mode === tab.mode;
                return (
                  <button
                    key={tab.mode}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setToolMode(tab.mode)}
                    className={cn(
                      "h-10 border-b-2 text-sm font-medium transition-colors",
                      selected ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg"
                    )}
                  >
                    {t.assistant.panel.tabs[tab.key]}
                  </button>
                );
              })}
            </div>
            {showNoteToggle ? (
              <div className="mb-1.5 hidden lg:block">
                <NotesRevealToggle />
              </div>
            ) : activeNote.shared ? null : (
              <Link
                to={`/tests/new?noteIds=${activeNote.id}`}
                onClick={() => {
                  // On narrower screens the panel covers the page; get it out of the way once the
                  // page has moved on (closing first would let the panel's history step undo the link).
                  if (!window.matchMedia("(min-width: 1280px)").matches) window.setTimeout(close, 100);
                }}
                className="mb-1.5 inline-flex h-7 items-center gap-1 rounded-sm px-1.5 text-meta text-fg-muted transition-colors hover:bg-tint hover:text-fg"
                title={t.assistant.panel.testLinkTitle}
              >
                {t.assistant.panel.testLink} <ArrowUpRight className="size-3.5" />
              </Link>
            )}
          </div>
        )}
      </header>

      {aiEnabled === false ? (
        <div className="px-5 py-6">
          <p className="text-sm font-medium text-fg">{t.assistant.panel.unavailableTitle}</p>
          <p className="mt-1 text-sm leading-relaxed text-fg-muted">
            {t.assistant.panel.unavailableBody}
          </p>
        </div>
      ) : (
        <>
          <div className={cn("min-h-0 flex-1 flex-col", mode === "none" ? "flex" : "hidden")}>
            <AskView />
          </div>

          {activeNote && (
            <>
              {nextVisited.modes.has("quiz") && (
                <ToolBody className={mode === "quiz" ? "block" : "hidden"}>
                  <QuizTool key={activeNote.id} noteId={activeNote.id} noteTitle={activeNote.title} active={isOpen && mode === "quiz"} />
                </ToolBody>
              )}
              {nextVisited.modes.has("flashcards") && (
                <ToolBody className={mode === "flashcards" ? "block" : "hidden"}>
                  <FlashcardsTool
                    key={activeNote.id}
                    noteId={activeNote.id}
                    noteTitle={activeNote.title}
                    active={isOpen && mode === "flashcards"}
                  />
                </ToolBody>
              )}
            </>
          )}
        </>
      )}
    </aside>
  );
}
