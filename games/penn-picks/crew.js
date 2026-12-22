// Each question set has its own board. Store only canonical entry indices,
// never the text people typed while trying guesses.
const PennCrew = (() => {
  const { rounds, issue, tiers } = typeof module === "object" ? require("./answers.js") : PennPicks;
  // Convex's seven-answer format reserves a fixed number of positions
  // for each point tier. Leave unused slots empty so preview and full
  // results always agree, even on days with fewer possible answers.
  const daily = Number(issue) >= 3;
  const sizes = [
    [5,14,13,18,7], [10,38,50,42,29], [4,7,12,12,8], [4,6,8,8,9],
    [6,19,34,37,37], [2,4,7,6,10], [6,12,12,10,6],
  ];
  const slots = rounds.map((round,i) => {
    if (!daily) return round.entries;
    const answers = [];
    for (const [j,tier] of tiers.entries()) {
      const group = round.entries.filter(entry => entry.points === tier.points);
      if (group.length > sizes[i][j]) throw Error("Too many answers for " + round.id);
      answers.push(...group);
      answers.length += sizes[i][j] - group.length;
    }
    return answers;
  });
  const prefix = "penn-picks." + issue + ".";
  const maxSize = 12;
  // The normal URL is one board per set. Keep previously issued group
  // links in their original rooms so their members can still find them.
  const common = "000000000000000000000000";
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
    return picks.map((p,i) => p.points ? slots[i].indexOf(p) : p.name === "Skipped" ? -1 : -2);
  }
  function validPicks(list) {
    return Array.isArray(list) && list.length === rounds.length &&
      rounds.every((r,i) => Number.isInteger(list[i]) && (list[i] === -2 || list[i] === -1 || !!slots[i][list[i]]));
  }
  function decode(list) {
    return list.map((n,i) => slots[i][n] ||
      {name: n === -1 ? "Skipped" : "Time’s up", points: 0, symbol: "⬜"});
  }
  function valid(row) {
    return row && validID(row.id) && !!row.name && nickname(row.name) === row.name && validPicks(row.picks);
  }
  function rank(rows, id) {
    const players = rows.map(row => {
      // Two friends can pick the same nickname before they see each other's links.
      const same = rows.filter(p => nameKey(p.name) === nameKey(row.name)).map(p => p.id).sort();
      const name = same.length > 1 ? row.name + " #" + (same.indexOf(row.id)+1) : row.name;
      return { name, me: row.id === id, picks:row.picks, score:row.score };
    }).sort((a,b) => b.score-a.score || a.name.localeCompare(b.name));
    players.forEach((p,i) => p.rank = i && players[i-1].score === p.score ? players[i-1].rank : i+1);
    return players;
  }
  function standings(rows,id) {
    return rank(rows.map(row => {
      const picks = decode(row.picks);
      return {...row,picks,score:picks.reduce((a,p) => a+p.points,0)};
    }),id);
  }
  function overlap(players, i) {
    const mine = players.find(p => p.me).picks[i];
    if (players.length < 2) return "";
    if (!players.some(p => p.picks[i].points)) return "Nobody got this one.";
    if (!mine.points) return "";
    const others = players.filter(p => !p.me && p.picks[i] === mine).map(p => p.name);
    if (!others.length) return "Only you picked this.";
    if (others.length === players.length-1) return "Everyone picked the same answer.";
    return "You matched " + (Intl.ListFormat ? new Intl.ListFormat("en").format(others) : others.join(", ")) + ".";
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
    const room = invited ? params.get("crew") : common;
    // One independent room per day, using the deployed seven-pick format.
    // Keep the original room in invites and the day number in browser storage.
    const boardKey = daily ? {
      issue: "2", room: "da" + Number(issue).toString(16).padStart(6,"0") + room.slice(-16)
    } : {issue,room};
    const malformed = params.has("crew") && !invited;
    const key = room + ".";
    // Keep the same identity when someone returns with an old score link.
    // Nothing is posted just because the page loaded.
    const previousRoom = validID(last) && last !== room ? last : null;
    const storedID = get(key + "player") || (room === common && previousRoom && get(previousRoom+".player"));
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
    if (!online && room === common && !invited && !board.size && previousRoom) {
      // Preserve this browser's previously assembled link-only leaderboard.
      try {
        const old = JSON.parse(get(previousRoom+".board"));
        if (Array.isArray(old)) { merge(old,true); save(); }
      } catch { /* Invalid cache */ }
    }
    const incoming = invited && !online ? unpack(params.get("scores")) : [];
    if (incoming.length) {
      merge(incoming,false);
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
    async function request(action,args) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(endpoint + (action === "finish" ? "/api/mutation" : "/api/query"), {
          method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({path:"dives:"+action,args:[args],format:"convex_encoded_json"}),
          signal:controller.signal, credentials:"omit", redirect:"error",
        });
        if (!res.ok) throw Error("Unable to sync.");
        const {status,value} = await res.json();
        if (status !== "success") throw Error("Unable to sync.");
        return value;
      } finally {
        clearTimeout(timer);
      }
    }
    // The home page can show the order without revealing anyone's answers.
    async function preview() {
      if (!online) return standings(rows(),id).map(({name,score,me,rank})=>({name,score,me,rank}));
      const leaders = await request("scores",boardKey);
      if (!Array.isArray(leaders) || leaders.length > maxSize ||
          !leaders.every(p => validID(p.id) && p.name && nickname(p.name)===p.name &&
            Number.isInteger(p.score) && p.score>=0 && p.score<=rounds.length*100)) throw Error("Invalid scores.");
      return rank(leaders,id);
    }
    async function update() {
      const identity = {...boardKey,id,token};
      const args = registered ? identity : {...identity,name:mine().name,picks:mine().picks};
      try {
        const value = await request(registered ? "list" : "finish",args);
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
        set(key+"posted",id);
        state = "live";
      } catch {
        state = "offline";
      }
    }
    function sync() {
      if (!online || !mine() || state === "full") return Promise.resolve();
      if (!inFlight) inFlight = update().finally(() => { inFlight = null; });
      return inFlight;
    }
    // Also accept a whole copied share message. Never navigate to a pasted
    // link or send somebody else's dive to a server.
    function addScores(text) {
      if (online || !mine()) return "Complete your dive first.";
      const found = [];
      let otherSet = false;
      for (const match of text.slice(0,32000).matchAll(/https:\/\/(?:www\.)?john-ta\.com\/games\/penn-picks\/?#([^\s<>"']+)/gi)) {
        const parts = new URLSearchParams(match[1].replace(/[.,;!?)\]]+$/,""));
        if (!validID(parts.get("crew"))) continue;
        if ((parts.get("set") || "1") !== issue) { otherSet=true; continue; }
        found.push(...unpack(parts.get("scores")));
      }
      if (!found.length) return otherSet ? "That score is from another set." : "Ask your friend to use Share score and paste the full link here.";
      const prior = board.size;
      merge(found,false);
      if (board.size === prior) return board.size === maxSize ? "This board is full." : "Those scores are already here.";
      save();
      return "";
    }
    function url(results) {
      set("last",room);
      const home = "https://www.john-ta.com/games/penn-picks/";
      if (!results && daily && room === common && Number(issue) === PennWeek.today()) return home;
      const base = home + "#crew=" + room + "&set=" + issue;
      return results && mine() && !registered ? base + "&scores=" + pack(rows()) : base;
    }
    return {
      join, record, url, mine, sync, online, preview, addScores, common:room===common, incoming:incoming.length > 0,
      get posted() { return get(key+"posted") === id; },
      get state() { return state; }, invited, room, id, malformed, previous,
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
