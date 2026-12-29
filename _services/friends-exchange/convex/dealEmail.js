export const boardUrl = "https://www.john-ta.com/tradeington/#";
// Bound the size of the rendered email. Native Loops columns add substantial
// markup, even when a row is empty. The board link always opens the full list.
export const tableRows = 7;

function listingTitle(post) {
  const title = post.title.replace(/[<>{}\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ").trim();
  // Don't turn a member's link or address into a second email call to action.
  return /(?:https?:|www\.|@)/i.test(title) || !title
    ? (post.type === "request" ? "Request on the board" : "Offer on the board")
    : title.replace(/\.(?=[a-z]{2,}\b)/gi, " ").slice(0, 100);
}

function deadline(iso, today) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC", month: "short", day: "numeric",
    year: iso.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
  }).format(new Date(iso));
}

const count = (n, label) => n + " " + label + (n === 1 ? "" : "s");
const url = (post) => boardUrl + (post ? "post/" + post._id : "board?scope=open");

// The Loops editor substitutes placeholder text for an empty string. Use
// ordinary spaces in unused cells, with no borders or alternating backgrounds.
export const blankCell = " ";

export function dealEmail(posts, today, instant = false) {
  const offers = posts.filter(p => p.type === "offer");
  const requests = posts.filter(p => p.type === "request");
  if (!offers.length && !requests.length) return null;
  const heading = [
    offers.length && count(offers.length, "active offer"),
    requests.length && count(requests.length, offers.length ? "request" : "open request"),
  ].filter(Boolean).join(" · ");
  const item = instant ? posts[0] : null;
  const kind = offers.length ? "offer" : "request";
  const mixed = offers.length > 0 && requests.length > 0;
  // One row separates the two sections. Reserve room for a request even
  // on busy weeks, then use any remaining space for the newest listings.
  const rows = offers.slice(0, mixed ? tableRows - 2 : tableRows);
  const requestHeader = ["Looking for", blankCell, "Max", "By"];
  const header = offers.length ? ["Offer", "Value", "Asking", "Expires"] : requestHeader;
  if (mixed) rows.push(null);
  rows.push(...requests.slice(0, tableRows - rows.length));
  const more = offers.length + requests.length + (mixed ? 1 : 0) > tableRows;
  const fields = {
    heading: instant ? "New " + kind : heading,
    description: instant ? listingTitle(item) : "Open listings on the board this week.",
    button: instant ? "View " + kind : more ? "View all " + posts.length + " listings" : "View board",
    link: url(item),
    offerHeader: header[0], valueHeader: header[1], askingHeader: header[2], expiresHeader: header[3],
  };
  // The same four Loops columns hold both offers and requests. Never
  // interpolate user input into a link or include listing notes in an email.
  for (let i = 1; i <= tableRows; i++) {
    const p = rows[i - 1];
    const request = p?.type === "request";
    const price = request ? p.maxBudget : p?.askingPrice;
    // Only a mixed table has a second heading. Put its label outside the
    // listing link, with a line of space separating it from the final offer.
    if (i > 1 && i < tableRows) fields["section" + i] = p === null ? "\nLooking for" : "\u200b";
    const cells = p === null ? [blankCell, blankCell, "\nMax", "\nBy"] : !p ? [] : [
      listingTitle(p),
      request ? blankCell : p.value || "—",
      !request && price === "$0" ? "Free" : price || "—",
      deadline(p.expires, today),
    ];
    fields["offer" + i] = cells[0] || blankCell;
    fields["offerUrl" + i] = url(p);
    fields["value" + i] = cells[1] || blankCell;
    fields["asking" + i] = cells[2] || blankCell;
    fields["expires" + i] = cells[3] || blankCell;
  }
  return fields;
}
