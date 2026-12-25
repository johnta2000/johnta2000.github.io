import assert from "node:assert/strict";
import { board, save } from "../convex/exchange.js";

// Exercise the real handlers with a fresh, in-memory board per test.
export function setup() {
  const records = new Map(), scheduled = [];
  const rows = (table) => [...records.values()].filter((r) => r._id.startsWith(table + ":"));
  let nextId = 0, nextCommand = 0;
  const db = {
    normalizeId: (table, id) => id.startsWith(table + ":") ? id : null,
    get: async (id) => records.get(id) ?? null,
    async insert(table, fields) {
      const _id = table + ":" + ++nextId;
      records.set(_id, { ...fields, _id, _creationTime: Date.now() });
      return _id;
    },
    async patch(id, fields) {
      assert.ok(records.has(id), "Cannot patch a missing document");
      const row = { ...records.get(id), ...fields };
      for (const key of Object.keys(fields)) if (fields[key] === undefined) delete row[key];
      records.set(id, row);
    },
    async delete(id) { records.delete(id); },
    query(table) {
      let results = rows(table);
      return {
        withIndex(_name, range) { range?.(this); return this; },
        eq(key, value) { results = results.filter((r) => r[key] === value); return this; },
        lte(key, value) { results = results.filter((r) => r[key] <= value); return this; },
        order(direction) { if (direction === "desc") results.reverse(); return this; },
        collect: async () => results,
        take: async (count) => results.slice(0, count),
        async unique() {
          assert.ok(results.length <= 1, "Query returned duplicate rows");
          return results[0] ?? null;
        },
      };
    },
  };
  const ctx = {
    db, scheduled,
    scheduler: {
      async runAfter(delay, fn, args) {
        scheduled.push({ delay, fn, args });
        return "scheduled:" + scheduled.length;
      },
    },
  };
  const member = (name, fields = {}) => db.insert("people", {
    name, label: "", state: "active", subject: name,
    email: name === "admin" ? "johnta2018@gmail.com" : name + "@example.test",
    ...fields,
  });
  function as(id) {
    const { email, subject } = records.get(id);
    return {
      ...ctx,
      auth: { getUserIdentity: async () => ({
        issuer: "https://clerk.john-ta.com", email, emailVerified: true, subject,
      }) },
    };
  }
  return {
    ctx, rows, member,
    issue: (id, op, data, key = "key-" + ++nextCommand) => save._handler(as(id), { op, key, data }),
    view: (id) => board._handler(as(id), {}),
  };
}
