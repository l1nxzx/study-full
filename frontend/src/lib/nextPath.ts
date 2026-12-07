// Where to go after signing in or up: the ?next= path a page sent you with (e.g. a shared note),
// only if it is a path on this site; otherwise the dashboard.
export function nextPath(params: URLSearchParams): string {
  const next = params.get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

// Keeps ?next= on links between the sign-in and sign-up pages.
export function withNext(path: string, params: URLSearchParams): string {
  const next = params.get("next");
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}
