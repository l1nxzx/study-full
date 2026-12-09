import { Button } from "@/components/ui/button";
import { useScheduleIntegrationStatus, useSyncScheduleNow } from "@/hooks/useScheduleIntegration";
import { useT } from "@/i18n";
import { relativeSyncTime } from "@/lib/date";

export function ScheduleSyncStatus() {
  const t = useT();
  const ts = t.planner.syncStatus;
  const { data: status } = useScheduleIntegrationStatus();
  const syncMutation = useSyncScheduleNow();

  if (!status?.connected) return null;

  if (status.lastSyncStatus === "error") {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem]">
        <span className="text-warn">{ts.failed}</span>
        <Button size="sm" variant="link" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending}>
          {syncMutation.isPending ? ts.retrying : t.common.retry}
        </Button>
      </div>
    );
  }

  return (
    <p className="text-[0.8125rem] text-fg-faint">
      {status.lastSyncAt ? ts.synced(relativeSyncTime(status.lastSyncAt)) : ts.connected}
    </p>
  );
}
