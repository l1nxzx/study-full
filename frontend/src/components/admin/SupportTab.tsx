import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { useState, type ReactNode } from "react";
import * as adminApi from "@/api/admin";
import { getErrorMessage } from "@/api/client";
import { AccountLink } from "@/components/admin/AccountView";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/useToast";
import { dateLocale, intlLocale, tr, useT } from "@/i18n";
import { cn } from "@/lib/utils";

// Requests from the support form (pages/SupportPage.tsx; backend services/support.service.ts).
// Answers are written by hand in your own mail: the reply link opens it addressed and titled.
// For a lost account, what the person said sits next to what Study recorded at sign-up, to compare
// by eye; the person is never told whether it fitted.

const ago = (iso: string | null | undefined) => (iso ? formatDistanceToNow(parseISO(iso), { addSuffix: true, locale: dateLocale() }) : "");
const when = (iso: string | null | undefined) => (iso ? format(parseISO(iso), tr().account.admin.whenPattern, { locale: dateLocale() }) : "");

const STATUS_STYLE: Record<adminApi.SupportStatus, string> = {
  new: "bg-accent/15 text-accent",
  answered: "bg-ok/15 text-ok",
  closed: "bg-tint text-fg-faint",
};

function StatusChip({ status }: { status: adminApi.SupportStatus }) {
  const s = useT().support;
  return <span className={cn("rounded-sm px-1.5 py-0.5 text-meta", STATUS_STYLE[status])}>{s.status[status]}</span>;
}

function Verdict({ verdict }: { verdict: adminApi.SupportVerdict }) {
  const s = useT().support;
  const style = verdict === "match" ? "text-ok" : verdict === "differs" ? "text-warn" : "text-fg-faint";
  return <span className={cn("text-meta", style)}>{s.verdict[verdict]}</span>;
}

function Compare({ label, claimed, recorded, verdict }: { label: string; claimed: ReactNode; recorded: ReactNode; verdict?: adminApi.SupportVerdict }) {
  return (
    <tr className="align-top">
      <th scope="row" className="py-2 pr-3 text-left font-normal text-fg-muted">
        {label}
      </th>
      <td className="py-2 pr-3 text-fg">{claimed}</td>
      <td className="py-2 text-fg">
        {recorded}
        {verdict && (
          <>
            {" "}
            <Verdict verdict={verdict} />
          </>
        )}
      </td>
    </tr>
  );
}

function RequestDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const s = useT().support;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const detail = useQuery({ queryKey: ["admin", "support", id], queryFn: () => adminApi.getSupport(id!), enabled: id !== null, staleTime: 0 });
  const [edited, setEdited] = useState<{ id: string; note: string } | null>(null);
  const d = detail.data;
  const note = edited && edited.id === id ? edited.note : (d?.note ?? "");
  const save = useMutation({
    mutationFn: (status: adminApi.SupportStatus) => adminApi.updateSupport(id!, { status, note }),
    onSuccess: (next) => {
      queryClient.setQueryData(["admin", "support", id], next);
      queryClient.invalidateQueries({ queryKey: ["admin", "support"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "alerts"] });
      setEdited(null);
      toast({ title: s.saved });
    },
  });
  const v = d?.verification ?? null;
  const monthName = (m: number) => new Date(2000, m - 1, 1).toLocaleDateString(intlLocale(), { month: "long" });

  return (
    <Dialog open={id !== null} onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{d ? `${d.reference} · ${s.categories[d.category]}` : s.tab}</DialogTitle>
          <DialogDescription>{d ? s.sentAt(when(d.createdAt)) : ""}</DialogDescription>
        </DialogHeader>
        {!d ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusChip status={d.status} />
              <span className="text-meta text-fg-faint">{d.signedIn ? s.signedInYes : s.signedInNo}</span>
              <span className="text-meta text-fg-faint">
                {s.language}: {s.languages[d.language]}
              </span>
            </div>
            <p className="whitespace-pre-wrap break-words leading-relaxed text-fg">{d.message}</p>
            <div className="space-y-1">
              <p className="text-fg-muted">
                {s.replyTo}:{" "}
                <a href={`mailto:${d.replyEmail}?subject=${encodeURIComponent(`Study support ${d.reference}`)}`} className="text-accent underline-offset-4 hover:underline">
                  {d.replyEmail}
                </a>
              </p>
              <p className="text-fg-muted">
                {d.accountId ? <AccountLink userId={d.accountId} email={s.openAccount} className="text-accent" /> : <span className="text-fg-faint">{s.noAccount}</span>}
              </p>
            </div>
            {d.recovery && v && (
              <section>
                <h3 className="section-title border-b border-rule pb-2">{s.verifyTitle}</h3>
                <p className="mt-2 text-meta text-fg-faint">{s.verifyHint}</p>
                <p className={cn("mt-1 text-meta", d.replyEmail === d.recovery.accountEmail ? "text-ok" : "text-warn")}>{d.replyEmail === d.recovery.accountEmail ? s.sameAsAccount : s.differentAccount}</p>
                <table className="mt-2 w-full text-[0.8125rem]">
                  <thead>
                    <tr className="text-left text-meta text-fg-faint">
                      <th />
                      <th className="pb-1 pr-3 font-normal">{s.row.claimed}</th>
                      <th className="pb-1 font-normal">{s.row.recorded}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    <Compare label={s.fields.email} claimed={d.recovery.accountEmail} recorded={v.accountFound ? d.recovery.accountEmail : s.noAccount} />
                    <Compare label={s.fields.device} claimed={v.claimed.device} recorded={v.signedUpFrom?.device ?? <Verdict verdict="unknown" />} />
                    <Compare label={s.fields.country} claimed={v.claimed.countryName} recorded={v.signedUpFrom?.countryName ?? <Verdict verdict="unknown" />} verdict={v.country === "unknown" ? undefined : v.country} />
                    <Compare
                      label={s.fields.when}
                      claimed={`${monthName(v.claimed.month)} ${v.claimed.year}`}
                      recorded={v.signedUpAt ? when(v.signedUpAt) : <Verdict verdict="unknown" />}
                      verdict={v.monthAndYear === "unknown" ? undefined : v.monthAndYear}
                    />
                    <Compare label={s.fields.timeZone} claimed="" recorded={v.signedUpFrom?.timeZone ?? <Verdict verdict="unknown" />} />
                    <Compare label={s.fields.address} claimed="" recorded={v.signedUpFrom?.ip ?? <Verdict verdict="unknown" />} />
                  </tbody>
                </table>
              </section>
            )}
            <Field label={s.noteLabel} htmlFor="support-note" hint={s.noteHint}>
              <Textarea id="support-note" rows={3} maxLength={2000} value={note} onChange={(e) => id && setEdited({ id, note: e.target.value })} />
            </Field>
            <InlineError>{save.isError ? getErrorMessage(save.error) : null}</InlineError>
            <div className="flex flex-wrap justify-end gap-2">
              {d.status === "new" && (
                <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate("answered")}>
                  {s.markAnswered}
                </Button>
              )}
              {d.status !== "closed" ? (
                <Button disabled={save.isPending} onClick={() => save.mutate("closed")}>
                  {s.close}
                </Button>
              ) : (
                <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate("new")}>
                  {s.reopen}
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function SupportTab() {
  const s = useT().support;
  const a = useT().account.admin;
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["admin", "support"], queryFn: adminApi.listSupport, staleTime: 0 });
  const rows = (list.data?.requests ?? []).filter((r) => filter === "all" || r.status !== "closed");

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label={s.tab} value={filter} onChange={setFilter} options={[{ value: "open", label: s.filters.open }, { value: "all", label: s.filters.all }]} size="sm" />
        {list.data && list.data.open > 0 && <span className="text-meta text-fg-faint">{s.openCount(list.data.open)}</span>}
      </div>
      <InlineError>{list.isError ? a.couldNotLoad : null}</InlineError>
      {list.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState title={s.adminEmpty} description={s.adminEmptyHint} />
      ) : (
        <ul className="divide-y divide-rule border-y border-rule">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpenId(r.id)} className="flex w-full items-start gap-3 py-3 text-left hover:bg-tint/50">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-mono text-[0.8125rem] text-fg">{r.reference}</span>
                    <StatusChip status={r.status} />
                    <span className="text-meta text-fg-faint">{s.categories[r.category]}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[0.8125rem] text-fg-muted">{r.message}</span>
                  <span className="block truncate text-meta text-fg-faint">{r.replyEmail}</span>
                </span>
                <span className="shrink-0 text-meta text-fg-faint">{ago(r.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <RequestDialog id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
