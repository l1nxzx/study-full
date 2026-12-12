import { Bot, Camera, ClipboardCopy, ClipboardPaste, ListChecks, NotebookText, SearchCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { Walkthrough, type WalkthroughStep } from "@/components/shared/Walkthrough";
import { useT } from "@/i18n";

// The guide to making a note from handwritten notes with an AI (opened the first time someone
// starts a new note, and from the Guide button), and the shorter one for the conversion prompt
// (the first time it's opened, and from its own Guide button).

export const NOTE_GUIDE_TIP = "note-guide";
export const PROMPT_GUIDE_TIP = "prompt-guide";

function Lines({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 marker:text-fg-faint">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  );
}

export function NoteGuide({ open, onOpenChange, onDone, required }: { open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void; required?: boolean }) {
  const t = useT().notes.noteGuide;
  const steps: WalkthroughStep[] = [
    { icons: [Camera, Sparkles, NotebookText], title: t.introTitle, text: <p>{t.introText}</p> },
    { icons: [Camera], title: t.photosTitle, text: <Lines items={t.photosTips} /> },
    { icons: [ClipboardCopy], title: t.promptTitle, text: <p>{t.promptText}</p> },
    {
      icons: [Bot],
      title: t.aiTitle,
      text: (
        <>
          <p>{t.aiText}</p>
          <p className="text-[0.8125rem] text-fg-faint">{t.aiWhich}</p>
        </>
      ),
    },
    { icons: [ClipboardPaste], title: t.pasteTitle, text: <p>{t.pasteText}</p> },
    { icons: [SearchCheck], title: t.checkTitle, text: <Lines items={t.checkPoints} />, tone: "warn" },
  ];
  return <Walkthrough open={open} onOpenChange={onOpenChange} steps={steps} onDone={onDone} confirm={t.confirm} required={required} />;
}

export function PromptGuide({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const t = useT().notes.promptGuide;
  const steps: WalkthroughStep[] = [
    { icons: [ListChecks], title: t.sourceTitle, text: <p>{t.sourceText}</p> },
    { icons: [SlidersHorizontal], title: t.fidelityTitle, text: <p>{t.fidelityText}</p> },
    { icons: [ClipboardCopy, Bot, ClipboardPaste], title: t.copyTitle, text: <p>{t.copyText}</p> },
  ];
  return <Walkthrough open={open} onOpenChange={onOpenChange} steps={steps} onDone={onDone} />;
}
