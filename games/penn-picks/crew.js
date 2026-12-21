// Each question set has its own board. Store only canonical entry indices,
// never the text people typed while trying guesses.
const PennCrew = (() => {
  const { rounds, issue } = typeof module === "object" ? require("./answers.js") : PennPicks;
  const prefix = "penn-picks." + issue + ".";
  const maxSize = 12;
  const validID = id => typeof id === "string" && /^[0-9a-f]{24}$/.test(id);
  function newID() {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    return Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
  }
  function nickname(raw) {
    if (typeof raw !== "string") return "";
    const name = raw.normalize("NFC").trim().replace(/\s+/gu, " ");
    return name.length <= 16 && /[\p{L}\p{N}\p{So}]/u.test(name) &&
      !/[\p{Cc}\p{Cs}\p{Co}\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f<>]/u.test(name) ? name : "";
  }
  const nameKey = name => name.normalize("NFKC").toLowerCase().replace(/\p{Cf}/gu, "");
  function encode(picks) {
    return picks.map((p,i) => p.points ? rounds[i].entries.indexOf(p) : p.name === "Skipped" ? -1 : -2);
  }
  function validPicks(list) {
    return Array.isArray(list) && list.length === rounds.length &&
      rounds.every((r,i) => Number.isInteger(list[i]) && list[i] >= -2 && list[i] < r.entries.length);
  }
  function decode(list) {
    return list.map((n,i) => rounds[i].entries[n] ||
      {name: n === -1 ? "Skipped" : "Time’s up", points: 0, symbol: "⬜"});
  }
  function valid(row) {
    return row && validID(row.id) && !!row.name && nickname(row.name) === row.name && validPicks(row.picks);
  }
  function standings(rows, id) {
    const players = rows.map(row => {
      const picks = decode(row.picks);
      // Two friends can pick the same nickname before they see each other's links.
      const same = rows.filter(p => nameKey(p.name) === nameKey(row.name)).map(p => p.id).sort();
      const name = same.length > 1 ? row.name + " #" + (same.indexOf(row.id)+1) : row.name;
      return { name, me: row.id === id, picks, score: picks.reduce((a,p) => a+p.points,0) };
    }).sort((a,b) => b.score-a.score || a.name.localeCompare(b.name));
    players.forEach((p,i) => p.rank = i && players[i-1].score === p.score ? players[i-1].rank : i+1);
    return players;
  }
  function overlap(players, i) {
    const mine = players.find(p => p.me).picks[i];
    if (players.length < 2) return "";
    if (!players.some(p => p.picks[i].points)) return "Nobody got this one.";
    if (!mine.points) return "";
    const others = players.filter(p => !p.me && p.picks[i] === mine).map(p => p.name);
    if (!others.length) return "Only you picked this.";
    if (others.length === players.length-1) return "Everyone picked the same answer.";
    return "You matched " + new Intl.ListFormat("en").format(others) + ".";
  }

  // A portable board works even without a score service. The fragment stays
  // in the browser. It carries shareable results, not private credentials.
  function pack(rows) {
    const data = JSON.stringify(rows.map(r => [r.id, r.name, ...r.picks]));
    const bytes = encodeURIComponent(data).replace(/%([0-9a-f]{2})/gi, (_,h) => String.fromCharCode(parseInt(h,16)));
    return btoa(bytes).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  }
  function unpack(data) {
    if (!data || data.length > 4096) return [];
    try {
      const bytes = atob(data.replace(/-/g,"+").replace(/_/g,"/"));
      const entries = JSON.parse(decodeURIComponent(Array.from(bytes,c => "%" + c.charCodeAt(0).toString(16).padStart(2,"0")).join("")));
      if (!Array.isArray(entries) || entries.length > maxSize) return [];
      return entries.map(([id,name,...picks]) => ({id,name,picks})).filter(valid);
    } catch { return []; }
  }

  function open(endpoint = "") {
    // The destination is fixed in the game page, never read from an invite.
    const online = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.convex\.cloud$/.test(endpoint);
    let persistent = true;
    function get(key) {
      try { return localStorage.getItem(prefix + key); } catch { persistent = false; return null; }
    }
    function set(key, value) {
      try { localStorage.setItem(prefix + key,value); } catch { persistent = false; }
    }
    function setSharedNickname(name) {
      try { localStorage.setItem("penn-picks.nickname",name); } catch {}
    }
    function sharedNickname() {
      try {
        return nickname(localStorage.getItem("penn-picks.nickname")) ||
          nickname(localStorage.getItem("penn-picks.1.nickname"));
      } catch { return ""; }
    }
    const params = new URLSearchParams(location.hash.slice(1));
    const invited = validID(params.get("crew"));
    const last = get("last");
    const room = invited ? params.get("crew") : validID(last) ? last : newID();
    const malformed = params.has("crew") && !invited;
    const key = room + ".";
    const storedID = get(key + "player");
    const id = validID(storedID) ? storedID : newID();
    set(key+"player", id);
    const board = new Map();
    let state = online ? "pending" : "links", registered = false, inFlight;
    // Public ids appear in older score links. Each browser proves ownership
    // separately. This value never leaves for another player or goes in a URL.
    let token;
    if (online) {
      token = get(key+"token");
      if (!/^[0-9a-f]{48}$/.test(token)) {
        token = newID()+newID();
        set(key+"token",token);
      }
    }
    function merge(rows, local) {
      for (const row of rows) {
        if (!valid(row) || board.has(row.id)) continue;
        if (!local && row.id === id) continue;
        if (row.id !== id && board.size - Number(board.has(id)) >= maxSize-1) continue;
        board.set(row.id, {id: row.id, name: row.name, picks: row.picks});
      }
    }
    function restore() {
      const saved = get(key+"board");
      try {
        if (saved) merge(JSON.parse(saved),true);
      } catch { /* Ignore unreadable cache. */ }
    }
    const rows = () => Array.from(board.values());
    const save = () => set(key+"board",JSON.stringify(rows()));
    restore();
    if (invited && params.has("scores")) {
      merge(unpack(params.get("scores")),false);
      save();
    }
    const mine = () => board.get(id);
    function previous() {
      try {
        const first = JSON.parse(get("first"));
        if (validPicks(first)) return first;
      } catch { /* Ignore invalid data. */ }
      return null;
    }
    function join(name) {
      restore();
      if (!nickname(name)) return "Pick a nickname up to 16 characters.";
      if (mine()?.name !== name && rows().some(p => p.id !== id && nameKey(p.name) === nameKey(name))) return "That nickname is taken. Try another.";
      set("last",room);
      set("nickname",name);
      setSharedNickname(name);
      set(key+"name",name);
      // Someone may have played from the homepage before receiving an
      // invitation. Join with their original picks only after they opt in.
      const first = previous();
      if (!mine() && first) board.set(id,{id,name,picks:first});
      if (mine()) {
        if (mine().name !== name) registered = false;
        mine().name = name;
        save();
      }
      return "";
    }
    function record(name,picks) {
      restore();
      if (!mine()) {
        const first = previous() || encode(picks);
        board.set(id,{id,name,picks:first});
        set("first",JSON.stringify(first));
      }
      save();
    }
    async function update() {
      const identity = {issue,room,id,token};
      const args = registered ? identity : {...identity,name:mine().name,picks:mine().picks};
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7500);
      try {
        const res = await fetch(endpoint + (registered ? "/api/query" : "/api/mutation"), {
          method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({path:registered ? "dives:list" : "dives:finish",
            args:[args],format:"convex_encoded_json"}),
          signal:controller.signal, credentials:"omit", redirect:"error",
        });
        if (!res.ok) throw Error("Unable to sync.");
        const {status,value} = await res.json();
        if (status !== "success") throw Error("Unable to sync.");
        if (value?.full) { state = "full"; return; }
        if (!Array.isArray(value) || value.length > maxSize || !value.every(valid) ||
            !value.some(p => p.id === id) || new Set(value.map(p=>p.id)).size !== value.length) {
          registered = false;
          throw Error("Invalid board.");
        }
        // Only confirmed first dives are included on a synced board.
        const prior = JSON.stringify(rows());
        board.clear();
        merge(value,true);
        if (prior !== JSON.stringify(rows())) save();
        registered = true;
        state = "live";
      } catch {
        state = "offline";
      } finally {
        clearTimeout(timer);
      }
    }
    function sync() {
      if (!online || !mine() || state === "full") return Promise.resolve();
      if (!inFlight) inFlight = update().finally(() => { inFlight = null; });
      return inFlight;
    }
    function url(results) {
      set("last",room);
      const base = "https://www.john-ta.com/games/penn-picks/#crew=" + room + "&set=" + issue;
      return results && mine() && !registered ? base + "&scores=" + pack(rows()) : base;
    }
    return {
      join, record, url, mine, sync, online, get state() { return state; }, invited, room, id, malformed, previous,
      refresh() { restore(); },
      get name() { return mine()?.name || nickname(get(key+"name")) || sharedNickname() || nickname(get("nickname")); },
      get persistent() { return persistent; },
      get count() { return board.size; },
      get players() { return mine() ? standings(rows(),id) : []; },
    };
  }
  return { open, nickname, encode, decode, standings, overlap, valid, validID, nameKey, pack, unpack, maxSize };
})();
if (typeof module === "object") module.exports = PennCrew;
