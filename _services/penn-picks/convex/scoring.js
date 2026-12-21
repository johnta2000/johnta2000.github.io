// Each question stores its answers in five consecutive point tiers.
// The tests check each individual offset against the playable answer list.
const tiers = [10,30,60,85,100];
const sizes = [
  [5,14,13,18,7], [10,38,50,42,29], [4,7,12,12,8], [4,6,8,8,9],
  [6,19,34,37,37], [2,4,7,6,10], [6,12,12,10,6],
];
const points = sizes.map(row => row.flatMap((n,i) => Array(n).fill(tiers[i])));
export const limit = 12;
export const publicRow = ({ id, name, picks }) => ({ id, name, picks });
export const scoreSummary = ({ id, name, picks }) => ({
  id, name, score: picks.reduce((sum,n,i) => sum + (n < 0 ? 0 : points[i][n]),0),
});

export function validateRoom({ issue, room }) {
  if (!["1","2"].includes(issue) || typeof room !== "string" || !/^[a-f0-9]{24}$/.test(room)) {
    throw new Error("Invalid board.");
  }
}

export function validatePlayer({ id, token }) {
  if (typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id) ||
      typeof token !== "string" || !/^[a-f0-9]{48}$/.test(token)) throw new Error("Invalid player.");
}

export function validateDive({ name, picks, issue }) {
  if (typeof name !== "string" || name.length > 16 || name !== name.normalize("NFC").trim().replace(/\s+/gu," ") ||
      !/[\p{L}\p{N}\p{So}]/u.test(name) ||
      /[\p{Cc}\p{Cs}\p{Co}\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f<>]/u.test(name)) {
    throw new Error("Invalid nickname.");
  }
  if (!Array.isArray(picks) || picks.length !== (issue === "1" ? 5 : 7) || picks.some((n,i) =>
    !Number.isInteger(n) || n < -2 || n >= points[i].length)) throw new Error("Invalid picks.");
}
