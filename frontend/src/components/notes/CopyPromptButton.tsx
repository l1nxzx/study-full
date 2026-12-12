import { Check, CircleHelp, ClipboardCopy } from "lucide-react";
import { usePreferences } from "@/hooks/usePreferences";
import { PROMPT_GUIDE_TIP, PromptGuide } from "./NoteGuides";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/i18n";
import {
  buildConversionPrompt,
  PROMPT_FIDELITIES,
  PROMPT_SOURCES,
  type PromptFidelity,
  type PromptSource,
} from "@/lib/notesPrompt";
import { cn } from "@/lib/utils";

interface CopyPromptButtonProps {
  subjectName?: string;
  className?: string;
}

const STORAGE_KEY = "study.conversionPrompt";

function loadChoice(): { source: PromptSource; fidelity: PromptFidelity } {
  const fallback = { source: "handwritten" as PromptSource, fidelity: "exact" as PromptFidelity };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    return {
      source: PROMPT_SOURCES.some((o) => o.value === saved?.source) ? saved.source : fallback.source,
      fidelity: PROMPT_FIDELITIES.some((o) => o.value === saved?.fidelity) ? saved.fidelity : fallback.fidelity,
    };
  } catch {
    return fallback;
  }
}

function OptionList<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { value: T; label: string; description: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[0.8125rem] font-medium text-fg-muted">{legend}</legend>
      <div role="radiogroup" aria-label={legend} className="divide-y divide-rule border-y border-rule">
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={cn("flex w-full items-start gap-3 px-2 py-3 text-left transition-colors", selected ? "bg-accent/[0.07]" : "hover:bg-tint/60")}
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  selected ? "border-accent-fill" : "border-rule-strong"
                )}
              >
                {selected && <span className="size-2 rounded-full bg-accent-fill" />}
              </span>
              <span>
                <span className="block text-sm font-medium text-fg">{option.label}</span>
                <span className="block text-[0.8125rem] text-fg-muted">{option.description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

// Opens the choice of ChatGPT/Claude prompt for turning class material into Markdown ready to
// paste into the content field: what is being converted (handwritten notes or a presentation)
// and how freely the AI may treat it. The prompt is generated per-subject so the AI has that
// context, and the last choice is remembered on this device.
export function CopyPromptButton({ subjectName, className }: CopyPromptButtonProps) {
  const { common: tc, notes: { copyPrompt: t, promptGuide: tg } } = useT();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(loadChoice);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  // Its own short guide: the first time it's opened, and from the Guide button in it.
  const { isTipDismissed, dismissTip } = usePreferences();
  const [guide, setGuide] = useState(false);

  function update(next: Partial<typeof choice>) {
    const merged = { ...choice, ...next };
    setChoice(merged);
    setCopied(false);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // storage unavailable - the choice just isn't remembered
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildConversionPrompt({ ...choice, subjectName }));
      setFailed(false);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 900);
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setCopied(false);
          setFailed(false);
          if (isTipDismissed(PROMPT_GUIDE_TIP)) setOpen(true);
          else setGuide(true);
        }}
        title={t.buttonTitle}
        className={cn(
          "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2 text-[0.8125rem] text-fg-muted transition-colors hover:bg-tint hover:text-fg",
          className
        )}
      >
        <ClipboardCopy className="size-3.5" />
        {t.button}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center justify-between gap-3 pr-8">
              <DialogTitle>{t.title}</DialogTitle>
              <Button
                variant="ghost"
                size="sm"
                className="-my-1"
                onClick={() => {
                  setOpen(false);
                  setGuide(true);
                }}
              >
                <CircleHelp /> {tg.button}
              </Button>
            </div>
            <DialogDescription>
              {t.description}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6">
            <OptionList legend={t.sourceLegend} options={PROMPT_SOURCES} value={choice.source} onChange={(source) => update({ source })} />
            <OptionList
              legend={t.fidelityLegend}
              options={PROMPT_FIDELITIES}
              value={choice.fidelity}
              onChange={(fidelity) => update({ fidelity })}
            />
            {failed && (
              <p role="alert" className="text-[0.8125rem] text-bad">
                {t.copyFailed}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {tc.close}
            </Button>
            <Button onClick={handleCopy}>
              {copied ? <Check className="size-4" /> : <ClipboardCopy className="size-4" />}
              {copied ? t.copied : t.copy}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PromptGuide
        open={guide}
        onOpenChange={setGuide}
        onDone={() => {
          dismissTip(PROMPT_GUIDE_TIP);
          setOpen(true);
        }}
      />
    </>
  );
}
