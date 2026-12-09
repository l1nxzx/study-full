// Tells the app which country a visitor is in, so a first visit without an account can start in
// Slovak for Slovakia and English elsewhere (frontend/src/i18n/detect.ts). Netlify already knows
// the country from the request's IP address; nothing is sent to any other service and nothing is
// stored. Runs on Netlify's edge (Deno), outside the Vite build.

interface GeoContext {
  geo?: { country?: { code?: string } };
}

export default (_request: Request, context: GeoContext) =>
  new Response(JSON.stringify({ country: context.geo?.country?.code ?? null }), {
    headers: { "content-type": "application/json", "cache-control": "private, no-store" },
  });

export const config = { path: "/_geo" };
