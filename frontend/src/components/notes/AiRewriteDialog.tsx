import { useMutation } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import * as aiApi from "@/api/ai";
import { getErrorMessage } from "@/api/client";
import { MarkdownRenderer } from "@/components/notes/MarkdownRenderer";
import { Button } from "@/components/ui/button";
import { InlineError } from "@/components/shared/EmptyState";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/label";
import { SkeletonLines } from "@/components/ui/skeleton";
import { useT } from "@/i18n";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Step = "config" | "loading" | "result";
type Scope = "full" | "selection";

interface SelectionRange {
  start: number;
  end: number;
}

interface AiRewriteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  noteId: string;
  contentMarkdown: string;
  onApply: (newContent: string) => void;
}

export function AiRewriteDialog({ open, onOpenChange, noteId, contentMarkdown, onApply }: AiRewriteDialogProps) {
  const { common: tc, notes: { rewrite: t } } = useT();
  const scopes: { value: Scope; label: string; description: string }[] = [
    { value: "full", label: t.scopeFull, description: t.scopeFullDescription },
    { value: "selection", label: t.scopeSelection, description: t.scopeSelectionDescription },
  ];
  const [step, setStep] = useState<Step>("config");
  const [scope, setScope] = useState<Scope>("full");
  const [instructions, setInstructions] = useState("");
  const [selection, setSelection] = useState<SelectionRange | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Every time the dialog is (re)opened it starts from a clean slate - a half-finished
  // rewrite from a previous visit shouldn't linger.
  useEffect(() => {
    if (open) {
      setStep("config");
      setScope("full");
      setInstructions("");
      setSelection(null);
      setResult(null);
      setError(null);
    }
  }, [open]);

  const rewriteMutation = useMutation({
    mutationFn: () => {
      const trimmedInstructions = instructions.trim() || undefined;
      if (scope === "selection" && selection) {
        return aiApi.rewriteNote(noteId, {
          scope: "selection",
          selectionText: contentMarkdown.slice(selection.start, selection.end),
          instructions: trimmedInstructions,
        });
      }
      return aiApi.rewriteNote(noteId, { scope: "full", instructions: trimmedInstructions });
    },
    onSuccess: (data) => {
      setResult(data.rewritten);
      setStep("result");
    },
    onError: (err) => {
      setError(getErrorMessage(err, t.failed));
      setStep("config");
    },
  });

  function handleGenerate() {
    if (scope === "selection" && !selection) return;
    setError(null);
    setStep("loading");
    rewriteMutation.mutate();
  }

  function handleApply() {
    if (!result) return;
    if (scope === "selection" && selection) {
      onApply(contentMarkdown.slice(0, selection.start) + result + contentMarkdown.slice(selection.end));
    } else {
      onApply(result);
    }
    onOpenChange(false);
  }

  function handleTextareaSelect(e: React.SyntheticEvent<HTMLTextAreaElement>) {
    const target = e.currentTarget;
    if (target.selectionStart === target.selectionEnd) {
      setSelection(null);
    } else {
      setSelection({ start: target.selectionStart, end: target.selectionEnd });
    }
  }

  const originalSnippet = scope === "selection" && selection ? contentMarkdown.slice(selection.start, selection.end) : contentMarkdown;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          {step === "config" && (
            <DialogDescription>
              {t.description}
            </DialogDescription>
          )}
        </DialogHeader>

        {step === "config" && (
          <div className="space-y-6">
            <InlineError>{error}</InlineError>

            <fieldset className="space-y-2">
              <legend className="mb-2 text-[0.8125rem] font-medium text-fg-muted">{t.whatToRewrite}</legend>
              <div role="radiogroup" className="divide-y divide-rule border-y border-rule">
                {scopes.map((option) => {
                  const selected = scope === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setScope(option.value)}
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

            {scope === "selection" && (
              <Field
                label={t.selectPassage}
                hint={
                  <span className={cn(!selection && "text-warn")}>
                    {selection ? t.charactersSelected(selection.end - selection.start) : t.selectHint}
                  </span>
                }
              >
                <Textarea
                  readOnly
                  value={contentMarkdown}
                  onSelect={handleTextareaSelect}
                  className="h-44 resize-none bg-panel font-mono text-[0.8125rem]"
                />
              </Field>
            )}

            <Field label={t.instructions} htmlFor="rewrite-instructions">
              <Textarea
                id="rewrite-instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={t.examples}
                className="h-20 resize-none"
              />
            </Field>
          </div>
        )}

        {step === "loading" && (
          <div className="space-y-4 py-2" aria-live="polite">
            <p className="text-sm text-fg-muted">{scope === "selection" ? t.loadingSelection : t.loadingNote}</p>
            <SkeletonLines lines={5} />
          </div>
        )}

        {step === "result" && result && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <p className="text-[0.8125rem] font-medium text-fg-muted">{t.original}</p>
                <div className="h-72 overflow-y-auto rounded-md border border-rule px-4 py-3">
                  <MarkdownRenderer content={originalSnippet} variant="compact" />
                </div>
              </div>
              <div className="min-w-0 space-y-2">
                <p className="text-[0.8125rem] font-medium text-accent">{t.rewritten}</p>
                <div className="h-72 overflow-y-auto rounded-md border border-accent/40 px-4 py-3">
                  <MarkdownRenderer content={result} variant="compact" />
                </div>
              </div>
            </div>
            <p className="text-meta text-fg-faint">
              {scope === "selection" ? t.replacesSelection : t.replacesNote}
            </p>
          </div>
        )}

        <DialogFooter>
          {step === "config" && (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                {tc.cancel}
              </Button>
              <Button onClick={handleGenerate} disabled={rewriteMutation.isPending || (scope === "selection" && !selection)}>
                {t.rewrite}
              </Button>
            </>
          )}
          {step === "result" && (
            <>
              <Button variant="ghost" onClick={() => setStep("config")}>
                <ArrowLeft /> {t.changeAndRetry}
              </Button>
              <Button onClick={handleApply}>{t.useVersion}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
