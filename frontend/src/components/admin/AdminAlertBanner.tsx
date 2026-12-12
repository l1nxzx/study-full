import { ShieldAlert } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAdminAlerts } from "@/hooks/useAdminAlerts";
import { useT } from "@/i18n";

// For the superadmin, on every page: new security alerts or server errors, with a way to them.
export function AdminAlertBanner() {
  const s = useT().account.security;
  const { data } = useAdminAlerts();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  if (!data || data.events + data.errors === 0) return null;
  if (pathname === "/admin" && params.get("tab") === "security") return null;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-bad/30 bg-bad/[0.08] px-5 py-2 text-[0.8125rem] sm:px-8 lg:px-12" role="status">
      <span className="flex min-w-0 items-center gap-2 text-fg">
        <ShieldAlert className="size-4 shrink-0 text-bad" aria-hidden />
        <span className="truncate">{s.banner(data.events, data.errors)}</span>
      </span>
      <Link to="/admin?tab=security" className="shrink-0 font-medium text-accent hover:underline">
        {s.open}
      </Link>
    </div>
  );
}
