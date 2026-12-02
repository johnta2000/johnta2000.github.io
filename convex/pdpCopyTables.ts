import { defineTable } from 'convex/server';
import { v } from 'convex/values';

export const device = v.union(v.literal('desktop'), v.literal('mobile'));
export const scheduledReference = v.object({fileKey:v.string(),effectiveAt:v.number()});
export const campaignTerm=v.object({campaignId:v.string(),version:v.number(),publishedAt:v.number(),
  expiresAt:v.union(v.number(),v.null()),sourceUrl:v.string(),bullets:v.array(v.string())});
export const observation = v.object({
  recordKey: v.string(), device, version: v.number(), liveUrl: v.string(), checkedAt: v.number(),
  outcome: v.union(v.object({bullets:v.array(v.string()),aprSummary:v.optional(v.union(v.literal('numeric'),
    v.literal('no-numeric'),v.literal('unknown')))}), v.object({error:v.union(
    v.literal('unsupported'), v.literal('unavailable'), v.literal('not-found'), v.literal('redirect'),
    v.literal('section'), v.literal('unstable'))})),
});
export const pdpCopyTables = {
  pdpCopyProposals:defineTable({recordKey:v.string(),device,fileKey:v.string(),requestId:v.string(),recordName:v.string(),
    liveUrl:v.string(),bullets:v.array(v.string()),createdAt:v.number(),createdBy:v.string()})
    .index('by_request',['requestId']).index('by_source',['recordKey','device','fileKey','createdAt']),
  pdpCopyCampaigns:defineTable({recordKey:v.string(),productId:v.string(),programProductId:v.string(),
    recordName:v.string(),liveUrl:v.string(),terms:v.array(campaignTerm),syncedAt:v.number()}).index('by_record',['recordKey','syncedAt']),
  pdpCopyBaselines: defineTable({
    recordKey:v.string(), device, fileKey:v.string(), page:v.number(), sha256:v.string(),
    bullets:v.array(v.string()), revision:v.number(), reviewedAt:v.number(), reviewedBy:v.string(),
  }).index('by_source',['recordKey','device','fileKey','page','revision']),
  pdpCopyTargets: defineTable({recordKey:v.string(),device,fileKey:v.string(),scheduled:v.optional(scheduledReference)})
    .index('by_target',['recordKey','device']),
  pdpCopyObservations: defineTable({...observation.fields,run:v.string()})
    .index('by_target_time',['recordKey','device','checkedAt']).index('by_run_target',['run','recordKey','device']),
};
