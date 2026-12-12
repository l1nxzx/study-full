import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { EdupageLinkGuide } from "@/components/shared/EdupageLinkGuide";
import { TimetableConnectForm } from "@/components/timetable/TimetableConnectForm";
import { Button } from "@/components/ui/button";
import {
  useDisconnectSchedule,
  useScheduleIntegrationStatus,
  useMinutesUntilRead,
  useSyncScheduleNow,
} from "@/hooks/useScheduleIntegration";
import { getErrorMessage } from "@/api/client";
import { InlineError } from "@/components/shared/EmptyState";
import { useT } from "@/i18n";
import { relativeSyncTime } from "@/lib/date";
import { SettingsSection } from "./SettingsSection";

export function ScheduleIntegrationCard() {
  const { data: status, isLoading } = useScheduleIntegrationStatus();
  const syncMutation = useSyncScheduleNow();
  const disconnectMutation = useDisconnectSchedule();
  const t = useT().account.scheduleImport;
  // Reading it by hand works once per 10 minutes (the server refuses sooner).
  const wait = useMinutesUntilRead();
  const [showGuide, setShowGuide] = useState(false);

  return (
    <SettingsSection
      wide={showGuide}
      title={t.title}
      description={t.description}
    >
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

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending || wait > 0} title={wait > 0 ? t.onceIn10 : undefined}>
              <RefreshCw className={syncMutation.isPending ? "animate-spin" : undefined} /> {syncMutation.isPending ? t.syncing : wait > 0 ? t.availableIn(wait) : t.syncNow}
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
          {syncMutation.isError && wait === 0 && <InlineError>{getErrorMessage(syncMutation.error, t.syncFailed)}</InlineError>}
          {wait > 0 && <p className="text-[0.8125rem] text-fg-faint">{t.onceIn10}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <TimetableConnectForm onConnected={() => undefined} />
          <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setShowGuide((v) => !v)} aria-expanded={showGuide}>
            {showGuide ? t.hideGuide : t.howToGet}
          </Button>
          {/* Where EduPage gives the link (not in its app), step by step. */}
          {showGuide && (
            <div className="rounded-md border border-rule p-4">
              <EdupageLinkGuide />
            </div>
          )}
        </div>
      )}
    </SettingsSection>
  );
}
