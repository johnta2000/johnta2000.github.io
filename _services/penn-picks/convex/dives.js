import { mutationGeneric as mutation, queryGeneric as query } from "convex/server";
import { fields } from "./schema.js";

import { limit, publicRow, scoreSummary, validateRoom, validatePlayer, validateDive } from "./scoring.js";

const { issue, room, id, token } = fields;
async function roomRows(ctx,input) {
  validateRoom(input);
  return ctx.db.query("dives").withIndex("by_room",
    q => q.eq("issue",input.issue).eq("room",input.room)).take(limit);
}

export const scores = query({
  args: { issue, room },
  handler: async (ctx,input) => (await roomRows(ctx,input)).map(scoreSummary),
});

async function readRoom(ctx, input) {
  validatePlayer(input);
  const rows = await roomRows(ctx,input);
  const player = rows.find(p => p.id === input.id);
  if (player && player.token !== input.token) throw new Error("Invalid player.");
  return { rows, player };
}

export const finish = mutation({
  args: fields,
  handler: async (ctx, input) => {
    validateDive(input);
    const { name } = input;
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
