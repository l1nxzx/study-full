import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useScheduleIntegrationStatus, useSyncScheduleNow } from "@/hooks/useScheduleIntegration";
import { useT } from "@/i18n";
import { relativeSyncTime } from "@/lib/date";

export function ScheduleSyncStatus() {
  const t = useT();
  const ts = t.planner.syncStatus;
  const { data: status } = useScheduleIntegrationStatus();
  const syncMutation = useSyncScheduleNow();

  // A class's shared timetable: which class, when it was read, and a nudge to pick your groups.
  const cls = status?.classSource;
  if (cls) {
    const tt = t.account.classTimetable;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem]">
        <span className="text-fg-faint">
          {tt.scheduleFrom(cls.className)}
          {cls.syncedAt && ` · ${tt.synced(relativeSyncTime(cls.syncedAt))}`}
        </span>
        {cls.unanswered > 0 && (
          <Link to={`/my-classes/${cls.classId}?tab=timetable`} className="font-medium text-accent underline-offset-4 hover:underline">
            {tt.setupTitle}
          </Link>
        )}
      </div>
    );
  }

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
