import { endpoint as apartmentShare } from "./apartmentShareHttp";
import { view as sharedPacking } from "./packingShareHttp";
import { videoFile } from "./videoDownloads";
import { endpoint as contactShare } from "./contactShareHttp";
import { pdf as bankPdf, preflight as bankPreflight } from './bankArchiveHttp';
import { file as pdpApprovalFile, preflight as pdpApprovalPreflight } from './pdpApprovalFileHttp';
import { receipt as costcoReceipt, preflight as costcoPreflight } from './costcoHttp';
import { receipt as burgeryReceipt, preflight as burgeryPreflight } from "./burgeryHttp";
import { pdf as statementPdf, preflight as statementPreflight } from './statementHttp';
import { attachment as rentAttachment, preflight as rentPreflight } from "./rentFileHttp";
import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  encryptWhoopToken,
  exchangeAuthorizationCode,
  whoopConfig,
} from "./whoopLib";

import { attachment, preflight } from "./paymentQuestionHttp";

import { attachment as paymentAttachment, preflight as paymentPreflight } from "./paymentFileHttp";

import { view as sharedQuestionView, screenshot as sharedQuestionScreenshot, preflight as sharedQuestionPreflight } from "./paymentQuestionShareHttp";

const http = httpRouter();
for (const method of ["GET", "POST", "OPTIONS"] as const) http.route({ path: "/packing-share", method, handler: sharedPacking });
for (const method of ["GET", "OPTIONS"] as const) http.route({ path: "/video-file", method, handler: videoFile });
for (const method of ["POST", "OPTIONS"] as const) http.route({path: "/contact-share", method, handler: contactShare});
http.route({path:'/bank-archive-pdf',method:'GET',handler:bankPdf});
http.route({path:'/bank-archive-pdf',method:'OPTIONS',handler:bankPreflight});
for (const method of ["GET", "POST", "OPTIONS"] as const) http.route({path: "/apartment-share", method, handler: apartmentShare});
http.route({ path: "/payment-question-share", method: "GET", handler: sharedQuestionView });
http.route({ path: "/payment-question-share", method: "OPTIONS", handler: sharedQuestionPreflight });
http.route({ path: "/payment-question-share-file", method: "GET", handler: sharedQuestionScreenshot });
http.route({ path: "/payment-question-share-file", method: "OPTIONS", handler: sharedQuestionPreflight });
http.route({ path: "/costco-receipt", method: "GET", handler: costcoReceipt });
http.route({ path: "/costco-receipt", method: "POST", handler: costcoReceipt });
http.route({ path: "/costco-receipt", method: "OPTIONS", handler: costcoPreflight });
http.route({ path: "/burgery-receipt", method: "OPTIONS", handler: burgeryPreflight });
http.route({ path: "/burgery-receipt", method: "GET", handler: burgeryReceipt });
http.route({ path: "/burgery-receipt", method: "POST", handler: burgeryReceipt });
http.route({path:'/statement-pdf',method:'GET',handler:statementPdf});
http.route({path:'/statement-pdf',method:'OPTIONS',handler:statementPreflight});
http.route({ path: "/payment-file", method: "OPTIONS", handler: paymentPreflight });
http.route({ path: "/payment-file", method: "GET", handler: paymentAttachment });
http.route({ path: "/payment-file", method: "POST", handler: paymentAttachment });
http.route({ path: "/payment-question-file", method: "OPTIONS", handler: preflight });
http.route({ path: "/payment-question-file", method: "GET", handler: attachment });
http.route({ path: "/payment-question-file", method: "POST", handler: attachment });

http.route({
  path: "/whoop/callback",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const requestUrl = new URL(request.url);
    const code = requestUrl.searchParams.get("code");
    const state = requestUrl.searchParams.get("state");
    const oauthError = requestUrl.searchParams.get("error");
    const appUrl = safeAppUrl();

    if (oauthError) return redirect(appUrl, "error", oauthError);
    if (!code || !state) return redirect(appUrl, "error", "missing_response");

    const pending = await ctx.runMutation(internal.whoopData.consumeOAuthState, {
      state,
    });
    if (!pending) return redirect(appUrl, "error", "invalid_state");

    try {
      const tokens = await exchangeAuthorizationCode(code);
      if (!tokens.refresh_token) {
        throw new Error("WHOOP did not return an offline refresh token.");
      }
      await ctx.runMutation(internal.whoopData.saveConnection, {
        clerkSubject: pending.clerkSubject,
        accessTokenEncrypted: await encryptWhoopToken(tokens.access_token),
        refreshTokenEncrypted: await encryptWhoopToken(tokens.refresh_token),
        expiresAt: Date.now() + tokens.expires_in * 1000,
        scope: tokens.scope || "offline read:sleep",
        tokenType: tokens.token_type || "bearer",
      });
      return redirect(appUrl, "connected");
    } catch (error) {
      console.error("WHOOP OAuth callback failed", error);
      return redirect(appUrl, "error", "token_exchange");
    }
  }),
});

function safeAppUrl() {
  try {
    return new URL(whoopConfig().appUrl);
  } catch {
    return new URL("https://www.john-ta.com/tools/sleep/");
  }
}

function redirect(appUrl: URL, status: string, reason?: string) {
  const destination = new URL(appUrl);
  destination.searchParams.set("whoop", status);
  if (reason) destination.searchParams.set("reason", reason);
  return new Response(null, {
    status: 302,
    headers: { Location: destination.toString(), "Cache-Control": "no-store" },
  });
}

http.route({ path: "/rent-file", method: "GET", handler: rentAttachment });
http.route({ path: "/rent-file", method: "POST", handler: rentAttachment });
http.route({ path: "/rent-file", method: "OPTIONS", handler: rentPreflight });
http.route({path:'/pdp-approval-file',method:'GET',handler:pdpApprovalFile});
http.route({path:'/pdp-approval-file',method:'OPTIONS',handler:pdpApprovalPreflight});
export default http;
