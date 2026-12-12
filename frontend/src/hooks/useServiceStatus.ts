import { useQuery } from "@tanstack/react-query";
import { getServiceStatus } from "@/api/status";

/** Read every minute (and on focus): a switch turned off shows up quickly. */
export function useServiceStatus() {
  return useQuery({ queryKey: ["serviceStatus"], queryFn: getServiceStatus, staleTime: 30_000, refetchInterval: 60_000, retry: false });
}
