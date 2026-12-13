import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
const str = v.string(),
  num = v.number(),
  person = v.id("people"),
  plan = v.id("plans"),
  post = v.id("posts");
export default defineSchema({
  people: defineTable({
    name: str,
    label: str,
    email: v.optional(str),
    subject: v.optional(str),
    inviteEmailKey: v.optional(str),
    inviteEmailLeaseUntil: v.optional(num),
    inviteEmailSentAt: v.optional(num),
    state: str,
  })
    .index("email", ["email"])
    .index("subject", ["subject"]),
  posts: defineTable({
    person,
    creator: v.optional(person),
    type: str,
    title: str,
    terms: str,
    value: v.optional(str),
    askingPrice: v.optional(str),
    maxBudget: v.optional(str),
    details: str,
    expires: str,
    state: str,
    plan: v.optional(plan),
    sample: v.optional(v.boolean()),
  }),
  replies: defineTable({ post, person, message: str }).index("post", ["post"]),
  receipts: defineTable({
    post,
    title: str,
    seller: person,
    sellerName: str,
    buyer: person,
    buyerName: str,
    amount: str,
    date: str,
    note: str,
    hasProof: v.boolean(),
    status: v.union(v.literal("Pending"), v.literal("Confirmed"), v.literal("Declined"), v.literal("Withdrawn")),
    resolvedAt: v.optional(num),
  })
    .index("seller", ["seller"])
    .index("buyer", ["buyer"])
    .index("post", ["post"]),
  receiptImages: defineTable({ receipt: v.id("receipts"), image: str }).index("receipt", ["receipt"]),
  plans: defineTable({
    owner: person,
    title: str,
    capacity: num,
    price: str,
    schedule: str,
    access: str,
  }),
  seats: defineTable({ plan, person, state: str, start: str, end: str })
    .index("plan", ["plan"])
    .index("person", ["person"]),
  periods: defineTable({
    plan,
    start: str,
    end: str,
    total: num,
    shares: v.array(v.object({ person, cents: num })),
  }).index("plan", ["plan"]),
  entries: defineTable({
    plan,
    period: v.id("periods"),
    person: v.optional(person),
    kind: str,
    cents: num,
    date: str,
    note: str,
    by: person,
  }).index("plan", ["plan"]),
  commands: defineTable({
    person,
    key: str,
    result: str,
    op: str,
    fingerprint: v.optional(str),
  }).index("request", ["person", "key"]),
});
