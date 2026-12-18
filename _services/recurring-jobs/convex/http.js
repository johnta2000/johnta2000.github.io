import { httpRouter, httpActionGeneric as httpAction, makeFunctionReference } from "convex/server";

const http = httpRouter();
http.route({ path: "/inventory", method: "POST", handler: httpAction(async (ctx, req) => {
  const secret = process.env.JOBS_SYNC_KEY;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret) {
    return new Response(null, { status: 403 });
  }
  const input = await req.text();
  if (input.length > 500000) return new Response(null, { status: 413 });
  const { jobs, checkedAt, usage } = JSON.parse(input);
  if (!Number.isSafeInteger(checkedAt) || checkedAt > Date.now() + 60000 || !Array.isArray(jobs)) {
    return new Response(null, { status: 400 });
  }
  await ctx.runMutation(makeFunctionReference("jobs:replace"), usage === undefined ? { jobs, checkedAt } : { jobs, checkedAt, usage });
  return new Response(null, { status: 204 });
}) });

http.route({ path: "/dining-report", method: "POST", handler: httpAction(async (ctx, req) => {
  const secret = process.env.JOBS_SYNC_KEY;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret) return new Response(null, { status: 403 });
  const body = await req.text();
  if (body.length > 16000) return new Response(null, { status: 413 });
  let report;
  try { report = JSON.parse(body); } catch { return new Response(null, { status: 400 }); }
  await ctx.runMutation(makeFunctionReference("dining:record"), report);
  return new Response(null, { status: 204 });
}) });

http.route({ path: "/dining-schedules", method: "POST", handler: httpAction(async (ctx, req) => {
  const secret = process.env.JOBS_SYNC_KEY;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret) return new Response(null, { status: 403 });
  const settings = await ctx.runQuery(makeFunctionReference("dining:scheduleSettings"), {});
  return Response.json(settings, { headers: { "Cache-Control": "no-store" } });
}) });
http.route({path:"/job-changes",method:"POST",handler:httpAction(async(ctx,req)=>{
  const secret=process.env.JOBS_SYNC_KEY;
  if (!secret || req.headers.get("authorization")!=="Bearer "+secret) return new Response(null,{status:403});
  return Response.json(await ctx.runQuery(makeFunctionReference("jobs:pending"),{}),{headers:{"Cache-Control":"no-store"}});
})});
export default http;
