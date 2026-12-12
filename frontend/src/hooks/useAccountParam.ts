import { useSearchParams } from "react-router-dom";

// The admin panel's account view lives in the address (?account=<id>), so Back returns to the list.
export function useAccountParam() {
  const [params, setParams] = useSearchParams();
  const id = params.get("account");
  const open = (userId: string) => {
    const next = new URLSearchParams(params);
    next.set("account", userId);
    setParams(next);
  };
  const close = () => {
    const next = new URLSearchParams(params);
    next.delete("account");
    setParams(next, { replace: true });
  };
  return { id, open, close };
}
