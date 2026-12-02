import { standupRevenueTables } from "./standupRevenueTables";
import { rentDraftTables } from './rentDraftTables';
import { bankArchiveTables } from './bankArchiveTables';
import { pdpApprovalTables } from './pdpApprovalTables';
import { pdpCopyTables } from './pdpCopyTables';
import {andrewTables} from "./andrewTables";
import { costcoTables } from './costcoTables';
import { nextcardLaunchTables } from "./nextcardLaunchTables";
import { rallyCollectionTables } from './rallyCollectionTables';
import { burgeryTables } from "./burgeryTables";
import { packingTables } from "./packingTables";
import { monthlyJournalTables } from "./monthlyJournalTables";
import { statementTables } from './statementTables';
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { cardPaymentTables } from "./cardPaymentTables";

import { paymentQuestionTables } from "./paymentQuestionTables";

import { rentRecordTables } from "./rentRecordTables";
import { rentTables } from "./rentTables";

import { sleepTables } from "./sleepTables";

export default defineSchema({
  worcesterPickLists: defineTable({
    picks: v.string(), base: v.number(), extra: v.boolean(),
  }).index("by_selection", ["picks", "base", "extra"]),
  worcesterFamilyLists: defineTable({
    picks: v.string(), base: v.number(), extra: v.boolean(), request: v.string(), version: v.number(),
  }).index("by_request", ["request"]),
  worcesterFamilyEdits: defineTable({
    list: v.id("worcesterFamilyLists"), request: v.string(),
  }).index("by_list_request", ["list", "request"]),
  ...standupRevenueTables,
  ...bankArchiveTables,
  apartmentShareGuides: defineTable({keyHash: v.string(), version: v.string(), storageId: v.id("_storage"), createdAt: v.number()}).index("by_key_version", ["keyHash", "version"]),
  apartmentShareLinks: defineTable({ tokenHash: v.string(), key: v.string(), expiresAt: v.number(), guideStorageId: v.optional(v.id("_storage")) }).index("by_token", ["tokenHash"]),
  ...rentDraftTables,
  ...pdpApprovalTables,
  ...pdpCopyTables,
  ...andrewTables,
  ...costcoTables,
  ...nextcardLaunchTables,
  ...rallyCollectionTables,
  ...burgeryTables,
  ...packingTables,
  ...monthlyJournalTables,
  ...statementTables,
  ...sleepTables,
  ...rentTables,
  ...rentRecordTables,
  ...paymentQuestionTables,
  ...cardPaymentTables,
  rallyNativeTracking: defineTable({
    eventId:v.string(),memberId:v.string(),subject:v.string(),tokenHash:v.string(),
    startedAt:v.number(),expiresAt:v.number(),
    points:v.array(v.object({latitude:v.number(),longitude:v.number(),accuracy:v.number(),observedAt:v.number()})),
  }).index('by_token',['tokenHash']).index('by_member',['eventId','memberId']).index('by_event',['eventId']),
  rallyLocations: defineTable({
    eventId:v.string(), memberId:v.string(), sessionId:v.string(), expiresAt:v.number(),
    position:v.optional(v.object({latitude:v.number(),longitude:v.number(),accuracy:v.number(),observedAt:v.number()})),
  }).index('by_event',['eventId']).index('by_member',['eventId','memberId']),
  warRoomState: defineTable({
    boardId: v.string(),
    launchStatuses: v.optional(v.any()),
    projectNotes: v.optional(v.any()),
    completed: v.any(),
    linearLinks: v.any(),
    docLinks: v.any(),
    maintouchLinks: v.optional(v.any()),
    otherLinks: v.optional(v.any()),
    deletedTasks: v.optional(v.any()),
    buckets: v.optional(v.any()),
    updatedAt: v.number(),
  }).index("by_board", ["boardId"]),
  standupEntries: defineTable({
    teamId: v.string(),
    standupDate: v.string(),
    personKey: v.string(),
    personName: v.string(),
    yesterday: v.string(),
    today: v.string(),
    blockers: v.optional(v.string()),
    notes: v.optional(v.string()),
    submittedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_date", ["teamId", "standupDate"])
    .index("by_person_date", ["teamId", "personKey", "standupDate"]),
  standupDayNotes: defineTable({
    teamId: v.string(),
    standupDate: v.string(),
    notes: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_date", ["teamId", "standupDate"]),
  standupItemComments: defineTable({
    teamId: v.string(),
    standupDate: v.string(),
    personKey: v.string(),
    personName: v.string(),
    fieldName: v.string(),
    itemKey: v.string(),
    itemText: v.string(),
    comment: v.string(),
    authorEmail: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_entry", ["teamId", "standupDate", "personKey"])
    .index("by_item", ["teamId", "standupDate", "personKey", "fieldName", "itemKey"]),
  standupFathomImports: defineTable({
    teamId: v.string(),
    standupDate: v.string(),
    recordingId: v.string(),
    title: v.string(),
    meetingTitle: v.optional(v.string()),
    shareUrl: v.optional(v.string()),
    meetingUrl: v.optional(v.string()),
    startedAt: v.optional(v.string()),
    html: v.optional(v.string()),
    actionItems: v.optional(v.any()),
    importedAt: v.number(),
  })
    .index("by_recording", ["teamId", "recordingId"])
    .index("by_date", ["teamId", "standupDate"]),
  videoDownloads: defineTable({
    requesterSubject: v.string(),
    requesterEmail: v.string(),
    videoUrl: v.string(),
    quality: v.union(v.literal("best"), v.literal("1080"), v.literal("720"), v.literal("480")),
    status: v.union(
      v.literal("queued"),
      v.literal("processing"),
      v.literal("uploading"),
      v.literal("ready"),
      v.literal("failed"),
      v.literal("expired"),
    ),
    progress: v.number(),
    speed: v.optional(v.string()),
    eta: v.optional(v.string()),
    workerId: v.optional(v.string()),
    title: v.optional(v.string()),
    filename: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    fileSize: v.optional(v.number()),
    error: v.optional(v.string()),
    createdAt: v.number(),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_status", ["status", "createdAt"])
    .index("by_requester_created", ["requesterSubject", "createdAt"]),
  videoDownloaderWorkers: defineTable({
    workerId: v.string(),
    hostname: v.string(),
    version: v.string(),
    currentJobId: v.optional(v.id("videoDownloads")),
    lastSeenAt: v.number(),
  })
    .index("by_worker", ["workerId"])
    .index("by_last_seen", ["lastSeenAt"]),
  whoopOAuthStates: defineTable({
    state: v.string(),
    clerkSubject: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
  }).index("by_state", ["state"]),
  whoopConnections: defineTable({
    clerkSubject: v.string(),
    accessTokenEncrypted: v.string(),
    refreshTokenEncrypted: v.string(),
    expiresAt: v.number(),
    scope: v.string(),
    tokenType: v.string(),
    connectedAt: v.number(),
    updatedAt: v.number(),
    lastSyncedAt: v.optional(v.number()),
  }).index("by_subject", ["clerkSubject"]),
  lineupFavorites: defineTable({
    eventId: v.string(),
    clerkSubject: v.string(),
    artistIds: v.array(v.string()),
    updatedAt: v.number(),
  }).index("by_user_event", ["clerkSubject", "eventId"]),
});
