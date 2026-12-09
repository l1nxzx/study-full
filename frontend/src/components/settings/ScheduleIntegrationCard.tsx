import { RefreshCw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import {
  useConnectSchedule,
  useDisconnectSchedule,
  useScheduleIntegrationStatus,
  useSetTimetableSource,
  useSyncScheduleNow,
} from "@/hooks/useScheduleIntegration";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/i18n";
import { relativeSyncTime } from "@/lib/date";
import { SettingsSection } from "./SettingsSection";

export function ScheduleIntegrationCard() {
  const { data: status, isLoading } = useScheduleIntegrationStatus();
  const connectMutation = useConnectSchedule();
  const syncMutation = useSyncScheduleNow();
  const disconnectMutation = useDisconnectSchedule();
  const sourceMutation = useSetTimetableSource();
  const t = useT().account.scheduleImport;

  const [icsUrl, setIcsUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleConnect(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await connectMutation.mutateAsync(icsUrl);
      setIcsUrl("");
    } catch (err) {
      setError(getErrorMessage(err, t.couldNotConnect));
    }
  }

  // In a class that shares a timetable: which one you see (your own link is kept either way).
  const tt = useT().account.classTimetable;
  const options = status?.classOptions ?? [];
  const sourceSelect = options.length > 0 && (
    <Field label={tt.sourceTitle} htmlFor="timetable-source" hint={tt.sourceHint} className="mb-6">
      <Select value={status?.classSource?.classId ?? "personal"} onValueChange={(v) => sourceMutation.mutate(v)} disabled={sourceMutation.isPending}>
        <SelectTrigger id="timetable-source" className="sm:w-72">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {tt.sourceClass(o.name)}
            </SelectItem>
          ))}
          <SelectItem value="personal">{tt.sourceOwn}</SelectItem>
        </SelectContent>
      </Select>
    </Field>
  );

  return (
    <SettingsSection
      title={t.title}
      description={t.description}
    >
      {sourceSelect}
      {isLoading ? null : status?.connected ? (
        <div className="space-y-4">
          <div className="text-sm">
            <p className="font-medium text-fg">
              {t.connected}{status.sourceHost && <span className="font-normal text-fg-muted">{t.connectedTo(status.sourceHost)}</span>}
            </p>
            <p className={status.lastSyncStatus === "error" ? "mt-0.5 text-[0.8125rem] text-warn" : "mt-0.5 text-[0.8125rem] text-fg-muted"}>
              {status.lastSyncStatus === "error"
                ? t.lastSyncFailed(status.lastSyncError ?? null)
                : status.lastSyncAt
                  ? t.lastSynced(relativeSyncTime(status.lastSyncAt))
                  : t.notSynced}
            </p>
          </div>

          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending}>
              <RefreshCw className={syncMutation.isPending ? "animate-spin" : undefined} /> {syncMutation.isPending ? t.syncing : t.syncNow}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-bad hover:bg-bad/10 hover:text-bad"
              onClick={() => disconnectMutation.mutate()}
              disabled={disconnectMutation.isPending}
            >
              {t.disconnect}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleConnect} className="space-y-4">
          <Field
            label={t.linkLabel}
            htmlFor="ics-url"
            hint={t.linkHint}
          >
            <Input
              id="ics-url"
              placeholder="https://yourschool.edupage.org/webcal?..."
              value={icsUrl}
              onChange={(e) => setIcsUrl(e.target.value)}
              required
            />
          </Field>
          <InlineError>{error}</InlineError>
          <Button type="submit" variant="outline" disabled={!icsUrl.trim() || connectMutation.isPending}>
            {connectMutation.isPending ? t.connecting : t.connect}
          </Button>
        </form>
      )}
    </SettingsSection>
  );
}
