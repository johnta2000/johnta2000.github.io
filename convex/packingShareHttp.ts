import { anyApi } from "convex/server";
import { httpAction } from "./_generated/server";

export const view = httpAction(async (ctx, request) => {
  const origin = request.headers.get("Origin");
  const headers = {
    "Access-Control-Allow-Origin": origin === "https://john-ta.com" ? origin : "https://www.john-ta.com",
    "Access-Control-Allow-Headers": "X-Packing-Token, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const token = request.headers.get("X-Packing-Token") || "";
  const respond = (status: number, data: unknown = null) => new Response(JSON.stringify(data), {
    status, headers: { ...headers, "Content-Type": "application/json" },
  });
  if (request.method === "POST") {
    if (origin && !["https://john-ta.com", "https://www.john-ta.com"].includes(origin)) return respond(403);
    if (!/^[a-f0-9]{64}$/.test(token)) return respond(404);
    if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return respond(400);
    if (Number(request.headers.get("Content-Length")) > 4096) return respond(413);
    const body = await request.text();
    if (body.length > 4096) return respond(413);
    try {
      const trip = await ctx.runMutation(anyApi.packing.editSharedTrip, { token, edit: JSON.parse(body) });
      if (!trip) return respond(404);
      return trip.error ? respond(trip.error) : respond(200, trip);
    } catch {
      return respond(400);
    }
  }
  const trip = await ctx.runQuery(anyApi.packing.sharedTrip, { token });
  return trip ? respond(200, trip) : respond(404);
});
