import { useMutation } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import * as aiApi from "@/api/ai";
import { getErrorMessage } from "@/api/client";
import { InlineMarkdown } from "@/components/notes/InlineMarkdown";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Segmented } from "@/components/ui/segmented";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { GeneratingState, SetupRow, ToolSetup } from "./ToolParts";

const COUNTS = ["5", "10", "15", "20"] as const;

type Mark = "again" | "known";

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable));
}

function Deck({ cards, onNewSet, active }: { cards: aiApi.Flashcard[]; onNewSet: () => void; active: boolean }) {
  const t = useT();
  const f = t.assistant.flashcards;
  // `deck` is the order of card indices for this round: all cards, or just the ones marked "again".
  const [deck, setDeck] = useState(() => cards.map((_, i) => i));
  const [position, setPosition] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [marks, setMarks] = useState<Record<number, Mark>>({});
  const [finished, setFinished] = useState(false);

  const cardIndex = deck[position];
  const card = cards[cardIndex];

  function go(delta: number) {
    const next = position + delta;
    if (next < 0) return;
    if (next >= deck.length) {
      setFinished(true);
      return;
    }
    setPosition(next);
    setRevealed(false);
  }

  function mark(value: Mark) {
    setMarks((m) => ({ ...m, [cardIndex]: value }));
    go(1);
  }

  function startRound(indices: number[]) {
    setDeck(indices);
    setPosition(0);
    setRevealed(false);
    setFinished(false);
    setMarks((m) => {
      const next = { ...m };
      for (const i of indices) delete next[i];
      return next;
    });
  }

  useEffect(() => {
    if (!active || finished) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (e.key === " " || (e.key === "Enter" && !revealed)) {
        e.preventDefault();
        setRevealed((r) => !r);
      } else if (e.key === "ArrowRight") {
        go(1);
      } else if (e.key === "ArrowLeft") {
        go(-1);
      } else if (revealed && e.key === "1") {
        mark("again");
      } else if (revealed && e.key === "2") {
        mark("known");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (finished) {
    const again = deck.filter((i) => marks[i] === "again");
    const known = deck.filter((i) => marks[i] === "known");
    return (
      <div className="space-y-5">
        <div>
          <p className="text-meta text-fg-faint">{f.roundFinished}</p>
          <p className="mt-1 text-xl font-semibold text-fg">
            {f.reviewed(deck.length)}
          </p>
          <p className="mt-1 text-sm text-fg-muted">
            {f.roundSummary(known.length, again.length, deck.length - known.length - again.length)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {again.length > 0 && (
            <Button size="sm" onClick={() => startRound(again)}>
              {f.goOverAgain(again.length)}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => startRound(cards.map((_, i) => i))}>
            {f.startOver}
          </Button>
          <Button size="sm" variant="ghost" onClick={onNewSet}>
            {f.newSet}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-baseline justify-between text-meta">
          <span className="font-medium text-fg-muted">
            {f.card(position + 1)} <span className="text-fg-faint">{f.ofTotal(deck.length)}</span>
          </span>
          {deck.length < cards.length && <span className="text-fg-faint">{f.reviewingMarked}</span>}
        </div>
        <div className="h-0.5 w-full bg-rule">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${((position + (revealed ? 1 : 0.5)) / deck.length) * 100}%` }} />
        </div>
      </div>

      {/* The card itself: a sheet of paper. Question on top; the answer is revealed beneath it. */}
      <div className="overflow-hidden rounded-lg border border-rule bg-canvas">
        <div className="flex min-h-40 items-center px-5 py-7">
          <InlineMarkdown className="w-full text-[1.125rem] leading-relaxed text-fg" content={card.question} />
        </div>
        {revealed ? (
          <div className="border-t border-dashed border-rule-strong px-5 py-5" aria-live="polite">
            <p className="mb-1.5 text-meta text-fg-faint">{f.answer}</p>
            <InlineMarkdown className="text-[1.0625rem] leading-relaxed text-fg" content={card.answer} />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="flex h-12 w-full items-center justify-center gap-2 border-t border-rule text-sm text-fg-muted transition-colors hover:bg-tint/60 hover:text-fg"
          >
            {f.showAnswer} <Kbd className="hidden lg:inline-flex">{f.spaceKey}</Kbd>
          </button>
        )}
      </div>

      {revealed ? (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => mark("again")}>
            {f.again} <Kbd className="hidden lg:inline-flex">1</Kbd>
          </Button>
          <Button variant="outline" onClick={() => mark("known")}>
            {f.gotIt} <Kbd className="hidden lg:inline-flex">2</Kbd>
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" className="-ml-2.5" onClick={() => go(-1)} disabled={position === 0}>
            <ChevronLeft /> {t.common.previous}
          </Button>
          <Button variant="ghost" size="sm" className="-mr-2.5" onClick={() => go(1)}>
            {f.skip} <ChevronRight />
          </Button>
        </div>
      )}

      <p className={cn("hidden text-meta text-fg-faint lg:block")}>{f.keysHint}</p>
    </div>
  );
}

export function FlashcardsTool({ noteId, noteTitle, active }: { noteId: string; noteTitle: string; active: boolean }) {
  const t = useT();
  const f = t.assistant.flashcards;
  const [count, setCount] = useState(10);

  const { mutate, data, isPending, error, reset } = useMutation({
    mutationFn: () => aiApi.generateFlashcards([noteId], count),
  });

  if (isPending) return <GeneratingState label={f.generating(count, noteTitle)} />;

  if (data) {
    if (data.cards.length === 0) {
      return (
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">{f.noneCame}</p>
          <Button size="sm" variant="outline" onClick={() => reset()}>
            {t.common.back}
          </Button>
        </div>
      );
    }
    return <Deck key={data.cards.length + data.cards[0].question} cards={data.cards} onNewSet={() => reset()} active={active} />;
  }

  return (
    <ToolSetup
      intro={f.intro}
      error={error ? getErrorMessage(error, f.generateError) : null}
      submitLabel={f.submit}
      onSubmit={() => mutate()}
    >
      <SetupRow label={f.cards}>
        <Segmented
          label={f.numberOfCards}
          value={String(count) as (typeof COUNTS)[number]}
          onChange={(v) => setCount(Number(v))}
          options={COUNTS.map((n) => ({ value: n, label: n }))}
          className="w-full"
        />
      </SetupRow>
    </ToolSetup>
  );
}
