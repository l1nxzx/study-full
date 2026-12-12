import { Info } from "lucide-react";
import { useServiceStatus } from "@/hooks/useServiceStatus";
import { useT } from "@/i18n";
import type { ServiceName } from "@/api/status";

// For everyone, on every page (and the sign-in pages): what the superadmin turned off for now, with
// their message, and their announcement. So nobody wonders why something stopped working.
export function ServiceStatusBanner({ only }: { only?: ServiceName[] }) {
  const t = useT().shell.serviceStatus;
  const { data } = useServiceStatus();
  if (!data) return null;
  const off = only ? data.off.filter((o) => only.includes(o.name)) : data.off;
  const announcement = only ? null : data.announcement;
  if (off.length === 0 && !announcement) return null;
  return (
    <div className="space-y-1 border-b border-warn/30 bg-warn/[0.08] px-5 py-2 text-[0.8125rem] sm:px-8 lg:px-12" role="status">
      {announcement && (
        <p className="flex items-start gap-2 text-fg">
          <Info className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          <span>{announcement.message}</span>
        </p>
      )}
      {off.map((o) => (
        <p key={o.name} className="flex items-start gap-2 text-fg">
          <Info className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          <span>
            {t.paused(t.names[o.name])}
            {o.message && <span className="text-fg-muted"> {o.message}</span>}
          </span>
        </p>
      ))}
    </div>
  );
}
