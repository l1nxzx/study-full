import { useQuery } from "@tanstack/react-query";
import * as adminApi from "@/api/admin";
import { useAuth } from "@/hooks/useAuth";

/** For the superadmin: new security events and server errors since they last opened Security (checked every minute). */
export function useAdminAlerts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin", "alerts"],
    queryFn: adminApi.getAlerts,
    enabled: user?.role === "superadmin",
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}
