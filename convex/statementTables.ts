import { defineTable } from 'convex/server';
import { v } from 'convex/values';
export const allocation = v.object({ parents: v.number(), john: v.number(), jevin: v.optional(v.number()), other: v.number() });
export const statementView = v.object({ filter: v.union(v.literal('auto'), v.literal('all'), v.literal('unassigned'), v.literal('parents'), v.literal('john'), v.literal('jevin'), v.literal('other'), v.literal('ignored')), search: v.string() });
export const statementRow = { date: v.string(), description: v.string(), amountCents: v.number(), kind: v.union(v.literal('purchase'), v.literal('credit'), v.literal('payment'), v.literal('opening'), v.literal('fee'), v.literal('interest')), page: v.number() };
export const statementTables = {
  paymentStatements: defineTable({ owner: v.string(), token: v.string(), enabled: v.boolean(), title: v.string(), period: v.string(), sourceType: v.optional(v.union(v.literal('pdf'), v.literal('csv'))), sourceName: v.optional(v.string()), dueDate: v.string(), balanceCents: v.number(), fingerprint: v.string(), storageId: v.id('_storage'), createdAt: v.number(), view: v.optional(statementView), viewVersion: v.optional(v.number()), replacedBy: v.optional(v.id('paymentStatements')) }).index('by_token', ['token']).index('by_owner', ['owner']).index('by_fingerprint', ['fingerprint']),
  paymentStatementRows: defineTable({ statementId: v.id('paymentStatements'), ...statementRow, order: v.number(), allocation: v.optional(allocation), ignored: v.optional(v.boolean()), note: v.string(), version: v.number(), updatedAt: v.number(), collectionAllocation: v.optional(allocation), collectionNote: v.optional(v.string()) }).index('by_statement', ['statementId']),
};
