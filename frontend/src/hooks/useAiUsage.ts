import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { getAiUsage } from "@/api/ai";
import { AI_USED_EVENT } from "@/api/client";

// The account's AI allowance, read again after every AI request (api/client.ts announces them).
export function useAiUsage(enabled = true) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ["ai-usage"] });
    window.addEventListener(AI_USED_EVENT, refresh);
    return () => window.removeEventListener(AI_USED_EVENT, refresh);
  }, [queryClient]);
  return useQuery({ queryKey: ["ai-usage"], queryFn: getAiUsage, enabled, staleTime: 60_000 });
}
