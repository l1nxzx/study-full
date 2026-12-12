import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { useEffect, useState } from "react";
import * as adminApi from "@/api/admin";
import { getErrorMessage } from "@/api/client";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/useToast";
import { useAuth } from "@/hooks/useAuth";
import { dateLocale, useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { AccountLink } from "@/components/admin/AccountView";

// The admin's Security tab (backend services/security.service.ts): emergency switches to stop
// something at once, the accounts that ran into limits most in the last day (with a button to
// disable one), recent suspicious activity, and server errors. Opening it marks alerts as seen.

const ago = (iso: string) => formatDistanceToNow(parseISO(iso), { addSuffix: true, locale: dateLocale() });

export function SecurityTab() {
  const s = useT().account.security;
  const { user: me } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["admin", "security"], queryFn: adminApi.getSecurity, refetchInterval: 60_000 });
  const [pending, setPending] = useState<{ name: adminApi.SwitchName; on: boolean } | null>(null);
  const [disabling, setDisabling] = useState<{ userId: string; label: string } | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  // Looking at it marks everything so far as seen (the banner elsewhere goes away).
  useEffect(() => {
    void adminApi.markSecuritySeen().then(() => queryClient.setQueryData(["admin", "alerts"], { events: 0, errors: 0 }));
  }, [queryClient]);

  const [reason, setReason] = useState("");
  const [publicMessage, setPublicMessage] = useState("");
  const [announcement, setAnnouncementText] = useState<string | null>(null);
  const flip = useMutation({
    mutationFn: ({ name, on }: { name: adminApi.SwitchName; on: boolean }) => adminApi.setSwitch(name, on, on ? {} : { reason: reason.trim(), message: publicMessage.trim() }),
    onSuccess: (next) => {
      queryClient.setQueryData(["admin", "security"], next);
      void queryClient.invalidateQueries({ queryKey: ["serviceStatus"] });
      setReason("");
      setPublicMessage("");
    },
    onError: (err) => toast({ title: s.couldNotSwitch, description: getErrorMessage(err), variant: "destructive" }),
  });
  const announce = useMutation({
    mutationFn: (message: string | null) => adminApi.setAnnouncement(message),
    onSuccess: () => {
      setAnnouncementText(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "security"] });
      void queryClient.invalidateQueries({ queryKey: ["serviceStatus"] });
    },
    onError: (err) => toast({ title: s.couldNotSwitch, description: getErrorMessage(err), variant: "destructive" }),
  });
  const autoSuspend = useMutation({
    mutationFn: (on: boolean) => adminApi.setAutoSuspend(on),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin", "security"] }),
    onError: (err) => toast({ title: s.couldNotSwitch, description: getErrorMessage(err), variant: "destructive" }),
  });
  const disable = useMutation({
    mutationFn: (userId: string) => adminApi.setDisabled(userId, true),
    onSuccess: () => {
      toast({ title: s.disabled });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err) => toast({ title: s.couldNotDisable, description: getErrorMessage(err), variant: "destructive" }),
  });

  if (isLoading || !data) return <Skeleton className="mt-6 h-40 w-full" />;
  const offCount = data.switches.filter((x) => !x.on).length;

  return (
    <div className="mt-6 space-y-12">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-rule pb-2">
          <h2 className="section-title">{s.switches}</h2>
          {offCount > 0 && <span className="text-meta font-medium text-warn">{s.offCount(offCount)}</span>}
        </div>
        <p className="mt-2 text-[0.8125rem] text-fg-muted">{s.switchesHint}</p>
        <ul className="mt-2 divide-y divide-rule">
          {data.switches.map((sw) => (
            <li key={sw.name} className={cn("flex flex-wrap items-center justify-between gap-3 py-2.5", !sw.on && "bg-warn/[0.06] -mx-2 px-2")}>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-fg">{s.switchNames[sw.name]}</span>
                <span className={cn("block text-meta", sw.on ? "text-fg-faint" : "text-warn")}>
                  {sw.on ? s.switchHints[sw.name] : s.offSince(ago(sw.since!), sw.by ?? "")}
                </span>
                {!sw.on && sw.message && <span className="block text-meta text-fg-muted">{s.publicShown(sw.message)}</span>}
                {!sw.on && sw.reason && <span className="block text-meta text-fg-faint">{s.privateReason(sw.reason)}</span>}
              </span>
              <Segmented
                size="sm"
                label={s.switchNames[sw.name]}
                value={sw.on ? "on" : "off"}
                onChange={(v) => setPending({ name: sw.name, on: v === "on" })}
                options={[
                  { value: "on", label: s.on },
                  { value: "off", label: s.off },
                ]}
              />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="section-title border-b border-rule pb-2">{s.announcement}</h2>
        <p className="mt-2 text-[0.8125rem] text-fg-muted">{s.announcementHint}</p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            announce.mutate((announcement ?? data.announcement?.message ?? "").trim() || null);
          }}
        >
          <Input
            value={announcement ?? data.announcement?.message ?? ""}
            onChange={(e) => setAnnouncementText(e.target.value)}
            maxLength={300}
            placeholder={s.announcementPlaceholder}
            aria-label={s.announcement}
          />
          <div className="flex gap-2">
            <Button type="submit" variant="outline" disabled={announce.isPending || announcement === null}>
              {s.announcementSave}
            </Button>
            {data.announcement && (
              <Button type="button" variant="ghost" disabled={announce.isPending} onClick={() => announce.mutate(null)}>
                {s.announcementRemove}
              </Button>
            )}
          </div>
        </form>
        {data.announcement && <p className="mt-2 text-meta text-fg-faint">{s.announcementSince(ago(data.announcement.at))}</p>}
      </section>

      <section>
        <h2 className="section-title border-b border-rule pb-2">{s.risks}</h2>
        {data.thresholds && <p className="mt-2 text-[0.8125rem] text-fg-muted">{s.risksHint(data.thresholds.watch, data.thresholds.suspend)}</p>}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 py-2.5">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-fg">{s.autoSuspend}</span>
            <span className="block text-meta text-fg-faint">{data.autoSuspend === false ? s.autoSuspendOff : s.autoSuspendOn}</span>
          </span>
          <Segmented
            size="sm"
            label={s.autoSuspend}
            value={data.autoSuspend === false ? "off" : "on"}
            onChange={(v) => autoSuspend.mutate(v === "on")}
            options={[
              { value: "on", label: s.on },
              { value: "off", label: s.off },
            ]}
          />
        </div>
        {(data.risks ?? []).length === 0 ? (
          <p className="py-3 text-sm text-fg-faint">{s.noRisk}</p>
        ) : (
          <ul className="divide-y divide-rule border-t border-rule">
            {(data.risks ?? []).map((r) => (
              <li key={r.userId} className="py-2.5">
                <span className="block truncate text-sm text-fg">
                  <AccountLink userId={r.userId} email={r.email} />{" "}
                  <span className={cn("ml-1 font-medium", r.score >= (data.thresholds?.suspend ?? 100) ? "text-bad" : r.score >= (data.thresholds?.watch ?? 50) ? "text-warn" : "text-fg-muted")}>{s.score(r.score)}</span>
                </span>
                <span className="block truncate text-meta text-fg-muted">
                  {r.reasons
                    .split(", ")
                    .map((part) => {
                      const [rule, pts] = part.split(" ");
                      return `${(s.types as Record<string, string>)[rule] ?? rule} ${pts ?? ""}`;
                    })
                    .join(" · ")}{" "}
                  · {ago(r.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-3 text-[0.8125rem] text-fg-muted">
          <summary className="cursor-pointer text-fg">{s.rules}</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-fg-faint">
            {s.ruleList.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      </section>

      <section>
        <h2 className="section-title border-b border-rule pb-2">{s.channels}</h2>
        <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[0.8125rem]">
          {(["major", "minor", "admin"] as const).map((c) => (
            <li key={c}>
              <span className="text-fg">{s.channelNames[c]}</span>{" "}
              <span className={data.channels?.[c] ? "text-ok" : "text-fg-faint"}>{data.channels?.[c] ? s.channelOn : s.channelOff}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="section-title border-b border-rule pb-2">{s.suspects}</h2>
        {data.suspects.length === 0 ? (
          <p className="py-3 text-sm text-fg-faint">{s.nobody}</p>
        ) : (
          <ul className="divide-y divide-rule">
            {data.suspects.map((x) => {
              const label = x.email ?? x.ip ?? "?";
              return (
                <li key={(x.userId ?? x.email ?? x.ip) as string} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-fg">
                      {x.userId ? <AccountLink userId={x.userId} email={label} /> : label} <span className={cn("ml-1 font-medium", x.count >= 5 ? "text-bad" : "text-warn")}>{s.events(x.count)}</span>
                    </span>
                    <span className="block truncate text-meta text-fg-muted">
                      {Object.entries(x.types)
                        .map(([type, n]) => `${s.types[type as keyof typeof s.types] ?? type} ${n}x`)
                        .join(" · ")}{" "}
                      · {ago(x.lastAt)}
                    </span>
                  </span>
                  {x.userId && x.userId !== me?.id && (
                    <Button variant="outline" size="sm" className="text-bad" onClick={() => setDisabling({ userId: x.userId!, label })}>
                      {s.disable}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="section-title border-b border-rule pb-2">{s.errors}</h2>
        {data.errors.length === 0 ? (
          <p className="py-3 text-sm text-fg-faint">{s.noErrors}</p>
        ) : (
          <ul className="divide-y divide-rule">
            {data.errors.map((e) => (
              <li key={e.message} className="py-2.5">
                <button type="button" className="w-full text-left" onClick={() => setOpenError(openError === e.message ? null : e.message)} aria-expanded={openError === e.message}>
                  <span className="block truncate text-sm text-fg">{e.message}</span>
                  <span className="block text-meta text-fg-muted">
                    {s.times(e.count)} · {e.path} · {ago(e.lastAt)}
                  </span>
                </button>
                {openError === e.message && e.stack && <pre className="mt-2 overflow-x-auto rounded-md bg-tint/60 p-2 text-[0.6875rem] leading-relaxed text-fg-muted">{e.stack}</pre>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="section-title border-b border-rule pb-2">{s.recent}</h2>
        {data.events.length === 0 ? (
          <EmptyState title={s.quiet} description={s.quietText} />
        ) : (
          <ul className="divide-y divide-rule">
            {data.events.map((e) => (
              <li key={e.id} className={cn("flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2 text-[0.8125rem]", data.seenAt && e.at > data.seenAt && "font-medium")}>
                <span className="min-w-0">
                  <span className="text-fg">{s.types[e.type as keyof typeof s.types] ?? e.type}</span>
                  <span className="text-fg-muted">
                    {" · "}
                    {e.userId || e.email ? <AccountLink userId={e.userId} email={e.email ?? e.userId} /> : (e.ip ?? "?")}
                  </span>
                  <span className="block truncate text-meta text-fg-faint">
                    {e.path}
                    {e.detail ? ` · ${e.detail}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-meta text-fg-faint">{ago(e.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={pending !== null} onOpenChange={(o) => !o && !flip.isPending && setPending(null)}>
        <DialogContent>
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (pending) flip.mutate(pending, { onSettled: () => setPending(null) });
            }}
          >
            <DialogHeader>
              <DialogTitle>{pending ? (pending.on ? s.turnOnTitle(s.switchNames[pending.name]) : s.turnOffTitle(s.switchNames[pending.name])) : ""}</DialogTitle>
              <DialogDescription>{pending ? (pending.on ? s.turnOnText : s.turnOffText) : ""}</DialogDescription>
            </DialogHeader>
            {pending && !pending.on && (
              <>
                <Field label={s.publicMessage} htmlFor="switch-message" hint={s.publicMessageHint}>
                  <Input id="switch-message" value={publicMessage} onChange={(e) => setPublicMessage(e.target.value)} maxLength={300} placeholder={s.publicMessagePlaceholder} />
                </Field>
                <Field label={s.reasonLabel} htmlFor="switch-reason" hint={s.reasonHint}>
                  <Input id="switch-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                </Field>
              </>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setPending(null)} disabled={flip.isPending}>
                {s.cancel}
              </Button>
              <Button type="submit" variant={pending && !pending.on ? "destructive" : "default"} disabled={flip.isPending}>
                {pending?.on ? s.turnOn : s.turnOff}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={disabling !== null}
        onOpenChange={(o) => !o && setDisabling(null)}
        title={disabling ? s.disableTitle(disabling.label) : ""}
        description={s.disableText}
        confirmLabel={s.disable}
        destructive
        isLoading={disable.isPending}
        onConfirm={() => {
          if (disabling) disable.mutate(disabling.userId, { onSettled: () => setDisabling(null) });
        }}
      />
    </div>
  );
}
