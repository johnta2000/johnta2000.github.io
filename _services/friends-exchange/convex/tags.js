import { ConvexError } from "convex/values";

// Only use the public title for legacy posts, including when a sale is private.
// The first explicit edit (even clearing every tag) takes precedence.
const topics = [
  ["Credit cards", /\b(credit cards?|card referrals?|amex|american express|chase|sapphire|citi|capital one|bilt|aeroplan card|ihg premier|venture x)\b/i],
  ["Airlines", /\b(airlines?|airways|flights?|airfare|air canada|aeroplan|united(?! states)|delta|southwest|jetblue|jsx|admirals club|sky club|priority pass|airport lounges?|seats[ .]aero)\b/i],
  ["Hotels", /\b(hotels?|hyatt|hilton|marriott|ihg|bonvoy|guest of honor)\b/i],
];
export const tagOptions = topics.map(([name]) => name);
const limit = 2;

export function tagsFor(post) {
  if (post.tags) return post.tags.filter(tag => tagOptions.includes(tag)).slice(0, limit);
  return topics.filter(([, re]) => re.test(post.title)).slice(0, limit).map(([name]) => name);
}

export function cleanTags(tags) {
  if (!Array.isArray(tags) || tags.length > limit || tags.some(tag => !tagOptions.includes(tag)))
    throw new ConvexError("Choose up to two tags from the list.");
  return [...new Set(tags)];
}
