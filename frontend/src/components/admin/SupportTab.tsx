import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { useState, type ReactNode } from "react";
import * as adminApi from "@/api/admin";
import { getErrorMessage } from "@/api/client";
import { AccountLink } from "@/components/admin/AccountView";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState, InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/useToast";
import { dateLocale, intlLocale, tr, useT } from "@/i18n";
import { cn } from "@/lib/utils";

// Requests from the support form (pages/SupportPage.tsx; backend services/support.service.ts).
// Answers are written by hand in your own mail: the reply link opens it addressed and titled.
// A request is compared with the account's sign-up record (address, country, device, time zone),
// and for someone who lost access a password reset link can be made and emailed: they choose their
// own password. The person is never told whether anything fitted.

const ago = (iso: string | null | undefined) => (iso ? formatDistanceToNow(parseISO(iso), { addSuffix: true, locale: dateLocale() }) : "");
const when = (iso: string | null | undefined) => (iso ? format(parseISO(iso), tr().account.admin.whenPattern, { locale: dateLocale() }) : "");

const STATUS_STYLE: Record<adminApi.SupportStatus, string> = {
  new: "bg-accent/15 text-accent",
  answered: "bg-ok/15 text-ok",
  closed: "bg-tint text-fg-faint",
};

const CATEGORY_STYLE: Record<adminApi.SupportRow["category"], string> = {
  recovery: "bg-warn/15 text-warn",
  login: "bg-accent/15 text-accent",
  bug: "bg-bad/15 text-bad",
  other: "bg-tint text-fg-muted",
};

function StatusChip({ status }: { status: adminApi.SupportStatus }) {
  const s = useT().support;
  return <span className={cn("rounded-sm px-1.5 py-0.5 text-meta", STATUS_STYLE[status])}>{s.status[status]}</span>;
}

function CategoryChip({ category }: { category: adminApi.SupportRow["category"] }) {
  const s = useT().support;
  return <span className={cn("rounded-sm px-1.5 py-0.5 text-meta font-medium", CATEGORY_STYLE[category])}>{s.adminCategories[category]}</span>;
}

function Verdict({ verdict }: { verdict: adminApi.SupportVerdict }) {
  const s = useT().support;
  const style = verdict === "match" || verdict === "seen" ? "text-ok" : verdict === "differs" ? "text-warn" : "text-fg-faint";
  return <span className={cn("text-meta", style)}>{s.verdict[verdict]}</span>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="section-title border-b border-rule pb-2">{title}</h3>
      {children}
    </section>
  );
}

interface CompareRow {
  label: string;
  /** null: not recorded; undefined: only the verdict is shown. */
  value?: ReactNode;
  verdict?: adminApi.SupportVerdict;
}

/** One thing (the device, the country...) as it was said, recorded at sign-up and sent now. */
function CompareBlock({ title, rows }: { title: string; rows: CompareRow[] }) {
  const s = useT().support;
  return (
    <div>
      <p className="text-[0.8125rem] font-medium text-fg">{title}</p>
      <dl className="mt-1 space-y-0.5 text-[0.8125rem]">
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[6.5rem_1fr] gap-x-3">
            <dt className="text-fg-faint">{r.label}</dt>
            <dd className="min-w-0 break-words text-fg">
              {r.value === undefined ? null : r.value || <span className="text-fg-faint">{s.notRecorded}</span>}
              {r.verdict && (
                <>
                  {" "}
                  <Verdict verdict={r.verdict} />
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ResetLinkDialog({ link, email, onClose }: { link: { url: string; expiresAt: string } | null; email: string; onClose: () => void }) {
  const s = useT().support;
  const { toast } = useToast();
  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      toast({ title: s.copied });
    } catch {
      // The field is selected on focus, so it can still be copied by hand.
    }
  }
  return (
    <Dialog open={link !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{s.resetLinkTitle}</DialogTitle>
          <DialogDescription>{s.resetLinkBody(email)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input readOnly value={link?.url ?? ""} onFocus={(e) => e.currentTarget.select()} aria-label={s.resetLinkTitle} className="font-mono text-xs" />
          <p className="text-meta text-fg-faint">{s.resetLinkRules}</p>
          <div className="flex justify-end">
            <Button onClick={() => void copy()}>{s.copy}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RequestDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const s = useT().support;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const detail = useQuery({ queryKey: ["admin", "support", id], queryFn: () => adminApi.getSupport(id!), enabled: id !== null, staleTime: 0 });
  const [edited, setEdited] = useState<{ id: string; note: string } | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const d = detail.data;
  const note = edited && edited.id === id ? edited.note : (d?.note ?? "");
  const save = useMutation({
    mutationFn: (status: adminApi.SupportStatus) => adminApi.updateSupport(id!, { status, note }),
    onSuccess: (next) => {
      queryClient.setQueryData(["admin", "support", id], next);
      queryClient.invalidateQueries({ queryKey: ["admin", "support"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "alerts"] });
      setEdited(null);
      setConfirmClose(false);
      toast({ title: s.saved });
    },
  });
  const makeLink = useMutation({ mutationFn: () => adminApi.createResetLink(d!.account!.id), onSuccess: setLink });
  const monthName = (m: number) => new Date(2000, m - 1, 1).toLocaleDateString(intlLocale(), { month: "long" });
  const c = d?.checks ?? null;
  const said = d?.claimed ?? null;

  return (
    <Dialog open={id !== null} onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {d ? (
              <>
                <CategoryChip category={d.category} />
                <span className="font-mono text-base">{d.reference}</span>
              </>
            ) : (
              s.tab
            )}
          </DialogTitle>
          <DialogDescription>{d ? `${s.sentAt(when(d.createdAt))} · ${d.signedIn ? s.signedInYes : s.signedInNo}` : ""}</DialogDescription>
        </DialogHeader>
        {!d ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-7 text-sm">
            <Section title={s.sections.request}>
              <p className="whitespace-pre-wrap break-words leading-relaxed text-fg">{d.message}</p>
              <div className="space-y-1 text-[0.8125rem]">
                <p className="text-fg-muted">
                  {s.replyTo}:{" "}
                  <a href={`mailto:${d.replyEmail}?subject=${encodeURIComponent(`Study support ${d.reference}`)}`} className="text-accent underline-offset-4 hover:underline">
                    {d.replyEmail}
                  </a>
                  {d.account && (
                    <>
                      {" "}
                      <span className={cn("text-meta", d.replyEmail === d.account.email ? "text-ok" : "text-warn")}>{d.replyEmail === d.account.email ? s.replyMatches : s.replyDiffers}</span>
                    </>
                  )}
                </p>
                <p className="text-fg-muted">
                  {s.language}: {s.languages[d.language]}
                </p>
              </div>
            </Section>

            <Section title={s.sections.account}>
              {d.account ? (
                <div className="space-y-3">
                  <p className="text-fg">
                    <AccountLink userId={d.account.id} email={d.account.email} className="text-accent" />
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" disabled={makeLink.isPending} onClick={() => makeLink.mutate()}>
                      {makeLink.isPending ? s.resetLinkCreating : s.resetLink}
                    </Button>
                  </div>
                  <InlineError>{makeLink.isError ? getErrorMessage(makeLink.error, s.resetLinkFailed) : null}</InlineError>
                </div>
              ) : (
                <p className="text-fg-faint">{s.noAccount}</p>
              )}
            </Section>

            <Section title={s.sections.check}>
              {d.account && <p className="text-meta text-fg-faint">{s.checkIntro}</p>}
              <div className="space-y-4">
                <CompareBlock
                  title={s.fields.device}
                  rows={[
                    ...(said ? [{ label: s.columns.claimed, value: said.device }] : []),
                    ...(d.account ? [{ label: s.columns.signup, value: d.atSignup?.device }] : []),
                    { label: s.columns.sent, value: d.sentFrom.device, verdict: c?.browser },
                    ...(c ? [{ label: s.deviceId, verdict: c.device }] : []),
                  ]}
                />
                <CompareBlock
                  title={s.fields.country}
                  rows={[
                    ...(said ? [{ label: s.columns.claimed, value: said.countryName, verdict: said.countryCheck }] : []),
                    ...(d.account ? [{ label: s.columns.signup, value: d.atSignup?.countryName }] : []),
                    { label: s.columns.sent, value: d.sentFrom.countryName, verdict: c?.country },
                  ]}
                />
                <CompareBlock
                  title={s.fields.address}
                  rows={[...(d.account ? [{ label: s.columns.signup, value: d.atSignup?.ip }] : []), { label: s.columns.sent, value: d.sentFrom.ip, verdict: c?.ip }]}
                />
                <CompareBlock
                  title={s.fields.timeZone}
                  rows={[...(d.account ? [{ label: s.columns.signup, value: d.atSignup?.timeZone }] : []), { label: s.columns.sent, value: d.sentFrom.timeZone, verdict: c?.timeZone }]}
                />
                {said && (
                  <CompareBlock
                    title={s.fields.when}
                    rows={[
                      { label: s.columns.claimed, value: `${monthName(said.month)} ${said.year}`, verdict: said.monthAndYear },
                      { label: s.columns.signup, value: d.account?.signedUpAt ? when(d.account.signedUpAt) : null },
                    ]}
                  />
                )}
              </div>
            </Section>

            <Section title={s.sections.ticket}>
              <Field label={s.statusLabel} hint={s.statusHint}>
                <Segmented
                  label={s.statusLabel}
                  value={d.status}
                  onChange={(v) => (v === "closed" ? setConfirmClose(true) : v !== d.status && save.mutate(v))}
                  options={[
                    { value: "new", label: s.status.new },
                    { value: "answered", label: s.status.answered },
                    { value: "closed", label: s.status.closed },
                  ]}
                />
              </Field>
              <Field label={s.noteLabel} htmlFor="support-note" hint={s.noteHint}>
                <Textarea id="support-note" rows={3} maxLength={2000} value={note} onChange={(e) => id && setEdited({ id, note: e.target.value })} />
              </Field>
              <InlineError>{save.isError ? getErrorMessage(save.error) : null}</InlineError>
              <div className="flex justify-end">
                <Button variant="outline" size="sm" disabled={save.isPending || note === (d.note ?? "")} onClick={() => save.mutate(d.status)}>
                  {s.saveNote}
                </Button>
              </div>
            </Section>
          </div>
        )}
        <ConfirmDialog
          open={confirmClose}
          onOpenChange={setConfirmClose}
          title={s.closeTicketTitle}
          description={s.closeTicketBody}
          confirmLabel={s.closeTicketConfirm}
          destructive={false}
          isLoading={save.isPending}
          onConfirm={() => save.mutate("closed")}
        />
        <ResetLinkDialog link={link} email={d?.account?.email ?? ""} onClose={() => setLink(null)} />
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
                    <CategoryChip category={r.category} />
                    <StatusChip status={r.status} />
                    <span className="font-mono text-meta text-fg-faint">{r.reference}</span>
                  </span>
                  <span className="mt-1 block truncate text-[0.8125rem] text-fg-muted">{r.message}</span>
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
