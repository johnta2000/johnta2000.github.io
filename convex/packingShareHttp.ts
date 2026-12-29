import { anyApi } from "convex/server";
import { httpAction } from "./_generated/server";

export const view = httpAction(async (ctx, request) => {
  const origin = request.headers.get("Origin");
  const headers = {
    "Access-Control-Allow-Origin": origin === "https://john-ta.com" ? origin : "https://www.john-ta.com",
    "Access-Control-Allow-Headers": "X-Packing-Token",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const token = request.headers.get("X-Packing-Token") || "";
  const trip = await ctx.runQuery(anyApi.packing.sharedTrip, { token });
  return new Response(JSON.stringify(trip), {
    status: trip ? 200 : 404,
    headers: { ...headers, "Content-Type": "application/json" },
  });
});
