import { mutationGeneric as mutation, queryGeneric as query } from "convex/server";
import { fields } from "./schema.js";

// Canonical answer offsets per issue. -1 is a skip and -2 a timeout.
// The client computes scores from the same fixed lists, never submitted totals.
const original = [57, 169, 43, 35, 133];
const editions = { "1": original, "2": [...original,29,46] };
const limit = 12;
const { issue, room, id, token } = fields;
const publicRow = ({ id, name, picks }) => ({ id, name, picks });

async function readRoom(ctx, input) {
  if (![input.room, input.id].every(s => /^[a-f0-9]{24}$/.test(s)) ||
      !/^[a-f0-9]{48}$/.test(input.token)) throw new Error("Invalid player.");
  const rows = await ctx.db.query("dives").withIndex("by_room",
    q => q.eq("issue",input.issue).eq("room",input.room)).take(limit);
  const player = rows.find(p => p.id === input.id);
  if (player && player.token !== input.token) throw new Error("Invalid player.");
  return { rows, player };
}

export const finish = mutation({
  args: fields,
  handler: async (ctx, input) => {
    const { name, picks } = input;
    const lengths = editions[input.issue];
    if (name.length > 16 || name !== name.normalize("NFC").trim().replace(/\s+/gu," ") ||
        !/[\p{L}\p{N}\p{So}]/u.test(name) ||
        /[\p{Cc}\p{Cs}\p{Co}\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f<>]/u.test(name)) {
      throw new Error("Invalid nickname.");
    }
    if (picks.length !== lengths.length || picks.some((n,i) =>
      !Number.isInteger(n) || n < -2 || n >= lengths[i])) throw new Error("Invalid picks.");
    const { rows, player } = await readRoom(ctx, input);
    if (player) {
      // Retrying a request or editing a nickname can never replace a first dive.
      if (name !== player.name) {
        await ctx.db.patch(player._id, { name });
        player.name = name;
      }
    } else {
      if (rows.length >= limit) return { full: true };
      await ctx.db.insert("dives", input);
      rows.push(input);
    }
    return rows.map(publicRow);
  },
});

export const list = query({
  args: { issue, room, id, token },
  handler: async (ctx, input) => {
    const { rows, player } = await readRoom(ctx, input);
    return player ? rows.map(publicRow) : [];
  },
});

export const version = query({ args: {}, handler: () => "penn-picks-1" });
