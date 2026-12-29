import { ConvexError } from "convex/values";

// Only use the public title for legacy posts, including when a sale is private.
// The first explicit edit (even clearing every tag) takes precedence.
const topics = [
  ["Credit cards", /\b(credit cards?|card referrals?|amex|american express|chase|sapphire|citi|capital one|bilt|aeroplan card|ihg premier|venture x)\b/i],
  ["Airlines", /\b(airlines?|airways|flights?|airfare|air canada|aeroplan|united(?! states)|delta|southwest|jetblue|jsx|admirals club|seats[ .]aero)\b/i],
  ["Hotels", /\b(hotels?|hyatt|hilton|marriott|ihg|bonvoy|guest of honor)\b/i],
  ["Lounges", /\b(lounges?|admirals club|priority pass|sky club)\b/i],
  ["Subscriptions", /\b(subscriptions?|family plan|netflix|spotify|seats[ .]aero)\b/i],
  ["Events", /\b(events?|concerts?|festivals?|edc|coachella)\b/i],
  ["Referrals", /\b(referrals?|refer a friend)\b/i],
  ["Shopping", /\b(shopping|retail|gift cards?)\b/i],
];
const brands = [
  ["Amex", /\b(amex|american express)\b/i], ["Chase", /\b(chase|sapphire)\b/i],
  ["Capital One", /\b(capital one|venture x)\b/i], ["Bilt", /\bbilt\b/i], ["Citi", /\bciti\b/i],
  ["Air Canada", /\b(air canada|aeroplan)\b/i], ["American Airlines", /\b(american airlines|admirals club|aa lounge)\b/i],
  ["United", /\bunited\b(?! states)/i], ["Delta", /\bdelta\b/i], ["Alaska Airlines", /\balaska airlines\b/i],
  ["JSX", /\bjsx\b/i], ["Hyatt", /\bhyatt\b/i], ["IHG", /\bihg\b/i],
  ["Marriott", /\b(marriott|bonvoy)\b/i], ["Hilton", /\bhilton\b/i],
];
export const tagOptions = topics.map(([name]) => name);
const catalog = [...topics, ...brands];
const key = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/-$/, "");
const names = new Map(catalog.map(([label]) => [key(label), label]));
for (const label of tagOptions) {
  if (label.endsWith("s")) names.set(key(label).slice(0, -1), label);
}
const limit = 4;

export function tagsFor(post) {
  return post.tags ?? catalog.filter(([, re]) => re.test(post.title))
    .slice(0, limit).map(([label]) => label);
}

export function cleanTags(tags) {
  if (!Array.isArray(tags) || tags.length > limit)
    throw new ConvexError("Choose up to four tags.");
  const unique = new Map();
  for (const raw of tags) {
    const label = typeof raw === "string" ? raw.normalize("NFKC").trim().replace(/\s+/g, " ") : "";
    if (label.length > 24 || !/^[\p{L}\p{N}][\p{L}\p{N} &’'.+-]*$/u.test(label))
      throw new ConvexError("Use a short tag with letters or numbers, up to 24 characters.");
    const name = names.get(key(label)) || label;
    unique.set(key(name), name);
  }
  return [...unique.values()];
}
