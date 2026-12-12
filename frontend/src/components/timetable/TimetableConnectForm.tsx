import { ClipboardPaste } from "lucide-react";
import { useState, type FormEvent } from "react";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConnectSchedule } from "@/hooks/useScheduleIntegration";
import { useT } from "@/i18n";
import { looksLikeEdupageLink } from "@/lib/edupageLink";

// The field for your EduPage calendar link, with a Paste button. A link that isn't an EduPage
// calendar link is pointed out before it's sent. On success, `onConnected`.

export function TimetableConnectForm({ onConnected, submitLabel, autoFocus }: { onConnected: () => void; submitLabel?: string; autoFocus?: boolean }) {
  const t = useT().account.timetableGuide;
  const connect = useConnectSchedule();
  const [url, setUrl] = useState("");
  const [wrong, setWrong] = useState(false);

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        setWrong(!looksLikeEdupageLink(text));
      }
    } catch {
      // No clipboard access (browser setting): the field stays for pasting by hand.
      document.getElementById("edupage-link")?.focus();
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const value = url.trim();
    if (!value) return;
    if (!looksLikeEdupageLink(value)) return setWrong(true);
    const full = /^[a-z]+:\/\//i.test(value) ? value : `https://${value}`;
    connect.mutate(full, { onSuccess: onConnected });
  }

  return (
    <form onSubmit={submit}>
      <div className="flex gap-2">
        <Input
          id="edupage-link"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setWrong(false);
          }}
          placeholder="https://...edupage.org/webcal?..."
          aria-label={t.pasteTitle}
          inputMode="url"
          autoComplete="off"
          autoFocus={autoFocus}
          className="min-w-0 flex-1"
        />
        <Button type="button" variant="outline" onClick={() => void paste()}>
          <ClipboardPaste /> {t.paste}
        </Button>
      </div>
      {wrong && <p className="mt-2 text-[0.8125rem] text-warn">{t.notEdupageLink}</p>}
      <InlineError className="mt-2">{connect.error ? getErrorMessage(connect.error, t.couldNotConnect) : null}</InlineError>
      <Button type="submit" size="lg" className="mt-3 w-full" disabled={!url.trim() || connect.isPending}>
        {connect.isPending ? t.connecting : (submitLabel ?? t.connect)}
      </Button>
    </form>
  );
}
