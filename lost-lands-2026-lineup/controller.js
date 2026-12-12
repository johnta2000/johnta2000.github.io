// Shared schedule controller: standalone document or native Rally component.
window.createLostLandsLineup = function(root=document, integration=null) {
const surface = root.host || document.documentElement;
const container = root === document ? document.body : root;
const eventConfig=integration?.event;
const eventZone=eventConfig?.timeZone||'America/New_York';
const zoneLabel=eventZone==='America/New_York'?'ET':eventZone==='America/Los_Angeles'?'PT':eventZone==='America/Denver'?'MT':eventZone;
const dinoEmpty = !eventConfig||eventConfig.id==='lost-lands-2026' ? '<img src="/tools/rally/assets/dancing-dino.png" alt="" width="56" height="56" style="display:block;margin:0 auto 8px;border-radius:12px">No dinosaurs spotted. Try different filters.' : 'No matching sets. Try different filters.';
const lifetime = new AbortController();
let overlayObserver;
let likesPicker;
let receive = () => {};
const sendToRally = message => integration ? integration.onEvent(message) : window.parent.postMessage(message, location.origin === "null" ? "*" : location.origin);
const CONVEX_URL = "https://dashing-heron-837.convex.cloud";
const LINEUP_EVENT_ID = eventConfig?.id||"lost-lands-2026";
const legacyMainLineup = `
  ADVENTURE CLUB | ÆON:MODE | ALLEYCVT | ARMNHMR | ATLIENS | AUDIOFREQ
  | BARELY ALIVE | BEAR GRILLZ | BENDA | BLOSSOM | BOOGIE T | BORGORE | BOU
  | CALCIUM | CANABLISS | CASPA | CRANKDAT | CRAZE | CULTURE SHOCK | CYCLOPS
  | DELTA HEAVY | DIESELBOY | DION TIMMER | DIRT MONKEY | DIRTYPHONICS
  | DISTINCT MOTIVE | DOCTOR P | DR. FRESCH | DRINKURWATER | EFFIN | EMORFIK
  | EPTIC | EXCISION (2 HOUR SET) | EXCISION (DETOX SET) | EXCISION B2B SPACE LACES
  | FLOSSTRADAMUS | FLUX PAVILION | FUNTCASE | GANJA WHITE NIGHT | GHASTLY | GHENGAR
  | GLADDE PALING | GRABBITZ | HAIRITAGE | HEDEX | HEYZ | HOL! | ILLENIUM | INFEKT
  | IVY LAB | JANTSEN | JESSICA AUDIFFRED | JKYL & HYDE | KAI WACHI | KNOW GOOD
  | KOMPANY | KREWELLA | LAYZ | LEVEL UP | LEVITY | LIL TEXAS | LIQUID STRANGER
  | LYNY | MEFJUS | NGHTMRE | OLIVERSE | PASSPORT | PHASEONE | RAVENSCOON
  | RAY VOLPE | REAPER | THE RESISTANCE | RIOT TEN | SAMPLIFIRE | SEVEN LIONS
  | SIGMA | SIPPY | SLANDER | SMOAKLAND | SODOWN | STUMPI | SUBTRONICS
  | SULLIVAN KING | TAIKI NULIGHT | TRIVECTA | TRUTH | VIRTUAL RIOT | WAX MOTIF
  | WHETHAN | THE WIDDLER | WILLIAM BLACK | WONKYWILLA | WOOLI | YOOKIE | ZINGARA
  | ZOMBOY
`;

const legacySupportLineup = `
  SJ | 2DY4 | ALIENPARK | ALL THE REASON | ARLO | AU5 | AUSTERIA | AVELLO
  | BADKLAAT | BASSTRIPPER | BELLA RENEE | BIG FLORIDA | BRAINRACK | CAPOCHINO
  | CASEY CLUB | CHAMPAGNE DRIP | CHASSI | CHOZEN | CODD DUBZ | CRIZZLY | CRUMB PIT
  | CRYSTAL SKIES | DARKSIDERZ | DEADCROW | DIRTYSNATCHA | DISTANT MATTER
  | DODGE & FUSKI | DR. USHUU | DREAM TAKERS | DUBSCRIBE | FINNUH | FUTURE EXIT
  | GARDELLA | GREEN MATTER | HALIENE | HERSHE | HOSTAGE SITUATION | HURTBOX
  | HVDES | HYDRAULIX | IMANU | IVORY | IZADI | IZZY VADIM | JAENGA | JOSH TEED
  | KILLMATTER | KLIPTIC | KLO | LAZRUS | LEOTRIX | LOWCATION | LUCI | LUMASI
  | MACHAKI | MAD DUBZ | MADGRRL | MILE32 | MINDSET | MODAL NODES | MOZEY | MPORT
  | MUERTE | MYRIAS | MYTHM | NEOTEK | NEUMONIC | NIKITA, THE WICKED | NIMDA
  | NOETIKA | OG NIXIN | ONARA | PAPER SKIES | PEGBOARD NERDS | PHRVA | PONI
  | PRETTY SWEET | PROBCAUSE | PROSECUTE | REMK | RICHARD FINGER | RIOT | ROI*
  | RUSN | RYNS | RZRKT | SAINT MILLER | SETH DAVID | SHLUMP | SISTO | SIKLAH
  | SPACE WIZARD | SPORTMODE | SQISHI | STONED LEVEL | SUBSONIC | SUPER FUTURE
  | TISOKI | TOKYO MACHINE | TWOPERCENT | TYNAN | USAYBFLOW | VAMPA | VKTM
  | WARLORD | WHALES | WILEY | WRAZ | XOTIX | YETEP | YVM3 | ZEN SELEKTA | ZERO
  | ZOEY808
`;

const genreByArtist = {
  "2DY4": "Dubstep",
  "ADVENTURE CLUB": "Melodic Bass",
  "ÆON:MODE": "Drum & Bass",
  "ALLEYCVT": "Dubstep",
  "ARMNHMR": "Melodic Bass",
  "ATLIENS": "Dubstep",
  "AUDIOFREQ": "Hard Dance",
  "AU5": "Melodic Bass",
  "AUSTERIA": "Dubstep",
  "AVELLO": "Dubstep",
  "BADKLAAT": "Dubstep",
  "BARELY ALIVE": "Dubstep",
  "BASSTRIPPER": "Drum & Bass",
  "BEAR GRILLZ": "Dubstep",
  "BENDA": "Dubstep",
  "BLOSSOM": "Bass House",
  "BOOGIE T": "Dubstep",
  "BORGORE": "Dubstep",
  "BOU": "Drum & Bass",
  "CALCIUM": "Dubstep",
  "CANABLISS": "Bass",
  "CASPA": "Dubstep",
  "CHAMPAGNE DRIP": "Bass",
  "CODD DUBZ": "Dubstep",
  "CRANKDAT": "Dubstep",
  "CRAZE": "Trap",
  "CRIZZLY": "Dubstep",
  "CRYSTAL SKIES": "Melodic Bass",
  "CULTURE SHOCK": "Drum & Bass",
  "CYCLOPS": "Dubstep",
  "DARKSIDERZ": "Hard Dance",
  "DEADCROW": "Wave",
  "DELTA HEAVY": "Drum & Bass",
  "DIESELBOY": "Drum & Bass",
  "DION TIMMER": "Dubstep",
  "DIRT MONKEY": "Dubstep",
  "DIRTYPHONICS": "Dubstep",
  "DISTINCT MOTIVE": "Dubstep",
  "DODGE & FUSKI": "Dubstep",
  "DOCTOR P": "Dubstep",
  "DR. FRESCH": "Bass House",
  "DRINKURWATER": "Dubstep",
  "EFFIN": "Dubstep",
  "EMORFIK": "Dubstep",
  "EPTIC": "Dubstep",
  "EXCISION (2 HOUR SET)": "Dubstep",
  "EXCISION (DETOX SET)": "Dubstep",
  "EXCISION B2B SPACE LACES": "Dubstep",
  "FLOSSTRADAMUS": "Trap",
  "FLUX PAVILION": "Dubstep",
  "FUNTCASE": "Dubstep",
  "GANJA WHITE NIGHT": "Dubstep",
  "GHASTLY": "Bass House",
  "GHENGAR": "Dubstep",
  "GLADDE PALING": "Bass",
  "GRABBITZ": "Bass",
  "GREEN MATTER": "Bass",
  "HAIRITAGE": "Dubstep",
  "HALIENE": "Melodic Bass",
  "HEDEX": "Drum & Bass",
  "HEYZ": "Dubstep",
  "HOL!": "Dubstep",
  "ILLENIUM": "Melodic Bass",
  "IMANU": "Drum & Bass",
  "INFEKT": "Dubstep",
  "IVY LAB": "Bass",
  "JANTSEN": "Dubstep",
  "JESSICA AUDIFFRED": "Dubstep",
  "JKYL & HYDE": "Dubstep",
  "KAI WACHI": "Dubstep",
  "KOMPANY": "Dubstep",
  "KREWELLA": "Bass",
  "LAYZ": "Dubstep",
  "LEVEL UP": "Dubstep",
  "LEVITY": "Bass",
  "LIL TEXAS": "Hard Dance",
  "LIQUID STRANGER": "Bass",
  "LYNY": "Bass",
  "MEFJUS": "Drum & Bass",
  "NGHTMRE": "Bass",
  "NIKITA, THE WICKED": "Bass",
  "OLIVERSE": "Dubstep",
  "PASSPORT": "Bass",
  "PEGBOARD NERDS": "Bass",
  "PHASEONE": "Dubstep",
  "RAVENSCOON": "Bass",
  "RAY VOLPE": "Dubstep",
  "REAPER": "Drum & Bass",
  "RIOT": "Dubstep",
  "RIOT TEN": "Dubstep",
  "SAMPLIFIRE": "Dubstep",
  "SEVEN LIONS": "Melodic Bass",
  "SIGMA": "Drum & Bass",
  "SIPPY": "Dubstep",
  "SLANDER": "Melodic Bass",
  "SMOAKLAND": "Bass",
  "SODOWN": "Bass",
  "SPACE WIZARD": "Dubstep",
  "STUMPI": "Bass House",
  "SUBSONIC": "Drum & Bass",
  "SUBTRONICS": "Dubstep",
  "SULLIVAN KING": "Dubstep",
  "TAIKI NULIGHT": "UK Bass",
  "THE RESISTANCE": "Dubstep",
  "THE WIDDLER": "Dubstep",
  "TISOKI": "Dubstep",
  "TOKYO MACHINE": "Bass",
  "TRIVECTA": "Melodic Bass",
  "TRUTH": "Dubstep",
  "TYNAN": "Dubstep",
  "VAMPA": "Dubstep",
  "VIRTUAL RIOT": "Dubstep",
  "WAX MOTIF": "Bass House",
  "WHETHAN": "Bass",
  "WHALES": "Dubstep",
  "WILLIAM BLACK": "Melodic Bass",
  "WONKYWILLA": "Bass",
  "WOOLI": "Dubstep",
  "YOOKIE": "Dubstep",
  "YETEP": "Melodic Bass",
  "YVM3": "Dubstep",
  "ZEN SELEKTA": "Bass",
  "ZINGARA": "Bass",
  "ZOMBOY": "Dubstep"
};

const artistSlug = (artist) =>
  artist
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const parseLegacyLineup = (value, billing) =>
  value
    .split("|")
    .map((artist) => artist.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map((artist, index) => ({
      id: `${billing.toLowerCase()}-${artistSlug(artist)}-${index}`,
      artist,
      billing,
      genre: genreByArtist[artist] || "Bass",
      day: "",
      time: "",
      stage: "",
      notes: ""
    }));

const legacyLineup = [
  ...parseLegacyLineup(legacyMainLineup, "Main"),
  ...parseLegacyLineup(legacySupportLineup, "Support")
];
const legacyByArtist = new Map(legacyLineup.map((entry) => [entry.artist, entry]));

const lineupByDay = {
  Wednesday: `
    BARELY ALIVE | CALCIUM B2B MAD DUBZ | CASPA | CHASSI | DISTINCT MOTIVE
    | EMORFIK B2B USAYBFLOW | GARDELLA | HAIRITAGE | HERSHE | HYDRAULIX
    | IZZY VADIM | JAENGA | MILE32 | MPORT | MUERTE | NIKITA, THE WICKED
    | RIOT TEN | SMOAKLAND
  `,
  Thursday: `
    ALIENPARK | DEADCROW | DIRT MONKEY | FUNTCASE | MACHAKI | MINDSET | PHRVA
    | RSUN | RZRKT | SUPER FUTURE | ZEN SELEKTA | MEGA B2B2B2B PRE-PARTY
    | LABEL TAKEOVER
  `,
  Friday: `
    SJ | AUSTERIA | BADKLAAT | BASSTRIPPER | BEAR GRILLZ | BENDA | BORGORE
    | CANABLISS | CASEY CLUB | CRIZZLY | DION TIMMER | DIRTYSNATCHA | DOCTOR P
    | DODGE & FUSKI | DR. USHUU | DRINKURWATER | DUBSCRIBE | EXCISION (2 HOUR SET)
    | FUTURE EXIT | HOL! | INFEKT B2B SAMPLIFIRE | IVY LAB | IZADI | JANTSEN
    | JKYL & HYDE | KLIPTIC | KLO | LAZRUS | LEVITY | LIQUID STRANGER | LUMASI
    | NEUMONIC | NGHTMRE | NIMDA | OLIVERSE | PAPER SKIES | PEGBOARD NERDS
    | PONI | PROBCAUSE | RAVENSCOON | REAPER | RICHARD FINGER | RIOT | SETH DAVID
    | SHLUMP | SIGMA | SIPPY | SUBSONIC | SULLIVAN KING B2B RAY VOLPE
    | THE RESISTANCE | TWOPERCENT | TYNAN | VAMPA | VKTM | THE WIDDLER | WILEY
    | WOOLI (SUNSET SET) | XOTIX | YOOKIE | ZERO
  `,
  Saturday: `
    2DY4 | ÆON:MODE B2B BLOSSOM | ALL THE REASON | AU5 | AUDIOFREQ | BELLA RENEE
    | BIG FLORIDA | BOU | BRAINRACK | CAPOCHINO | CHOZEN | CRAZE B2B DIESELBOY
    | CRUMB PIT | CYCLOPS | DARKSIDERZ B2B MADGRRL | DELTA HEAVY | DIRTYPHONICS
    | DR. FRESCH | EFFIN | FLOSSTRADAMUS | FLUX PAVILION | GANJA WHITE NIGHT
    | GHENGAR | GLADDE PALING | GREEN MATTER | HEDEX | HEYZ | HVDES | ILLENIUM
    | IMANU | IVORY | JESSICA AUDIFFRED | JOSH TEED | KAI WACHI | LAYZ | LEOTRIX
    | LIL TEXAS | LOWCATION | MEFJUS + DAXTA MC | MOZEY | MYRIAS | MYTHM | NEOTEK
    | NOETIKA | PHASEONE | PROSECUTE | SAINT MILLER | SEVEN LIONS (SUNSET SET)
    | SLANDER | SPACE WIZARD | STONED LEVEL | SUBTRONICS B2B LEVEL UP | TISOKI
    | TRUTH | TOKYO MACHINE | WHALES | WHETHAN | WRAZ | ZINGARA | ZOMBOY
  `,
  Sunday: `
    ADVENTURE CLUB (THROWBACK SET) | ARLO | ARMNHMR | ATLIENS | AVELLO | BOOGIE T
    | CHAMPAGNE DRIP | CODD DUBZ | CRANKDAT B2B ALLEYCVT | CRYSTAL SKIES
    | DISTANT MATTER | DREAM TAKERS | EPTIC B2B LYNY | EXCISION (DETOX)
    | EXCISION B2B SPACE LACES | FINNUH | GHASTLY | GRABBITZ | HALIENE
    | HOSTAGE SITUATION | HURTBOX | KILLMATTER | KNOW GOOD | KOMPANY | KREWELLA
    | LUCI | MAD DUBZ | MODAL NODES | OG NIXIN | ONARA | PASSPORT | PRETTY SWEET
    | REMK | ROI* | RYNS | SISTO | SKILAH | SODOWN | SPORTMODE | SQISHI | STUMPI
    | TAIKI NULIGHT | TRIVECTA | USAYBFLOW | VIRTUAL RIOT | WARLORD | WAX MOTIF
    | WILLIAM BLACK | WONKYWILLA | YETEP | YVM3 | ZOEY808
  `
};

const preferenceAliases = {
  "CALCIUM B2B MAD DUBZ": ["CALCIUM", "MAD DUBZ"],
  "EMORFIK B2B USAYBFLOW": ["EMORFIK", "USAYBFLOW"],
  "RSUN": ["RUSN"],
  "INFEKT B2B SAMPLIFIRE": ["INFEKT", "SAMPLIFIRE"],
  "SULLIVAN KING B2B RAY VOLPE": ["SULLIVAN KING", "RAY VOLPE"],
  "WOOLI (SUNSET SET)": ["WOOLI"],
  "ÆON:MODE B2B BLOSSOM": ["ÆON:MODE", "BLOSSOM"],
  "CRAZE B2B DIESELBOY": ["CRAZE", "DIESELBOY"],
  "DARKSIDERZ B2B MADGRRL": ["DARKSIDERZ", "MADGRRL"],
  "MEFJUS + DAXTA MC": ["MEFJUS"],
  "SEVEN LIONS (SUNSET SET)": ["SEVEN LIONS"],
  "SUBTRONICS B2B LEVEL UP": ["SUBTRONICS", "LEVEL UP"],
  "ADVENTURE CLUB (THROWBACK SET)": ["ADVENTURE CLUB"],
  "CRANKDAT B2B ALLEYCVT": ["CRANKDAT", "ALLEYCVT"],
  "EPTIC B2B LYNY": ["EPTIC", "LYNY"],
  "EXCISION (DETOX)": ["EXCISION (DETOX SET)"],
  "SKILAH": ["SIKLAH"]
};

const stageLineups = {
  "Prehistoric Stage": `ATLIENS | AVELLO | CAPOCHINO | CRANKDAT B2B ALLEYCVT | EFFIN | EXCISION (2 HOUR SET) | EXCISION B2B SPACE LACES | FLUX PAVILION | GRABBITZ | HEYZ | HOL! | ILLENIUM | INFEKT B2B SAMPLIFIRE | JESSICA AUDIFFRED | JKYL & HYDE | KAI WACHI | KOMPANY | LEVITY | MAD DUBZ | NEOTEK | RAVENSCOON | SETH DAVID | SLANDER | SULLIVAN KING B2B RAY VOLPE | TYNAN | USAYBFLOW | ZOMBOY`,
  "Wompy Woods": `ADVENTURE CLUB (THROWBACK SET) | ALL THE REASON | ARMNHMR | BENDA | BIG FLORIDA | BOOGIE T | BRAINRACK | CRYSTAL SKIES | DION TIMMER | DREAM TAKERS | DRINKURWATER | EPTIC B2B LYNY | EXCISION (DETOX) | GANJA WHITE NIGHT | GHENGAR | HALIENE | HVDES | IVORY | KNOW GOOD | LIQUID STRANGER | NGHTMRE | OLIVERSE | PAPER SKIES | PHASEONE | RIOT | SEVEN LIONS (SUNSET SET) | SIPPY | SPACE WIZARD | SUBTRONICS B2B LEVEL UP | THE RESISTANCE | TISOKI | VIRTUAL RIOT | VKTM | WONKYWILLA | WOOLI (SUNSET SET) | YETEP | YOOKIE | ZINGARA`,
  "The Crater": `2DY4 | ALIENPARK | BADKLAAT | BARELY ALIVE | BEAR GRILLZ | BORGORE | CALCIUM B2B MAD DUBZ | CHAMPAGNE DRIP | CHASSI | CODD DUBZ | CRIZZLY | CYCLOPS | DEADCROW | DOCTOR P | DIRTYSNATCHA | DR. FRESCH | EMORFIK B2B USAYBFLOW | FLOSSTRADAMUS | FUNTCASE | IZZY VADIM | KREWELLA | LAYZ | LUCI | MACHAKI | MILE32 | MUERTE | PEGBOARD NERDS | PRETTY SWEET | PROSECUTE | RIOT TEN | RZRKT | SODOWN | STONED LEVEL | TRIVECTA | WHALES | WHETHAN | THE WIDDLER | WILLIAM BLACK`,
  "Forest Stage": `ÆON:MODE B2B BLOSSOM | ARLO | AUSTERIA | BELLA RENEE | BOU | CANABLISS | CRAZE B2B DIESELBOY | CRUMB PIT | DELTA HEAVY | DIRTYPHONICS | DISTANT MATTER | DR. USHUU | GHASTLY | HEDEX | IMANU | IVY LAB | JANTSEN | LUMASI | MEFJUS + DAXTA MC | MOZEY | PASSPORT | PROBCAUSE | RICHARD FINGER | RYNS | SHLUMP | SKILAH | STUMPI | TAIKI NULIGHT | TWOPERCENT | WAX MOTIF | WILEY | XOTIX | ZOEY808`,
  "Subsidia Stage": `SJ | AU5 | CASEY CLUB | CHOZEN | DUBSCRIBE | FINNUH | FUTURE EXIT | GREEN MATTER | HOSTAGE SITUATION | HURTBOX | IZADI | JOSH TEED | KLIPTIC | KLO | LAZRUS | LEOTRIX | LOWCATION | MODAL NODES | MYRIAS | MYTHM | NEUMONIC | NIMDA | NOETIKA | OG NIXIN | ONARA | PONI | ROI* | SAINT MILLER | SISTO | SQISHI | TOKYO MACHINE | TRUTH | VAMPA | WARLORD | WRAZ | YVM3 | ZERO`,
  "Raptor Alley": `AUDIOFREQ | BASSTRIPPER | DARKSIDERZ B2B MADGRRL | GLADDE PALING | KILLMATTER | LIL TEXAS | REAPER | REMK | SIGMA | SPORTMODE | SUBSONIC`,
  "Grove Stage": `CASPA | DIRT MONKEY | DISTINCT MOTIVE | GARDELLA | HAIRITAGE | HERSHE | HYDRAULIX | JAENGA | MINDSET | MPORT | NIKITA, THE WICKED | PHRVA | RSUN | SMOAKLAND | SUPER FUTURE | ZEN SELEKTA`
};

const stageByArtist = new Map();
Object.entries(stageLineups).forEach(([stage, artists]) => {
  artists.split("|").map((artist) => artist.trim().replace(/\s+/g, " ")).filter(Boolean)
    .forEach((artist) => stageByArtist.set(artist, stage));
});

function formatClock(value) {
  const [hoursValue, minutes] = String(value || "").slice(11, 16).split(":");
  const hours = Number(hoursValue);
  if (!Number.isInteger(hours) || !minutes) return "Time TBD";
  return `${hours % 12 || 12}:${minutes} ${hours >= 12 ? "PM" : "AM"}`;
}

// The same controller serves every event. Missing times stay missing: an
// estimated running order must never create pretend clock times or durations.
const lineup = (eventConfig?.lineup || window.LOST_LANDS_SET_TIMES || []).map((entry,index)=>{
  const festivalDate=entry.festivalDate||entry.date||'';
  const start=entry.start||(/^\d{2}:\d{2}$/.test(entry.time||'')&&festivalDate?`${festivalDate}T${entry.time}`:'');
  const end=entry.end||'';
  const [hours,minutes]=start.slice(11,16).split(':').map(Number);
  return {...entry,artist:entry.artist||entry.name||'Unnamed artist',day:entry.day||'Day TBD',festivalDate,start,end,
    stage:entry.stage||'Stage TBA',genre:entry.genre||'',billing:entry.billing||'',notes:entry.notes||'',
    time:start?`${formatClock(start)}${end?' – '+formatClock(end):' · End TBA'}`:'Time TBA',
    startMinutes:start?hours*60+minutes+(start.slice(0,10)>festivalDate?1440:0):null,posterIndex:index};
});
const timedLineup=lineup.filter(entry=>entry.start&&entry.end);
const hasTimes=lineup.some(entry=>entry.start);
const hasTimeline=timedLineup.length>0;
const lineupBlocks=(eventConfig?.lineupBlocks||[]).filter(block=>block?.id&&block.label&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(block.start||'')&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(block.end||'')&&block.end>block.start);
function blockFor(entry){return lineupBlocks.find(block=>block.id===entry.blockId);}
function blockHours(block){return `${formatClock(block.start).replace(':00','')} – ${formatClock(block.end).replace(':00','')} ${zoneLabel}`;}
const hasEstimate=lineup.some(entry=>Number.isFinite(entry.estimatedOrder));
const dayOrder = [...new Set([...lineup].sort((a,b)=>a.festivalDate.localeCompare(b.festivalDate)).map(entry=>entry.day))];
let hiddenLineupDays = new Set();
function visibleLineupDays() { return dayOrder.filter(day => !hiddenLineupDays.has(day)); }
const stageOrder = [...new Set(lineup.map((entry) => entry.stage))];
const genreOrder = [...new Set(lineup.map((entry) => entry.genre).filter(Boolean))].sort((left, right) =>
  left.localeCompare(right, undefined, { sensitivity: "base" })
);
const hasStages=stageOrder.some(stage=>stage!=='Stage TBA');
const hasGenres=genreOrder.length>0;
const timeBounds = {
  min: hasTimes?Math.min(...lineup.filter(entry=>entry.start).map(entry=>entry.startMinutes)):0,
  max: hasTimes?Math.max(...lineup.filter(entry=>entry.start).map(entry=>entry.startMinutes)):1440,
};
const runningOrderLabel=hasEstimate&&!hasTimes?'Estimated order':hasTimes?'Set time':'Lineup order';
function timeLabel(entry){const block=blockFor(entry);return entry.start?`${formatClock(entry.start)}${entry.end?' – '+formatClock(entry.end):' · End TBA'}`:block?`${block.label} · ${blockHours(block)}`:'Set time TBA';}
if(eventConfig){
  root.getElementById('page-title').textContent='Lineup';
  const dates=[eventConfig.startsAt,eventConfig.endsAt].filter(Boolean).map(formatFestivalDate);
  const hours=lineupBlocks.length&&dayOrder.length===1?blockHours({start:lineupBlocks.map(b=>b.start).sort()[0],end:lineupBlocks.map(b=>b.end).sort().at(-1)}):'';
  root.querySelector('.lineup-meta').textContent=`${[...new Set(dates)].join(' – ')} · ${hasTimes?'All times '+zoneLabel:hours||'Set times TBA'}`;
  if(hasEstimate){const note=document.createElement('p');note.className='mobile-section-note';note.textContent=eventConfig.orderNote||'Estimated running order · earlier → later. Not official set times.';root.querySelector('.app-header').after(note);}
  if(lineupBlocks.length){
    const summary=document.createElement('details');summary.className='lineup-event-info';summary.dataset.lineupTool='';
    summary.innerHTML=`<summary>Event hours & ticket details <span aria-hidden="true">⌄</span></summary><section class="lineup-blocks" aria-label="Event hours">${lineupBlocks.map(block=>`<article><strong>${escapeHtml(block.label)}</strong><span>${escapeHtml(blockHours(block))}</span>${block.ticketNote?`<small>${escapeHtml(block.ticketNote)}</small>`:''}</article>`).join('')}<p>Event hours shown. Individual set times ${hasTimes?'are shown where announced':'have not been announced'}.</p></section>`;
    root.querySelector('.app-header').after(summary);
  }
}
root.querySelector('[data-filter="times"]').hidden=!hasTimes;
root.querySelector('[data-filter="genres"]').hidden=!genreOrder.length;
root.querySelector('[data-filter="stages"]').hidden=stageOrder.every(stage=>stage==='Stage TBA');
const adaptiveStyle=document.createElement('style');
adaptiveStyle.textContent=`.set-note{font-size:12px;color:var(--muted);font-weight:400;margin:6px 0;white-space:normal}.lineup-admin-actions{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}.lineup-editor-search{width:100%;padding:12px;margin-bottom:8px}.lineup-editor-list{max-height:50dvh;overflow:auto}.lineup-editor-list button{width:100%;text-align:left;padding:12px}.lineup-editor-list small{display:block;color:var(--muted)}`;
container.append(adaptiveStyle);
adaptiveStyle.textContent+=`.lineup-admin-actions button{background:#fffef9;color:#47533d;border:1px solid #d9ddcf;border-radius:8px;min-height:36px;padding:6px 10px}.toolbar.no-extra-filters{grid-template-columns:minmax(0,1fr)}.app-header .text-button{font-size:12px}.lineup-editor-list button{color:var(--text);background:var(--panel);border:1px solid var(--line);border-radius:8px;margin:4px 0}`;
if(!hasTimes)root.querySelector('#table-view thead th:nth-child(2)').textContent=lineupBlocks.length?'Event hours':'Set time';
// Remove unavailable columns instead of leaving blank cells or duplicated TBA.
const tableHeaders=[...root.querySelectorAll('#table-view thead th')];
if(!hasTimes){tableHeaders[2].remove();root.querySelector('.col-end')?.remove();}
if(!hasStages||!hasTimes){tableHeaders[4].remove();root.querySelector('.col-stage')?.remove();}
if(!hasGenres){tableHeaders[5].remove();root.querySelector('.col-genre')?.remove();}
if(eventConfig?.source&&/^https?:\/\//.test(eventConfig.source)){
  const source=document.createElement('a');source.className='lineup-source';source.textContent='Official lineup ↗';source.href=eventConfig.source;source.target='_blank';source.rel='noopener';root.querySelector('.header-copy').append(source);
}

const currentIdsByLegacyId = new Map();
const addPreferenceAlias = (fromId, toId) => {
  const currentIds = currentIdsByLegacyId.get(fromId) || new Set();
  currentIds.add(toId);
  currentIdsByLegacyId.set(fromId, currentIds);
};
lineup.forEach((entry) => {
  addPreferenceAlias(entry.id, entry.id);
  (entry.legacyIds || []).forEach((legacyId) => addPreferenceAlias(legacyId, entry.id));
});
// An exact set ID always means that one performance. Historical artist
// aliases may fan out only when they are no longer a current set ID.
// Otherwise "set-secret-takeover" re-selects every slot on each reload.
const canonicalFavoriteIds = new Set(lineup.map((entry) => entry.id));
const currentFavoriteIds = (id) => canonicalFavoriteIds.has(id) ? [id] : [...(currentIdsByLegacyId.get(id) || [id])];

const els = {
  accountButton: root.getElementById("account-button"),
  accountContent: root.getElementById("account-content"),
  accountDialog: root.getElementById("account-dialog"),
  accountDialogClose: root.getElementById("account-dialog-close"),
  accountDialogCopy: root.getElementById("account-dialog-copy"),
  accountDialogTitle: root.getElementById("account-dialog-title"),
  clearFiltersButton: root.getElementById("clear-filters-button"),
  favoriteCount: root.getElementById("favorite-count"),
  favoritesFilterButton: root.getElementById("favorites-filter-button"),
  filterPopovers: [...root.querySelectorAll(".filter-popover")],
  filterToggle: root.getElementById("filter-toggle"),
  filterCount: root.getElementById("filter-count"),
  filterFields: root.getElementById("filter-fields"),
  popularitySort: root.getElementById("popularity-sort"),
  heatViewButton: root.getElementById("heat-view-button"),
  heatView: root.getElementById("heat-view"),
  heatContent: root.getElementById("heat-content"),
  heatScale: root.getElementById("heat-scale"),
  posterContent: root.getElementById("poster-content"),
  posterView: root.getElementById("poster-view"),
  posterViewButton: root.getElementById("poster-view-button"),
  resultCount: root.getElementById("result-count"),
  saveFavoritesButton: root.getElementById("save-favorites-button"),
  search: root.getElementById("search"),
  shareButton: root.getElementById("share-button"),
  tableBody: root.getElementById("table-body"),
  tableView: root.getElementById("table-view"),
  tableViewButton: root.getElementById("table-view-button"),
  timeMax: root.getElementById("time-max"),
  timeMaxText: root.getElementById("time-max-text"),
  timeMin: root.getElementById("time-min"),
  timeMinText: root.getElementById("time-min-text"),
  timeRangeFill: root.getElementById("time-range-fill"),
};

const validFavoriteIds = new Set(lineup.map((entry) => entry.id));
const lineupById = new Map(lineup.map((entry) => [entry.id, entry]));
const mobileViewQuery = window.matchMedia("(max-width: 760px)");
const rallyManagedFavorites = Boolean(integration) || window.parent !== window && new URLSearchParams(window.location.search).get("rally") === "1";
const tableColumnCount=3+Number(hasTimes)+Number(hasStages&&hasTimes)+Number(hasGenres)+Number(rallyManagedFavorites);
surface.classList.toggle("rally-mode", rallyManagedFavorites);
let favorites = new Set();
let unavailableFavoriteIds=[];
let lineupInterests = {};
let currentRallyMember = null;
let cloudAccount = null;
let accountSession, accountRevision = 0;
let accountError = "";
let cloudSaveTimer = null;
let anonymousHintShown = false;
let activeView = "table";
let mostLiked = false;
let sortMode = 'time';
let groupStateLoaded = false;
let favoritesOnly = false;
let crewLikesOnly = false;
let viewingSharedFavorites = false;
let selectedDays = new Set();
let selectedStages = new Set();
let selectedGenres = new Set();
let timeMin = timeBounds.min;
let timeMax = timeBounds.max;

function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getCanonicalUrl() {
  if (integration) return integration.shareUrl;
  const cleanPath = window.location.pathname.replace(/\/index\.html$/, "/");
  return `${window.location.origin}${cleanPath}`;
}

function setCanonicalUrl() {
  const canonical = root.querySelector('link[rel="canonical"]');
  if (canonical) canonical.href = getCanonicalUrl();
}

function getHashParams() {
  if (integration) return new URLSearchParams(integration.params);
  const hash = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  return new URLSearchParams(hash);
}

function getIncomingParams() {
  const hashParams = getHashParams();
  if ([...hashParams.keys()].length) return hashParams;
  return new URLSearchParams(window.location.search);
}

function encodeSharedFavorites() {
  const bytes = new Uint8Array(Math.ceil(lineup.length / 8));
  favorites.forEach((id) => {
    const index = lineupById.get(id)?.posterIndex;
    if (Number.isInteger(index)) bytes[Math.floor(index / 8)] |= 1 << (index % 8);
  });

  const binary = [...bytes].map((byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeSharedFavorites(value) {
  if (!value) return [];

  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = atob(padded);
    const ids = [];

    [...binary].forEach((character, byteIndex) => {
      const byte = character.charCodeAt(0);
      for (let bit = 0; bit < 8; bit += 1) {
        const index = byteIndex * 8 + bit;
        if ((byte & (1 << bit)) && lineup[index]) ids.push(lineup[index].id);
      }
    });

    return ids;
  } catch (error) {
    return value
      .split(".")
      .map((token) => Number.parseInt(token, 36))
      .filter((index) => Number.isInteger(index) && lineup[index])
      .map((index) => lineup[index].id);
  }
}

function decodeLegacyFavorites(value) {
  if (!value) return [];

  return value
    .split(",")
    .flatMap((id) => currentFavoriteIds(id.trim()))
    .filter((id) => validFavoriteIds.has(id));
}

function readStateFromUrl() {
  const params = getIncomingParams();
  els.search.value = params.get("q") || "";
  const type = params.get("type") || params.get("billing") || "all";
  favoritesOnly = params.get("fav") === "1" || type === "favorites";
  crewLikesOnly = rallyManagedFavorites && params.get('likes')==='crew';
  if(crewLikesOnly)favoritesOnly=false;
  selectedDays = new Set((params.get("days") || params.get("day") || "").split(",").filter((value) => dayOrder.includes(value)));
  selectedStages = new Set((params.get("stages") || params.get("stage") || "").split(",").filter((value) => stageOrder.includes(value)));
  selectedGenres = new Set((params.get("genres") || params.get("genre") || "").split(",").filter((value) => genreOrder.includes(value)));
  const incomingMin = params.has('start')?Number(params.get("start")):NaN;
  const incomingMax = params.has('end')?Number(params.get("end")):NaN;
  timeMin = Number.isFinite(incomingMin) && incomingMin >= timeBounds.min && incomingMin <= timeBounds.max ? incomingMin : timeBounds.min;
  timeMax = Number.isFinite(incomingMax) && incomingMax >= timeBounds.min && incomingMax <= timeBounds.max ? incomingMax : timeBounds.max;
  if (timeMin > timeMax) {
    timeMin = timeBounds.min;
    timeMax = timeBounds.max;
  }
  activeView = params.get('view') === 'poster' ? 'poster' : params.get('view') === 'board' ? 'board' : 'table';
  if (rallyManagedFavorites && params.get("view") === "heat") activeView = "heat";
  if (hasTimeline && params.get('view') === 'timeline') activeView = 'timeline';
  mostLiked = rallyManagedFavorites && params.get("sort") === "popular";
  sortMode = mostLiked ? 'popular' : params.get('sort') === 'artist' ? 'artist' : 'time';

  const hasSharedFavorites = params.has("f") || params.has("favorites");
  const sharedFavorites = [
    ...decodeSharedFavorites(params.get("f")),
    ...decodeLegacyFavorites(params.get("favorites"))
  ];

  viewingSharedFavorites = hasSharedFavorites;

  if (hasSharedFavorites) {
    favorites = new Set(sharedFavorites);
  }
}

function writeStateToUrl() {
  const params = new URLSearchParams();
  if (els.search.value.trim()) params.set("q", els.search.value.trim());
  if (selectedDays.size) params.set("days", [...selectedDays].join(","));
  if (selectedStages.size) params.set("stages", [...selectedStages].join(","));
  if (selectedGenres.size) params.set("genres", [...selectedGenres].join(","));
  if (timeMin !== timeBounds.min || timeMax !== timeBounds.max) {
    params.set("start", String(timeMin));
    params.set("end", String(timeMax));
  }
  if (activeView !== "table") params.set("view", activeView);
  if (sortMode !== 'time') params.set("sort", sortMode);
  if (favoritesOnly) params.set("fav", "1");
  if (crewLikesOnly) params.set('likes','crew');
  if (integration) { integration.params=params.toString(); integration.onParams(params); return; }
  const next = `${window.location.pathname}${rallyManagedFavorites ? "?rally=1" : ""}${params.toString() ? `#${params}` : ""}`;
  window.history.replaceState({}, "", next);
}

function getFilteredLineup() {
  const query = normalizeText(els.search.value.trim());

  const filtered = lineup.filter((entry) => {
    if (hiddenLineupDays.has(entry.day)) return false;
    const matchesQuery =
      !query ||
      normalizeText(`${entry.artist} ${entry.day} ${entry.stage} ${entry.billing} ${entry.genre} ${entry.time} ${entry.notes}`).includes(query);
    const matchesDay = !selectedDays.size || selectedDays.has(entry.day);
    const matchesGenre = !selectedGenres.size || selectedGenres.has(entry.genre);
    const matchesStage = !selectedStages.size || selectedStages.has(entry.stage);
    const matchesTime = !entry.start ? timeMin===timeBounds.min&&timeMax===timeBounds.max : entry.startMinutes >= timeMin && entry.startMinutes <= timeMax;
    const matchesFavorite = crewLikesOnly ? groupPeople(entry.id).length>0 : !favoritesOnly || favorites.has(entry.id);

    return matchesQuery && matchesDay && matchesGenre && matchesStage && matchesTime && matchesFavorite;
  });

  return filtered.sort(compareSets);
}

function groupPeople(id) {
  const people = Array.isArray(lineupInterests[id]) ? lineupInterests[id] : [];
  return people.filter((person, index) => person?.id && people.findIndex((other) => other?.id === person.id) === index);
}

function compareSets(left, right) {
  return (mostLiked ? groupPeople(right.id).length - groupPeople(left.id).length : sortMode === 'artist' ? left.artist.localeCompare(right.artist) : 0)
    || dayOrder.indexOf(left.day)-dayOrder.indexOf(right.day)
    || (left.start&&right.start?left.start.localeCompare(right.start):left.start?-1:right.start?1:0)
    || (left.estimatedOrder??left.posterIndex)-(right.estimatedOrder??right.posterIndex)
    || left.posterIndex-right.posterIndex;
}

function artistPreviewButton(entry) {
  return `<button type="button" class="artist-name-button" data-artist-id="${escapeHtml(entry.id)}" aria-label="Preview ${escapeHtml(entry.artist)}">${escapeHtml(entry.artist)}</button>`;
}
function renderHeatMap(entries) {
  const maximum = Math.max(0, ...lineup.filter(entry=>!hiddenLineupDays.has(entry.day)).map((entry) => groupPeople(entry.id).length));
  els.heatScale.textContent = maximum ? `0–${maximum} interested · stronger shading = more interest` : "No group favorites yet · star a set to get started";
  if (!groupStateLoaded || !entries.length) {
    els.heatContent.innerHTML = `<div class="empty-state">${!groupStateLoaded ? "Loading your crew’s favorites…" : dinoEmpty}</div>`;
    return;
  }
  const days = dayOrder.filter((day) => entries.some((entry) => entry.day === day));
  const stages = stageOrder.filter(stage => entries.some(entry => entry.stage === stage));
  els.heatContent.innerHTML = `<div class="interest-matrix" role="table" aria-label="Set interest by stage and festival day" style="--matrix-days:${days.length}">
    <div class="matrix-row matrix-header" role="row"><div class="matrix-corner" role="columnheader">Stage / Day</div>${days.map(day => {
      const sets=entries.filter(entry=>entry.day===day);
      return `<div class="matrix-day" role="columnheader"><strong>${escapeHtml(day)}</strong><span>${escapeHtml(formatFestivalDate(sets[0].festivalDate))} · ${sets.length} sets</span></div>`;
    }).join('')}</div>
    ${stages.map(stage => `<div class="matrix-row" role="row"><div class="matrix-stage" role="rowheader" style="--stage-color:${boardStageColor(stage)}"><i aria-hidden="true"></i><strong>${escapeHtml(stage)}</strong></div>${days.map(day=>{
      const sets=entries.filter(entry=>entry.day===day&&entry.stage===stage).sort(compareSets);
      return `<div class="matrix-cell" role="cell" aria-label="${escapeHtml(day)} · ${escapeHtml(stage)}">${sets.length?sets.map(entry=>boardSetCard(entry,{maximum,heat:true})).join(''):'<p class="matrix-empty">No matching sets</p>'}</div>`;
    }).join('')}</div>`).join('')}
  </div>`;
}

function boardDayHeader(day, sets) {
  return `<header class="day-column-header"><div><strong>${escapeHtml(day)}</strong><small>${escapeHtml(formatFestivalDate(sets[0].festivalDate))}</small></div><span class="day-set-count">${sets.length} sets</span></header>`;
}

function boardStageColor(stage) {
  const colors = ['#258579','#c56933','#7864b5','#b45376','#467bbc','#7f873b','#995636'];
  return colors[stageOrder.indexOf(stage) % colors.length] || colors[0];
}

function boardSetCard(entry, {maximum = 0, heat = false} = {}) {
  const people = groupPeople(entry.id), count = people.length, saved = favorites.has(entry.id);
  const ratio = maximum ? count / maximum : 0;
  const overnight = entry.start.slice(0,10) > entry.festivalDate ? 'After midnight' : entry.end.slice(0,10) > entry.start.slice(0,10) ? 'Ends next day' : '';
  return `<article class="board-set${heat ? ' board-set-heat' : ''}" style="--stage-color:${boardStageColor(entry.stage)};--heat-tint:${Math.round(ratio*12)}%;--heat-strength:${Math.round(ratio*100)}%">
    <div class="board-set-heading"><div class="board-set-copy">
      <p class="board-set-time">${escapeHtml(timeLabel(entry))}</p>
      <h3>${artistPreviewButton(entry)}</h3>
      ${entry.notes?`<p class="set-note">${escapeHtml(entry.notes)}</p>`:''}
    </div><button class="favorite-button${saved ? ' is-active' : ''}" type="button" data-favorite-id="${escapeHtml(entry.id)}" aria-pressed="${saved}" aria-label="${saved ? 'Remove' : 'Add'} ${escapeHtml(entry.artist)} favorite">★</button></div>
    ${overnight ? `<span class="board-set-overnight">${overnight}</span>` : ''}
    ${rallyManagedFavorites ? `<div class="board-set-crew">${count ? `<details><summary><span class="board-avatars" aria-hidden="true">${people.slice(0,3).map(person=>`<i>${escapeHtml(person.initials || person.name.slice(0,1))}</i>`).join('')}</span><span><strong>${count}</strong> interested</span><span class="board-expand" aria-hidden="true">⌄</span></summary><p>${people.map(person=>escapeHtml(person.name)).join(' · ')}</p></details>` : `<span class="board-no-picks">${groupStateLoaded ? 'No crew favorites yet' : 'Loading crew favorites…'}</span>`}
    ${heat ? `<div class="board-heat-meter" role="img" aria-label="${count} interested; most popular set has ${maximum}"><i></i></div>` : ''}</div>` : ''}
  </article>`;
}

function renderDayBoard(entries) {
  if (!entries.length) {
    els.posterContent.innerHTML = `<div class="empty-state">${dinoEmpty}</div>`;
    return;
  }

  els.posterContent.innerHTML = dayOrder
    .filter((day) => entries.some((entry) => entry.day === day))
    .map((day) => {
      const dayEntries = entries.filter((entry) => entry.day === day);
      const stages = stageOrder.filter((stage) => dayEntries.some((entry) => entry.stage === stage));
      const stageGroups = stages.map((stage) => {
        const stageEntries = dayEntries
          .filter((entry) => entry.stage === stage)
          .sort(compareSets);
        const color = boardStageColor(stage);
        const cards = stageEntries.map(entry => boardSetCard(entry)).join('');
        return `
          <section class="stage-group" style="--stage-color:${color}">
            <header class="stage-group-header"><span>${escapeHtml(stage)}</span><span>${stageEntries.length} set${stageEntries.length === 1 ? "" : "s"}</span></header>
            <div class="day-set-list">${cards}</div>
          </section>
        `;
      }).join("");
      return `
        <section class="day-column">
          ${boardDayHeader(day, dayEntries)}
          <div class="day-column-body">${stageGroups}</div>
        </section>
      `;
    })
    .join("");
}

function easternNow() {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:eventZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(part=>[part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
let forcedReview=false;
function reviewMode(){return forcedReview || !hasTimeline || easternNow() >= timedLineup.reduce((latest,set)=>set.end>latest?set.end:latest,'');}
// Completion uses the full day, not the currently filtered sets, and includes
// sets ending after midnight. A user's expansion choice survives re-renders.
const pastDayExpanded = new Map();
function completedFestivalDay(date, now = easternNow()) {
  const sets = lineup.filter(set => set.festivalDate === date);
  return sets.length > 0 && sets.every(set => set.start && set.end && set.end <= now);
}
function scheduleDayLabel(entry, count) {
  return `${escapeHtml(entry.day)} · ${escapeHtml(formatFestivalDate(entry.festivalDate))} · ${count} set${count === 1 ? '' : 's'}`;
}
function scheduleDaySummary(entry, count) {
  return `<summary data-past-day-toggle="${escapeHtml(entry.festivalDate)}"><span>${scheduleDayLabel(entry,count)}</span><small class="past-day-status">Completed</small><span class="past-day-chevron" aria-hidden="true">⌄</span></summary>`;
}
function updatePastDayDisclosures(now = easternNow(), reviewing = reviewMode()) {
  root.querySelectorAll('[data-schedule-day]').forEach(node => {
    const date = node.dataset.scheduleDay;
    const completed = !reviewing && completedFestivalDay(date,now);
    const expanded = !completed || pastDayExpanded.get(date) === true;
    node.classList.toggle('is-completed',completed);
    if (node.tagName === 'DETAILS') {
      node.open = expanded;
      const summary = node.querySelector(':scope > summary');
      summary.hidden = !completed && !node.classList.contains('timeline-day');
      summary.setAttribute('aria-expanded',String(expanded));
      summary.querySelector('.past-day-status').hidden = !completed;
      summary.querySelector('.past-day-chevron').hidden = !completed;
    } else {
      node.querySelector('.day-label').hidden = completed;
      const button = node.querySelector('[data-past-day-toggle]');
      button.hidden = !completed;
      button.setAttribute('aria-expanded',String(expanded));
      els.tableBody.querySelectorAll('[data-festival-date]').forEach(row => {
        if (row.dataset.festivalDate === date) row.hidden = !expanded;
      });
    }
  });
}
function handlePastDayClick(event) {
  const trigger = event.target.closest('[data-past-day-toggle]');
  if (!trigger) return;
  event.preventDefault();
  const date = trigger.dataset.pastDayToggle;
  if (reviewMode() || !completedFestivalDay(date)) return;
  pastDayExpanded.set(date,trigger.getAttribute('aria-expanded') !== 'true');
  updateScheduleProgress();
}
function updateScheduleProgress() {
  const now=easternNow(), reviewing=reviewMode();
  updatePastDayDisclosures(now,reviewing);
  if (reviewing) {
    root.querySelectorAll('[data-set-start]').forEach(node=>node.classList.remove('set-ended','set-live'));
    root.querySelectorAll('.schedule-now').forEach(node=>node.remove());
    root.querySelectorAll('.timeline-now').forEach(node=>{node.hidden=true;});
    return;
  }
  root.querySelectorAll('[data-set-start]').forEach(node=>{
    if(!node.dataset.setStart||!node.dataset.setEnd)return;
    node.classList.toggle('set-ended',node.dataset.setEnd<=now&&!completedFestivalDay(node.dataset.festivalDate,now));
    node.classList.toggle('set-live',node.dataset.setStart<=now&&node.dataset.setEnd>now);
  });
  root.querySelectorAll('.schedule-now').forEach(node=>node.remove());
  if(activeView==='table'&&sortMode==='time'){
    const parent=mobileViewQuery.matches?root.getElementById('mobile-schedule'):els.tableBody;
      const rows=[...parent.querySelectorAll('[data-set-start]')].filter(node=>node.dataset.setStart&&node.dataset.setEnd&&!completedFestivalDay(node.dataset.festivalDate,now));
    // Use the festival-day window, including its after-midnight sets.
    const dates=[...new Set(rows.map(node=>node.dataset.festivalDate))];
    const relevant=dates.some(date=>now>=date+'T00:00'&&now<new Date(Date.parse(date+'T00:00Z')+28*3600000).toISOString().slice(0,16));
    if(rows.length&&relevant){
      const marker=document.createElement(mobileViewQuery.matches?'div':'tr');marker.className='schedule-now';
      const label=`Now · ${formatClock(now)} ${zoneLabel} · ended set times are muted`;
      marker.innerHTML=mobileViewQuery.matches?`<span>${label}</span>`:`<td colspan="${tableColumnCount}">${label}</td>`;
      const next=rows.find(node=>node.dataset.setEnd>now);
      if(next)next.before(marker);else parent.append(marker);
    }
  }
  root.querySelectorAll('.timeline-now').forEach(node=>{
    const minute=Date.parse(now+'Z')/60000,start=Number(node.dataset.start),end=Number(node.dataset.end);
    node.hidden=minute<start||minute>end;node.style.left=((minute-start)*4)+'px';node.title=`Now · ${formatClock(now)} ${zoneLabel}`;
  });
}
function renderTable(entries) {
  if (!entries.length) {
    els.tableBody.innerHTML = `
      <tr>
        <td class="empty-state" colspan="${tableColumnCount}">${dinoEmpty}</td>
      </tr>
    `;
    return;
  }

  let renderedDay = "", renderedStage = "";
  els.tableBody.innerHTML = entries
    .map((entry) => {
      const dayEntries = entries.filter((candidate) => candidate.day === entry.day);
      const dayDivider = sortMode !== 'time' || renderedDay === entry.day ? "" : `
        <tr class="day-divider" data-schedule-day="${escapeHtml(entry.festivalDate)}"><td colspan="${tableColumnCount}"><span class="day-label">${scheduleDayLabel(entry,dayEntries.length)}</span><button type="button" class="past-day-toggle" data-past-day-toggle="${escapeHtml(entry.festivalDate)}" aria-expanded="false" hidden><span>${scheduleDayLabel(entry,dayEntries.length)}</span><small class="past-day-status">Completed</small><span class="past-day-chevron" aria-hidden="true">⌄</span></button></td></tr>
      `;
      renderedDay = entry.day;
      const groupKey=entry.day+':'+entry.stage+':'+(entry.blockId||'');
      const stageDivider=!hasTimes&&hasStages&&sortMode==='time'&&renderedStage!==groupKey?`<tr class="stage-divider" data-festival-date="${escapeHtml(entry.festivalDate)}"><th colspan="${tableColumnCount}" scope="rowgroup">${escapeHtml(entry.stage)}</th></tr>`:'';
      renderedStage=groupKey;
      return `${dayDivider}${stageDivider}
        <tr data-set-start="${entry.start}" data-set-end="${entry.end}" data-festival-date="${entry.festivalDate}">
          <td>
            <button
              class="favorite-button ${favorites.has(entry.id) ? "is-active" : ""}"
              type="button"
              data-favorite-id="${entry.id}"
              aria-pressed="${favorites.has(entry.id)}"
              aria-label="${favorites.has(entry.id) ? "Remove" : "Add"} ${escapeHtml(entry.artist)} favorite"
            >★</button>
          </td>
          <td class="time-cell"><span class="schedule-time">${escapeHtml(entry.start?formatClock(entry.start):blockFor(entry)?blockHours(blockFor(entry)).replace(' '+zoneLabel,''):'Set time TBA')}</span>${!entry.start&&blockFor(entry)?`<small class="block-time-label">${escapeHtml(blockFor(entry).label)}</small>`:''}</td>
          ${hasTimes?`<td class="time-cell"><span class="schedule-time">${escapeHtml(formatClock(entry.end))}</span></td>`:''}
          <td class="artist-cell" title="${escapeHtml(entry.artist)}">${artistPreviewButton(entry)}${!hasTimes&&hasStages&&sortMode!=='time'?`<small class="block-time-label">${escapeHtml(entry.stage)}</small>`:''}${entry.notes?`<p class="set-note">${escapeHtml(entry.notes)}</p>`:''}${mostLiked ? `<small class="rank-day">${escapeHtml(entry.day.slice(0, 3))} · ${escapeHtml(formatFestivalDate(entry.festivalDate))}</small>` : ""}</td>
          ${hasStages&&hasTimes?`<td class="stage-cell">${escapeHtml(entry.stage)}</td>`:''}
          ${hasGenres?`<td class="genre-cell genre-column">${escapeHtml(entry.genre)}</td>`:''}
          <td class="rally-only">${renderInterest(entry.id)}</td>
        </tr>
      `;
    })
    .join("");
}

function formatFestivalDate(value) {
  const [, month, day] = String(value || "").split("-").map(Number);
  if (!month || !day) return "Date TBD";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(Number(String(value).slice(0,4)), month - 1, day));
}

function renderInterest(artistId) {
  const people = groupPeople(artistId);
  if (!people.length) return `<span class="interest-empty">—</span>`;
  return `<div class="interest-list"><span class="group-count" title="${people.length} crew members interested">${people.length}</span>${people.map((person) => {
    const allowedColors = new Set(["coral", "sky", "purple", "yellow", "green", "pink", "blue", "orange"]);
    const color = allowedColors.has(person.color) ? person.color : "purple";
    return `<span class="interest-person" title="${escapeHtml(person.name)}"><i class="${color}">${escapeHtml(person.initials)}</i><span>${escapeHtml(person.name)}</span></span>`;
  }).join("")}</div>`;
}

function updateCurrentMemberInterest(artistId) {
  if (!rallyManagedFavorites || !currentRallyMember) return;
  const people = Array.isArray(lineupInterests[artistId]) ? lineupInterests[artistId] : [];
  const withoutCurrent = people.filter((person) => person.id !== currentRallyMember.id);
  if (favorites.has(artistId)) withoutCurrent.push(currentRallyMember);
  if (withoutCurrent.length) lineupInterests[artistId] = withoutCurrent;
  else delete lineupInterests[artistId];
}

function updateViewButtons() {
  root.getElementById('lineup-poster').hidden=activeView!=='poster';
  const posterButton=root.getElementById('lineup-poster-button');
  posterButton.classList.toggle('is-active',activeView==='poster');
  posterButton.setAttribute('aria-pressed',String(activeView==='poster'));
  root.getElementById('timeline-view').hidden=activeView!=='timeline';
  root.getElementById('timeline-view-button').classList.toggle('is-active',activeView==='timeline');
  root.getElementById('timeline-view-button').setAttribute('aria-pressed',String(activeView==='timeline'));
  const isBoard = activeView === "board";
  els.posterView.hidden = !isBoard;
  els.tableView.hidden = activeView !== "table";
  els.heatView.hidden = activeView !== "heat";
  els.heatViewButton.classList.toggle("is-active", activeView === "heat");
  els.popularitySort.hidden = ['poster','timeline'].includes(activeView);
  els.popularitySort.textContent = `Sort: ${{time:runningOrderLabel,popular:'Most liked',artist:'Artist A–Z'}[sortMode]} ↓`;
  els.posterViewButton.classList.toggle("is-active", isBoard);
  els.tableViewButton.classList.toggle("is-active", activeView === "table");
  [els.tableViewButton, els.posterViewButton, els.heatViewButton].forEach((button) => button.setAttribute("aria-pressed", String(button.classList.contains("is-active"))));
  els.favoritesFilterButton.setAttribute("aria-pressed", String(favoritesOnly));
  root.querySelectorAll('[data-likes-filter]').forEach(button=>{const selected=button.dataset.likesFilter===(crewLikesOnly?'crew':favoritesOnly?'mine':'all');button.classList.toggle('is-active',selected);button.setAttribute('aria-pressed',String(selected));});
  const likesSelect=root.getElementById('lineup-likes-select');
  if(likesSelect){likesSelect.value=crewLikesOnly?'crew':favoritesOnly?'mine':'all';likesPicker?.sync();}
  const timingNote=root.getElementById('lineup-timing-note');if(timingNote){timingNote.hidden=lineup.every(entry=>entry.start);timingNote.textContent=hasTimes?'Some set times TBA':'Individual sets TBA';}
  els.saveFavoritesButton.hidden = !viewingSharedFavorites || favorites.size === 0;
  const mobile = mobileViewQuery.matches;
  root.getElementById('mobile-schedule').hidden = !mobile || ['timeline','poster'].includes(activeView);
  if (mobile) { els.posterView.hidden = true; els.tableView.hidden = true; els.heatView.hidden = true; }
  els.posterViewButton.textContent = mobile ? 'Stages' : 'Day board';
  els.heatViewButton.textContent = 'Heat map';
  if (!rallyManagedFavorites) {
    els.accountButton.hidden = false;
    els.accountButton.classList.toggle("is-signed-in", Boolean(cloudAccount));
    if (accountSession === undefined || (accountSession && !cloudAccount)) {
      els.accountButton.disabled = !(accountSession && accountError);
      els.accountButton.textContent = accountError || "Favorites";
      return;
    }
    els.accountButton.disabled = false;
    els.accountButton.textContent = cloudAccount ? `${cloudAccount.name} · Synced` : "Sign in to sync";
  }
}

function render() {
  selectedDays = new Set([...selectedDays].filter(day=>!hiddenLineupDays.has(day)));
  root.querySelector('[data-filter="days"]').hidden=visibleLineupDays().length<=1;
  if (mobileViewQuery.matches) {
    if (activeView!=='poster' && selectedDays.size !== 1) selectedDays = new Set([[...selectedDays][0] || defaultMobileDay()]);
    renderMobileDays();
  }
  const entries = getFilteredLineup();
  if(activeView==='poster')discovery?.renderPoster(entries,{crew:crewLikesOnly});
  discovery?.updateArtist();
  if(activeView==='timeline')renderTimeline(entries);
  const available = lineup.filter(entry=>!hiddenLineupDays.has(entry.day));
  const favoriteTotal = available.filter(entry=>favorites.has(entry.id)).length;
  els.resultCount.textContent = entries.length === available.length ? `${available.length} sets` : `${entries.length} of ${available.length} sets`;
  root.getElementById('apply-filters').textContent=`Show ${entries.length} sets`;
  els.favoriteCount.textContent = String(favoriteTotal);
  els.favoritesFilterButton.setAttribute("aria-label", `Show favorites only (${favoriteTotal} saved)`);
  if (mobileViewQuery.matches) renderMobileSchedule(entries);
  else {
    renderDayBoard(entries);
    renderTable(entries);
    if (rallyManagedFavorites) renderHeatMap(entries);
  }
  updateFilterControls();
  updateViewButtons();
  root.querySelectorAll('.timeline-scroll[data-initial-scroll]').forEach(el=>{el.scrollLeft=Number(el.dataset.initialScroll);delete el.dataset.initialScroll;});
  writeStateToUrl();
  updateScheduleProgress();
}

function defaultMobileDay() {
  const now=easternNow();
  const playing=lineup.find(entry=>entry.start<=now&&entry.end>now&&!hiddenLineupDays.has(entry.day));
  if(playing)return playing.day;
  const today = now.slice(0,10);
  return lineup.find(entry => entry.festivalDate === today && !hiddenLineupDays.has(entry.day))?.day || visibleLineupDays()[0];
}
function renderMobileDays() {
  const days = root.getElementById('mobile-days');
  days.hidden=visibleLineupDays().length<=1;
  const focused = days.contains(root.activeElement) ? root.activeElement?.dataset.day : null;
  const allDays=activeView==='poster'&&visibleLineupDays().length>1;
  days.style.setProperty('--day-count', String(visibleLineupDays().length+Number(allDays)));
  const html = (allDays?`<button type="button" data-day="__all__" aria-pressed="${!selectedDays.size}"><span>All</span><strong>days</strong></button>`:'')+visibleLineupDays().map(day => {
    const date = lineup.find(entry => entry.day === day)?.festivalDate;
    return `<button type="button" data-day="${escapeHtml(day)}" aria-pressed="${selectedDays.has(day)}"><span>${escapeHtml(day.slice(0,3))}</span><strong>${date ? Number(date.slice(-2)) : '—'}</strong></button>`;
  }).join('');
  if (days.innerHTML !== html) { days.innerHTML = html; if(focused) days.querySelector(`[data-day="${focused}"]`)?.focus({preventScroll:true}); }
}
function placeMobileFilters() {
  els.filterToggle.hidden=false;
  root.querySelector('.toolbar').classList.remove('no-extra-filters');
  root.getElementById('mobile-filter-slot').append(els.filterFields);
  closeFilterPopovers();
}
function openMobileFilters() {
  likesPicker?.close();placeMobileFilters();selectControlsTab('filters');
  root.getElementById('filters-dialog').showModal();
  els.filterToggle.setAttribute('aria-expanded','true');
  root.getElementById('close-filters').focus({preventScroll:true});
}
function selectControlsTab(name, focus=false) {
  root.querySelectorAll('[data-controls-tab]').forEach(button=>{const active=button.dataset.controlsTab===name;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;if(active&&focus)button.focus({preventScroll:true});});
  root.getElementById('lineup-controls-filters').hidden=name!=='filters';
  root.getElementById('lineup-tools').hidden=name!=='tools';
  root.querySelector('#filters-dialog footer').hidden=name!=='filters';
}
function mobileSetCard(entry, maximum = 0, rank = 0, heat = false) {
  const people = groupPeople(entry.id), count = people.length;
  const colors = ['#258579','#c56933','#7864b5','#b45376','#467bbc','#7f873b','#995636'];
  const stageColor = colors[stageOrder.indexOf(entry.stage) % colors.length] || colors[0];
  const overnight = entry.start.slice(0,10) > entry.festivalDate ? 'After midnight' : entry.end.slice(0,10) > entry.start.slice(0,10) ? 'Ends next day' : '';
  return `<article data-set-start="${entry.start}" data-set-end="${entry.end}" data-festival-date="${entry.festivalDate}" class="set-card${favorites.has(entry.id) ? ' is-favorite' : ''}${heat ? ' set-card-heat' : ''}" style="--stage-color:${stageColor};--heat-tint:${maximum ? Math.round(count/maximum*12) : 0}%">
    <div class="set-card-main"><div class="set-card-copy">
      <div class="set-meta"><p class="set-time">${rank ? `<span class="set-rank">${rank}</span>` : ''}${escapeHtml(timeLabel(entry))}</p>${entry.stage==='Stage TBA'?'':`<span class="set-stage"><i aria-hidden="true"></i>${escapeHtml(entry.stage)}</span>`}</div>
      <h3>${artistPreviewButton(entry)}</h3>
      ${entry.notes?`<p class="set-note">${escapeHtml(entry.notes)}</p>`:''}
      ${overnight ? `<small class="set-overnight">${overnight}</small>` : ''}
    </div><button class="favorite-button${favorites.has(entry.id) ? ' is-active' : ''}" type="button" data-favorite-id="${escapeHtml(entry.id)}" aria-pressed="${favorites.has(entry.id)}" aria-label="${favorites.has(entry.id)?'Remove':'Add'} ${escapeHtml(entry.artist)} favorite">★</button></div>
    ${rallyManagedFavorites ? `<div class="set-crew">${count ? `<details><summary><span class="set-avatars" aria-hidden="true">${people.slice(0,3).map(person=>`<i>${escapeHtml(person.initials || person.name.slice(0,1))}</i>`).join('')}</span><span>${count} ${count===1?'person':'people'} interested</span><span class="crew-expand">⌄</span></summary><p>${people.map(person=>escapeHtml(person.name)).join(' · ')}</p></details>` : '<span class="set-no-interest">No crew favorites yet</span>'}${maximum ? `<div class="interest-meter" aria-label="${count} interested; most popular set has ${maximum}"><i style="width:${Math.round(count/maximum*100)}%"></i></div>` : ''}</div>` : ''}
  </article>`;
}
function renderTimeline(entries) {
  entries=entries.filter(entry=>entry.start&&entry.end);
  const container=root.getElementById('timeline-view');
  const scrolls=new Map([...container.querySelectorAll('.timeline-scroll')].map(el=>[el.dataset.window,el.scrollLeft]));
  const minutes=value=>Date.parse(value+'Z')/60000;
  container.innerHTML=dayOrder.filter(day=>entries.some(entry=>entry.day===day)).map(day=>{
    const sets=entries.filter(entry=>entry.day===day);
    const start=Math.floor(Math.min(...sets.map(e=>minutes(e.start)))/30)*30;
    const end=Math.ceil(Math.max(...sets.map(e=>minutes(e.end)))/30)*30;
    const scale=4,width=(end-start)*scale;
    const ticks=[];for(let t=start;t<=end;t+=30)ticks.push(`<span style="left:${(t-start)*scale}px">${escapeHtml(formatClock(new Date(t*60000).toISOString().slice(0,16)))}</span>`);
return `<details class="timeline-day schedule-day" data-schedule-day="${escapeHtml(sets[0].festivalDate)}" open>${scheduleDaySummary(sets[0],sets.length)}<div class="timeline-scroll" tabindex="0" aria-label="${escapeHtml(day)} set times. Scroll horizontally to explore."><div class="timeline-track" style="width:${width+100}px"><div class="timeline-now" data-start="${start}" data-end="${end}" hidden aria-label="Current ${escapeHtml(zoneLabel)} time"></div><div class="timeline-ruler">${ticks.join('')}</div>${stageOrder.filter(stage=>sets.some(e=>e.stage===stage)).map(stage=>{
      const laneEnds=[];
      const cards=sets.filter(e=>e.stage===stage).sort((a,b)=>a.start.localeCompare(b.start)).map(e=>{
        const from=minutes(e.start),to=minutes(e.end);let lane=laneEnds.findIndex(end=>end<=from);if(lane<0)lane=laneEnds.length;laneEnds[lane]=to;
        return `<div class="timeline-set${favorites.has(e.id)?' is-active':''}" role="group" aria-label="${escapeHtml(e.artist)}" style="left:${(from-start)*scale}px;width:${Math.max(20,(to-from)*scale-4)}px;top:${38+lane*84}px"><strong>${artistPreviewButton(e)}</strong><span>${escapeHtml(formatClock(e.start))} – ${escapeHtml(formatClock(e.end))}</span><small>${favorites.has(e.id)?'Saved':'Preview artist'}</small><button type="button" class="timeline-favorite" data-favorite-id="${escapeHtml(e.id)}" aria-pressed="${favorites.has(e.id)}" aria-label="${favorites.has(e.id)?'Remove':'Add'} ${escapeHtml(e.artist)} favorite">${favorites.has(e.id)?'★':'☆'}</button></div>`;
      }).join('');
      return `<div class="timeline-lane" style="height:${42+laneEnds.length*84}px"><h4>${escapeHtml(stage)}</h4>${cards}</div>`;
    }).join('')}</div></div></details>`;
  }).join('')||`<p class="mobile-empty">${dinoEmpty}</p>`;
  container.querySelectorAll('.timeline-scroll').forEach(el=>{
    const marker=el.querySelector('.timeline-now'),start=Number(marker.dataset.start),end=Number(marker.dataset.end);
    const key=`${start}:${end}`;el.dataset.window=key;
    const now=minutes(easternNow());
    const initial=!reviewMode()&&now>=start&&now<=end?Math.max(0,(now-start)*4-60):0;
    el.dataset.initialScroll=String(scrolls.has(key)?scrolls.get(key):initial);
  });
}
function renderMobileSchedule(entries) {
  const container = root.getElementById('mobile-schedule');
  let html = '';
  if (!entries.length) html = `<div class="mobile-empty">${dinoEmpty}</div>`;
  else if (activeView === 'heat') {
    const maximum = Math.max(0,...lineup.filter(entry=>!hiddenLineupDays.has(entry.day)).map(entry=>groupPeople(entry.id).length));
    const closed = new Set([...container.querySelectorAll('details.mobile-stage:not([open])')].map(node=>node.dataset.stage));
    html = !groupStateLoaded ? '<div class="mobile-empty">Loading crew favorites…</div>' : `<p class="mobile-section-note">${escapeHtml([...selectedDays][0])} · ${maximum ? `0–${maximum} interested · stronger shading = more interest` : 'No crew favorites yet. Star a set to get started.'}</p>` + stageOrder.filter(stage=>entries.some(entry=>entry.stage===stage)).map(stage=>{
      const sets=entries.filter(entry=>entry.stage===stage).sort(compareSets);
      return `<details class="mobile-stage mobile-stage-heat" data-stage="${escapeHtml(stage)}" ${closed.has(stage)?'':'open'}><summary>${escapeHtml(stage)}<span>${sets.length} sets</span></summary><div>${sets.map(entry=>mobileSetCard(entry,maximum,0,true)).join('')}</div></details>`;
    }).join('');
  } else if (activeView === 'board') {
    const closed = new Set([...container.querySelectorAll('details.mobile-stage:not([open])')].map(node=>node.dataset.stage));
    html = stageOrder.filter(stage=>entries.some(entry=>entry.stage===stage)).map(stage=>{
      const sets = entries.filter(entry=>entry.stage===stage).sort(compareSets);
      return `<details class="mobile-stage" data-stage="${escapeHtml(stage)}" ${closed.has(stage)?'':'open'}><summary>${escapeHtml(stage)}<span>${sets.length} sets</span></summary><div>${sets.map(entry=>mobileSetCard(entry)).join('')}</div></details>`;
    }).join('');
  } else html = entries.map(entry=>mobileSetCard(entry)).join('');
  if (entries.length) html = `<details class="schedule-day mobile-schedule-day" data-schedule-day="${escapeHtml(entries[0].festivalDate)}" open>${scheduleDaySummary(entries[0],entries.length)}<div>${html}</div></details>`;
  if (container.renderedHTML !== html) {
    const focused = container.contains(root.activeElement) ? root.activeElement?.dataset.favoriteId : null;
    container.innerHTML = html; container.renderedHTML = html;
    if (focused) [...container.querySelectorAll('[data-favorite-id]')].find(button=>button.dataset.favoriteId===focused)?.focus({preventScroll:true});
  }
}

function saveFavorites() {
  if (rallyManagedFavorites) {
    sendToRally({ type: "rally-lineup-favorites-changed", artistIds: [...new Set([...favorites,...unavailableFavoriteIds])] });
    viewingSharedFavorites = false;
    return;
  }
  viewingSharedFavorites = false;
  if (!cloudAccount) return;
  window.clearTimeout(cloudSaveTimer);
  cloudSaveTimer = window.setTimeout(async () => {
    try {
      await convexMutation("lineupFavorites:saveMine", {
        eventId: LINEUP_EVENT_ID,
        artistIds: [...favorites],
      });
      showToast("Favorites synced.");
    } catch (error) {
      showToast(error.message || "Could not sync favorites.");
    }
  }, 250);
}

function setView(view) {
  activeView = view==='timeline'&&!hasTimeline?'table':view;
  render();
}

let discovery;
function toggleSetFavorite(id) {
  if(!validFavoriteIds.has(id))return;
  const shared=viewingSharedFavorites;
  if(favorites.has(id))favorites.delete(id);else favorites.add(id);
  updateCurrentMemberInterest(id);saveFavorites();render();
  if(!rallyManagedFavorites&&accountSession===null&&!anonymousHintShown){anonymousHintShown=true;showToast('Sign in to keep favorites across devices.');}
  if(shared)showToast('Edited list saved as yours.');
}

function toggleFavoritesOnly() {
  favoritesOnly = !favoritesOnly;
  render();
}

function saveFavoritesAsMine() {
  if (!rallyManagedFavorites && !cloudAccount) {
    openAccountDialog();
    return;
  }
  saveFavorites();
  render();
  showToast(rallyManagedFavorites ? "Saved to your Rally profile." : "Saving to your account…");
}

function showToast(message) {
  // Rally owns a single notification surface across every section.
  if (integration?.onToast) { integration.onToast(message); return; }
  const existing = root.querySelector(".toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-atomic", "true");
  toast.setAttribute("popover", "manual");
  toast.textContent = message;
  container.append(toast);
  toast.showPopover?.();
  window.setTimeout(() => toast.remove(), 4500);
}

async function initializeOptionalAccount() {
  if (rallyManagedFavorites) return;
  try {
    await window.SiteAuth.connect(({ session }) => {
      if (session === undefined || (session?.id ?? null) === accountSession) return;
      accountSession = session?.id ?? null;
      const revision = ++accountRevision;
      window.clearTimeout(cloudSaveTimer);
      accountError = "";
      if (cloudAccount && els.accountDialog.open) els.accountDialog.close();
      if (cloudAccount && !viewingSharedFavorites) favorites = new Set();
      cloudAccount = null;
      render();
      if (session) return loadCloudFavorites(revision);
      if (els.accountDialog.open) renderAccountDialog();
    });
  } catch (error) {
    console.warn("Optional lineup sign-in could not initialize", error);
    accountError = "Sign in unavailable";
    updateViewButtons();
  }
}

async function loadCloudFavorites(revision) {
  try {
    const result = await convexQuery("lineupFavorites:getMine", { eventId: LINEUP_EVENT_ID });
    if (revision !== accountRevision) return;
    cloudAccount = { name: result.name || "Account" };
    if (!viewingSharedFavorites) {
      favorites = new Set((result.artistIds || []).flatMap(currentFavoriteIds).filter((id) => validFavoriteIds.has(id)));
    }
    render();
    if (els.accountDialog.open) renderAccountDialog();
  } catch (error) {
    if (revision !== accountRevision) return;
    accountError = "Retry sync";
    updateViewButtons();
    console.warn("Could not load synced lineup favorites", error);
    showToast("Signed in, but favorites could not load.");
  }
}

function openAccountDialog() {
  if (rallyManagedFavorites || els.accountButton.disabled) return;
  if (accountSession && !cloudAccount) {
    accountError = "";
    updateViewButtons();
    void loadCloudFavorites(accountRevision);
    return;
  }
  els.accountDialog.showModal();
  renderAccountDialog();
}

function renderAccountDialog() {
  try { window.Clerk?.unmountSignIn(els.accountContent); } catch (error) { /* Not mounted yet. */ }
  if (cloudAccount) {
    els.accountDialogTitle.textContent = "Favorites are synced";
    els.accountDialogCopy.textContent = "Your Lost Lands picks follow this account on any device.";
    els.accountContent.innerHTML = `
      <div class="signed-in-card">
        <div><strong>${escapeHtml(cloudAccount.name)}</strong><span>${favorites.size} saved favorite${favorites.size === 1 ? "" : "s"}</span></div>
        <button class="button" id="account-sign-out" type="button">Sign out</button>
      </div>
    `;
    root.getElementById("account-sign-out").addEventListener("click", async () => {
      await window.Clerk.signOut();
      cloudAccount = null;
      favorites = new Set();
      els.accountDialog.close();
      render();
    });
    return;
  }

  els.accountDialogTitle.textContent = "Save your lineup";
  els.accountDialogCopy.textContent = "Create an account or sign in to keep favorites synced across devices.";
  els.accountContent.innerHTML = "";
  window.Clerk.mountSignIn(els.accountContent, {
    routing: "virtual",
    withSignUp: true,
    appearance: {
      variables: {
        colorPrimary: "#37d38b",
        colorBackground: "#fffef9",
        borderRadius: "9px",
        fontFamily: "Inter, ui-sans-serif, system-ui",
      },
    },
  });
}

async function convexQuery(path, args) {
  return convexCall("query", path, args);
}

async function convexMutation(path, args) {
  return convexCall("mutation", path, args);
}

async function convexCall(kind, path, args) {
  const token = await getConvexToken();
  if (!token) throw new Error("Sign in to sync your favorites.");
  const response = await fetch(`${CONVEX_URL}/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ path, args }),
  });
  const result = await response.json();
  if (!response.ok || result.status !== "success") {
    throw new Error(result.errorMessage || `Convex ${kind} failed`);
  }
  return result.value;
}

async function getConvexToken() {
  const session = window.Clerk?.session;
  if (!session) return null;
  const sessionToken = await session.getToken();
  const audience = readJwtPayload(sessionToken)?.aud;
  if (audience === "convex" || (Array.isArray(audience) && audience.includes("convex"))) return sessionToken;
  try { return await session.getToken({ template: "convex" }); } catch (error) { return sessionToken; }
}

function readJwtPayload(token) {
  if (!token) return null;
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(decodeURIComponent(escape(atob(encoded))));
  } catch (error) {
    return null;
  }
}

async function shareCurrentView() {
  writeStateToUrl();
  const params = getHashParams();
  if (favorites.size) params.set("f", encodeSharedFavorites());
  const url = `${getCanonicalUrl()}${params.toString() ? `#${params}` : ""}`;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      container.append(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    showToast("Lineup link copied.");
  } catch (error) {
    showToast("Could not copy the link.");
  }
}

function filterValues(name) {
  if (name === "days") return dayOrder;
  if (name === "stages") return stageOrder;
  return genreOrder;
}

function selectedFilter(name) {
  if (name === "days") return selectedDays;
  if (name === "stages") return selectedStages;
  return selectedGenres;
}

function summarizeFilter(name, selected) {
  const singular = name === "days" ? "day" : name === "stages" ? "stage" : "genre";
  if (!selected.size) return `All ${name}`;
  if (selected.size === 1) return [...selected][0];
  return `${selected.size} ${singular}s`;
}

function formatFilterTime(value) {
  const normalized = value % (24 * 60);
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return formatClock(`2026-01-01T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`);
}

function parseFilterTime(value) {
  const match = String(value || "").trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] || 0);
  const meridiem = match[3];
  if (minutes > 59 || hours > 23) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === "pm" && hours !== 12) hours += 12;
    if (meridiem === "am" && hours === 12) hours = 0;
  }
  return (hours < 12 ? hours + 24 : hours) * 60 + minutes;
}

function closeFilterPopovers(except = null) {
  els.filterPopovers.forEach((popover) => {
    if (popover === except) return;
    popover.querySelector(".filter-trigger").setAttribute("aria-expanded", "false");
    popover.querySelector(".filter-panel").hidden = true;
    const search = popover.querySelector('.filter-search');
    if (search?.value) { search.value=''; search.dispatchEvent(new Event('input')); }
  });
}

function updateFilterControls() {
  root.querySelectorAll('[data-options="days"] .filter-option').forEach(option => {
    const value = option.querySelector('input').value;
    const search = option.closest('.filter-popover').querySelector('.filter-search').value;
    option.hidden = hiddenLineupDays.has(value) || !normalizeText(value).includes(normalizeText(search.trim()));
  });
  const activeCount = (mobileViewQuery.matches ? 0 : selectedDays.size) + selectedStages.size + selectedGenres.size + Number(timeMin !== timeBounds.min || timeMax !== timeBounds.max) + Number(favoritesOnly||crewLikesOnly);
  els.filterCount.textContent = String(activeCount);
  els.filterCount.hidden = !activeCount;
  els.clearFiltersButton.hidden = !activeCount && !els.search.value.trim() && !favoritesOnly && !crewLikesOnly;
  const reset=root.getElementById('reset-lineup-controls');if(reset)reset.disabled=els.clearFiltersButton.hidden;
  els.filterPopovers.forEach((popover) => {
    const name = popover.dataset.filter;
    const label = popover.querySelector(".filter-trigger-label");
    if (name === "times") {
      const fullRange = timeMin === timeBounds.min && timeMax === timeBounds.max;
      label.textContent = fullRange ? (mobileViewQuery.matches ? "Any start time" : "Set start times") : `${formatFilterTime(timeMin)} – ${formatFilterTime(timeMax)}`;
      return;
    }
    const selected = selectedFilter(name);
    label.textContent = summarizeFilter(name, selected);
    popover.querySelectorAll("input[type=checkbox]").forEach((input) => {
      input.checked = selected.has(input.value);
    });
  });

  els.timeMin.value = String(timeMin);
  els.timeMax.value = String(timeMax);
  els.timeMinText.value = formatFilterTime(timeMin);
  els.timeMaxText.value = formatFilterTime(timeMax);
  const span = timeBounds.max - timeBounds.min || 1;
  els.timeRangeFill.style.left = `${((timeMin - timeBounds.min) / span) * 100}%`;
  els.timeRangeFill.style.right = `${100 - ((timeMax - timeBounds.min) / span) * 100}%`;
}

function setTimeRange(nextMin, nextMax) {
  timeMin = Math.max(timeBounds.min, Math.min(nextMin, nextMax, timeBounds.max));
  timeMax = Math.min(timeBounds.max, Math.max(nextMax, timeMin, timeBounds.min));
  render();
}

function applyTypedTime(input, boundary) {
  const parsed = parseFilterTime(input.value);
  if (parsed === null) {
    updateFilterControls();
    return;
  }
  if (boundary === "min") setTimeRange(Math.min(parsed, timeMax), timeMax);
  else setTimeRange(timeMin, Math.max(parsed, timeMin));
}

function clearScheduleFilters() {
  els.search.value = "";
  if (!mobileViewQuery.matches) selectedDays = new Set();
  selectedStages = new Set();
  selectedGenres = new Set();
  timeMin = timeBounds.min;
  timeMax = timeBounds.max;
  favoritesOnly = false;
  crewLikesOnly = false;
  render();
}

function initFilterControls() {
  els.filterPopovers.forEach((popover) => {
    const name = popover.dataset.filter;
    const trigger = popover.querySelector(".filter-trigger");
    const panel = popover.querySelector(".filter-panel");
    const clear = popover.querySelector(".filter-panel-clear");
    const category = {days:'Days',stages:'Stages',genres:'Genres',times:'Start time'}[name];
    trigger.id=`filter-trigger-${name}`;
    panel.id=`filter-panel-${name}`;
    trigger.setAttribute('aria-controls',panel.id);
    panel.setAttribute('role','region');
    panel.setAttribute('aria-labelledby',trigger.id);
    const label=trigger.querySelector('.filter-trigger-label');
    const copy=document.createElement('span');copy.className='filter-trigger-copy';
    const title=document.createElement('strong');title.className='filter-category';title.textContent=category;
    label.before(copy);copy.append(title,label);

    trigger.addEventListener("click", () => {
      const opening = panel.hidden;
      closeFilterPopovers(opening ? popover : null);
      panel.hidden = !opening;
      trigger.setAttribute("aria-expanded", String(opening));
    });

    clear?.addEventListener("click", () => {
      const search = popover.querySelector(".filter-search");
      if (search) {
        search.value = "";
        search.dispatchEvent(new Event("input"));
      }
      if (name === "times") setTimeRange(timeBounds.min, timeBounds.max);
      else {
        selectedFilter(name).clear();
        render();
      }
    });

    if (name === "times") return;
    const options = popover.querySelector(".filter-options");
    options.innerHTML = filterValues(name).map((value) => `
      <label class="filter-option"><input type="checkbox" value="${escapeHtml(value)}"><span>${escapeHtml(value)}</span></label>
    `).join("");
    const search = popover.querySelector(".filter-search");
    const empty = document.createElement("div");
    empty.className = "filter-empty";
    empty.textContent = "No matches";
    empty.hidden = true;
    options.after(empty);
    search.addEventListener("input", () => {
      const query = normalizeText(search.value.trim());
      let visible = 0;
      options.querySelectorAll(".filter-option").forEach((option) => {
        option.hidden = (name === 'days' && hiddenLineupDays.has(option.querySelector('input').value)) || (Boolean(query) && !normalizeText(option.textContent).includes(query));
        if (!option.hidden) visible += 1;
      });
      empty.hidden = visible > 0;
    });
    options.addEventListener("change", (event) => {
      const input = event.target.closest("input[type=checkbox]");
      if (!input) return;
      const selected = selectedFilter(name);
      if (input.checked) selected.add(input.value);
      else selected.delete(input.value);
      render();
    });
  });

  [els.timeMin, els.timeMax].forEach((input) => {
    input.min = String(timeBounds.min);
    input.max = String(timeBounds.max);
    input.step = "5";
  });
  els.timeMin.addEventListener("input", () => setTimeRange(Math.min(Number(els.timeMin.value), timeMax), timeMax));
  els.timeMax.addEventListener("input", () => setTimeRange(timeMin, Math.max(Number(els.timeMax.value), timeMin)));
  [[els.timeMinText, "min"], [els.timeMaxText, "max"]].forEach(([input, boundary]) => {
    input.addEventListener("blur", () => applyTypedTime(input, boundary));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        applyTypedTime(input, boundary);
        input.blur();
      }
    });
  });
}

// Browsing controls stay on the page; infrequent tools and admin actions do not
// consume the phone's first screen. Move existing controls, keeping their IDs,
// handlers and server-provided permissions instead of maintaining duplicates.
function setupLineupChrome() {
  const toolbar=root.querySelector('.toolbar'),dialog=root.getElementById('filters-dialog');dialog.classList.add('lineup-controls');
  root.getElementById('filters-title').textContent='Lineup controls';dialog.querySelector('header p').hidden=true;
  root.getElementById('close-filters').setAttribute('aria-label','Close lineup controls');
  const tabs=document.createElement('nav');tabs.className='lineup-controls-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Lineup controls');
  tabs.innerHTML='<button id="lineup-filters-tab" type="button" role="tab" data-controls-tab="filters" aria-controls="lineup-controls-filters" aria-selected="true">Filters</button><button id="lineup-tools-tab" type="button" role="tab" data-controls-tab="tools" aria-controls="lineup-tools" aria-selected="false" tabindex="-1">Tools</button>';
  const body=document.createElement('div');body.className='lineup-controls-body';
  const filters=document.createElement('section');filters.id='lineup-controls-filters';filters.setAttribute('role','tabpanel');filters.setAttribute('aria-labelledby','lineup-filters-tab');
  const likes=document.createElement('section');likes.className='lineup-controls-likes';likes.innerHTML='<h3>Show</h3>';likes.append(root.querySelector('.likes-filter'));filters.append(likes,root.getElementById('mobile-filter-slot'));
  const tools=document.createElement('section');tools.id='lineup-tools';tools.className='lineup-tools';tools.hidden=true;tools.setAttribute('role','tabpanel');tools.setAttribute('aria-labelledby','lineup-tools-tab');
  tools.innerHTML='<input class="lineup-tool-search" type="search" placeholder="Find an option…" aria-label="Find lineup option"><div class="lineup-tools-list"></div><p class="lineup-tools-empty" hidden>No matching options.</p>';
  const list=tools.querySelector('.lineup-tools-list');
  const source=root.querySelector('.lineup-source'),info=root.querySelector('.lineup-event-info'),admin=root.querySelector('.lineup-admin-actions');
  els.shareButton.textContent='Copy lineup link';
  for(const control of [els.shareButton,els.popularitySort,source,info,root.getElementById('manage-days'),admin].filter(Boolean))list.append(control);
  list.querySelectorAll('button,a').forEach(button=>button.dataset.lineupTool='');
  body.append(filters,tools);dialog.querySelector('header').after(tabs,body);
  tabs.querySelectorAll('button').forEach(button=>button.onclick=()=>selectControlsTab(button.dataset.controlsTab));
  tabs.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const current=event.target.dataset.controlsTab;selectControlsTab(event.key==='Home'?'filters':event.key==='End'?'tools':current==='filters'?'tools':'filters',true);};
  const reset=document.createElement('button');reset.id='reset-lineup-controls';reset.type='button';reset.textContent='Reset';reset.onclick=clearScheduleFilters;dialog.querySelector('footer').prepend(reset);
  const search=tools.querySelector('input'),empty=tools.querySelector('.lineup-tools-empty');
  const filter=()=>{let count=0;list.querySelectorAll('button,a,details').forEach(control=>{if(control.closest('details')!==control&&control.closest('details'))return;const matches=normalizeText(control.textContent).includes(normalizeText(search.value)),hiddenParent=control.closest('[hidden]');control.classList.toggle('tool-search-hidden',!matches);if(matches&&!control.hidden&&(!hiddenParent||hiddenParent===tools))count++;});empty.hidden=count>0;};
  search.oninput=filter;
  tools.addEventListener('click',event=>{if(event.target.closest('button[data-lineup-tool],a[data-lineup-tool]'))dialog.close();},true);
  dialog.addEventListener('close',()=>{search.value='';filter();});
  // View choice precedes filters; phones replace the second full-width tab bar
  // with the shared, searchable likes picker beside artist search.
  const modes=root.querySelector('.schedule-actions');toolbar.before(modes);
  const picker=document.createElement('div');picker.className='lineup-mobile-likes';
  picker.innerHTML=`<select id="lineup-likes-select" aria-label="Filter by likes"><option value="all">All sets</option><option value="mine">My likes</option>${rallyManagedFavorites?'<option value="crew">Crew likes</option>':''}</select>`;
  els.search.after(picker);const select=picker.querySelector('select');
  select.onchange=()=>{favoritesOnly=select.value==='mine';crewLikesOnly=select.value==='crew';render();};
  likesPicker=window.SearchableSelect?.enhance(select,{focusSearchOnOpen:false});
  els.search.placeholder='Find an artist';
  els.filterToggle.setAttribute('aria-label','Lineup controls');els.filterToggle.setAttribute('aria-controls','filters-dialog');els.filterToggle.setAttribute('aria-haspopup','dialog');els.filterToggle.title='Filters, sorting and lineup tools';
  const filterIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');filterIcon.setAttribute('viewBox','0 0 24 24');filterIcon.setAttribute('aria-hidden','true');filterIcon.innerHTML='<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>';
  const filterLabel=document.createElement('span');filterLabel.className='lineup-filter-label';filterLabel.textContent='Controls';
  els.filterToggle.replaceChildren(filterIcon,filterLabel,els.filterCount);
  const note=document.createElement('span');note.id='lineup-timing-note';note.textContent='Individual sets TBA';note.hidden=hasTimes;els.resultCount.after(note);
  selectControlsTab('filters');
}

function bindEvents() {
  els.search.addEventListener("input", render);
  els.filterToggle.addEventListener("click", openMobileFilters);

  els.posterViewButton.addEventListener("click", () => setView("board"));
  els.tableViewButton.addEventListener("click", () => setView("table"));
  els.heatViewButton.addEventListener("click", () => setView("heat"));
  const timelineButton=document.createElement('button');timelineButton.id='timeline-view-button';timelineButton.type='button';timelineButton.textContent='Timeline';timelineButton.hidden=!hasTimeline;els.heatViewButton.after(timelineButton);timelineButton.onclick=()=>setView('timeline');
  const timeline=document.createElement('section');timeline.id='timeline-view';timeline.hidden=true;timeline.setAttribute('aria-label','Set time timeline');els.tableView.after(timeline);
  const posterButton=document.createElement('button');posterButton.id='lineup-poster-button';posterButton.type='button';posterButton.textContent='Poster';timelineButton.after(posterButton);posterButton.onclick=()=>setView('poster');
  const poster=document.createElement('section');poster.id='lineup-poster';poster.hidden=true;poster.setAttribute('aria-label','Lineup poster');timeline.after(poster);
  discovery=window.RallyLineupDiscovery?.create({root,container,poster,artwork:window.RallyLineupPosters?.get(LINEUP_EVENT_ID),eventName:eventConfig?.name||'Lost Lands 2026',dateLabel:root.querySelector('.lineup-meta').textContent,timeLabel,getFavorites:()=>favorites,getPeople:groupPeople,onFavorite:toggleSetFavorite,showToast});
  root.addEventListener('click',event=>{const button=event.target.closest('[data-artist-id]');if(button)discovery?.openArtist(lineupById.get(button.dataset.artistId),button);},{signal:lifetime.signal});
  els.popularitySort.addEventListener("click", () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'sort-dialog';
    dialog.setAttribute('aria-label', 'Sort sets');
    const options = [['time',runningOrderLabel,hasEstimate&&!hasTimes?'Predicted earlier → later; not official':'Earliest known sets first; untimed sets follow'],['popular','Most liked','Your crew’s favorites first'],['artist','Artist A–Z','Alphabetical by artist']].filter(([id])=>id!=='popular'||rallyManagedFavorites);
    dialog.innerHTML = `<header><h2>Sort sets</h2><button type="button" aria-label="Close sort">×</button></header><input class="lineup-tool-search" type="search" aria-label="Find sort order" placeholder="Find sort order…">${options.map(([id,label,description])=>`<button type="button" data-sort="${id}" aria-pressed="${sortMode===id}"><span><strong>${label}</strong><small>${description}</small></span><b>${sortMode===id?'✓':''}</b></button>`).join('')}<p class="lineup-tools-empty" hidden>No matching sort order.</p>`;
    dialog.querySelector('input').oninput=event=>{let count=0;dialog.querySelectorAll('[data-sort]').forEach(button=>{button.hidden=!normalizeText(button.textContent).includes(normalizeText(event.target.value));if(!button.hidden)count++;});dialog.querySelector('.lineup-tools-empty').hidden=count>0;};
    container.append(dialog);
    dialog.querySelector('header button').onclick=()=>dialog.close();
    dialog.addEventListener('click', event=>{if(event.target===dialog)dialog.close();});
    dialog.querySelectorAll('[data-sort]').forEach(button=>button.onclick=()=>{sortMode=button.dataset.sort;mostLiked=sortMode==='popular';render();dialog.close();});
    dialog.addEventListener('keydown',event=>{const choices=[...dialog.querySelectorAll('[data-sort]:not([hidden])')],index=choices.indexOf(root.activeElement);if(!choices.length)return;if(event.key==='Enter'&&event.target.matches('input')){event.preventDefault();choices[0].click();}else if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();choices[index<0?(event.key==='ArrowDown'?0:choices.length-1):(index+(event.key==='ArrowDown'?1:-1)+choices.length)%choices.length].focus();}});
    dialog.addEventListener('close',()=>{dialog.remove();els.filterToggle.focus({preventScroll:true});});
    dialog.showModal();
  });
  els.clearFiltersButton.addEventListener("click", clearScheduleFilters);
  els.favoritesFilterButton.addEventListener("click", toggleFavoritesOnly);
  els.favoritesFilterButton.hidden=true;
  const likes=document.createElement('div');likes.className='likes-filter segmented';likes.setAttribute('role','group');likes.setAttribute('aria-label','Filter by likes');
  likes.innerHTML=[['all','All sets'],['mine','My likes'],...(rallyManagedFavorites?[['crew','Crew likes']]:[])].map(([value,label])=>`<button type="button" data-likes-filter="${value}" aria-pressed="false">${label}</button>`).join('');
  els.favoritesFilterButton.after(likes);
  likes.querySelectorAll('button').forEach(button=>button.onclick=()=>{favoritesOnly=button.dataset.likesFilter==='mine';crewLikesOnly=button.dataset.likesFilter==='crew';render();});
  els.saveFavoritesButton.addEventListener("click", saveFavoritesAsMine);
  els.shareButton.addEventListener("click", shareCurrentView);
  els.accountButton.addEventListener("click", openAccountDialog);
  els.accountDialogClose.addEventListener("click", () => els.accountDialog.close());
  els.accountDialog.addEventListener("click", (event) => {
    if (event.target === els.accountDialog) els.accountDialog.close();
  });
  root.addEventListener("pointerdown", (event) => {
    // The sheet owns its accordions. Collapsing them during pointerdown moves
    // the footer before pointerup and can turn Reset into a backdrop click.
    if(event.target.closest('#filters-dialog'))return;
    if (!event.target.closest(".filter-popover")) closeFilterPopovers();
  }, true);
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeFilterPopovers();
  });

  const handleFavoriteClick = (event) => {
    const button = event.target.closest("[data-favorite-id]");
    if (!button) return;

    toggleSetFavorite(button.dataset.favoriteId);
  };
  els.tableBody.addEventListener("click", handleFavoriteClick);
  els.tableBody.addEventListener("click", handlePastDayClick);
  els.posterContent.addEventListener("click", handleFavoriteClick);
  els.heatContent.addEventListener("click", handleFavoriteClick);
  root.getElementById('mobile-schedule').addEventListener('click', handleFavoriteClick);
  root.getElementById('mobile-schedule').addEventListener('click', handlePastDayClick);
  timeline.addEventListener('click',handleFavoriteClick);
  timeline.addEventListener('click',handlePastDayClick);
  root.getElementById('mobile-days').addEventListener('click', event => {
    const button = event.target.closest('[data-day]');
    if (!button) return;
    selectedDays = new Set(button.dataset.day==='__all__'?[]:[button.dataset.day]); render();
  });
  const filtersDialog = root.getElementById('filters-dialog');
  root.getElementById('close-filters').onclick = () => filtersDialog.close();
  root.getElementById('apply-filters').onclick = () => filtersDialog.close();
  filtersDialog.addEventListener('click', event => { if(event.target!==filtersDialog)return;const box=filtersDialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)filtersDialog.close(); });
  filtersDialog.addEventListener('close', () => { els.filterToggle.setAttribute('aria-expanded','false'); closeFilterPopovers(); if(!root.querySelector('dialog[open]'))els.filterToggle.focus({preventScroll:true}); });

  if (!integration) window.addEventListener("popstate", () => {
    readStateFromUrl();
    render();
  }, {signal:lifetime.signal});

  if (rallyManagedFavorites) {
    const admin=document.createElement('div');admin.className='lineup-admin-actions';admin.hidden=true;
    admin.innerHTML='<button type="button" class="text-button" data-add>＋ Add artist</button><button type="button" class="text-button" data-edit>Edit lineup</button>';
    root.querySelector('.status-bar').after(admin);
    admin.querySelector('[data-add]').onclick=()=>sendToRally({type:'rally-lineup-add'});
    admin.querySelector('[data-edit]').onclick=()=>{
      const dialog=document.createElement('dialog');dialog.className='sort-dialog';dialog.setAttribute('aria-label','Edit lineup');
      dialog.innerHTML='<header><h2>Edit lineup</h2><button type="button" aria-label="Close">×</button></header><input type="search" class="lineup-editor-search" aria-label="Find artist to edit" placeholder="Find artist"><div class="lineup-editor-list"></div>';
      const input=dialog.querySelector('input'),list=dialog.querySelector('.lineup-editor-list');
      const draw=()=>{list.innerHTML=lineup.filter(entry=>normalizeText(entry.artist).includes(normalizeText(input.value))).map(entry=>`<button type="button" data-edit-id="${escapeHtml(entry.id)}">${escapeHtml(entry.artist)}<small>${escapeHtml(entry.day)} · ${escapeHtml(timeLabel(entry))}</small></button>`).join('');};
      input.oninput=draw;draw();dialog.querySelector('header button').onclick=()=>dialog.close();
      list.onclick=event=>{const button=event.target.closest('[data-edit-id]');if(button){const id=button.dataset.editId;dialog.close();sendToRally({type:'rally-lineup-edit',id});}};
      dialog.addEventListener('close',()=>dialog.remove());container.append(dialog);dialog.showModal();
    };
    root.getElementById('manage-days').onclick = () => sendToRally({type:'rally-lineup-manage-days'});
    const reportOverlay = () => sendToRally({type:'rally-lineup-overlay',open:Boolean(root.querySelector('dialog[open]'))||Boolean(root.activeElement?.matches('input:not([type=checkbox]):not([type=range]),textarea,[contenteditable=true]'))});
    overlayObserver = new MutationObserver(reportOverlay);
    overlayObserver.observe(container,{subtree:true,attributes:true,attributeFilter:['open']});
    root.addEventListener('focusin',reportOverlay);
    root.addEventListener('focusout',()=>setTimeout(reportOverlay,0));
    receive = (event) => {
      if ((!integration && (event.origin !== window.location.origin || event.source !== window.parent)) || !event.data || typeof event.data !== "object") return;
      if(event.data.type==='rally-lineup-layout'&&Number.isFinite(event.data.bottomInset))surface.style.setProperty('--rally-bottom-clearance',`${Math.max(0,Math.min(240,event.data.bottomInset))}px`);
      if (event.data.type === "rally-lineup-state" && Array.isArray(event.data.artistIds)) {
        forcedReview=event.data.reviewMode===true;
        hiddenLineupDays = new Set((Array.isArray(event.data.hiddenDays) ? event.data.hiddenDays : []).filter(day=>dayOrder.includes(day)));
        root.getElementById('manage-days').hidden = event.data.canManageDays !== true;
        admin.hidden=event.data.canManageDays!==true||LINEUP_EVENT_ID==='lost-lands-2026';
        groupStateLoaded = true;
        favorites = new Set(event.data.artistIds.flatMap(currentFavoriteIds).filter((id) => validFavoriteIds.has(id)));
        unavailableFavoriteIds=event.data.artistIds.filter(id=>!currentFavoriteIds(id).some(current=>validFavoriteIds.has(current)));
        lineupInterests = {};
        if (event.data.interests && typeof event.data.interests === "object") {
          Object.entries(event.data.interests).forEach(([artistId, people]) => {
            if (!Array.isArray(people)) return;
            currentFavoriteIds(artistId).forEach((currentId) => {
              if (!validFavoriteIds.has(currentId)) return;
              const existingPeople = lineupInterests[currentId] || [];
              lineupInterests[currentId] = [...existingPeople, ...people].filter((person, index, all) =>
                person?.id && all.findIndex((candidate) => candidate?.id === person.id) === index
              );
            });
          });
        }
        currentRallyMember = event.data.currentMember && typeof event.data.currentMember === "object" ? event.data.currentMember : null;
        viewingSharedFavorites = false;
        render();
      }
      if (event.data.type === "rally-lineup-favorites-saved") showToast(event.data.offline ? "Saved on this device. Will sync when connected." : "Saved to your Rally profile.");
    };
    if (!integration) window.addEventListener("message", receive, {signal:lifetime.signal});
  }

  mobileViewQuery.addEventListener("change", () => { placeMobileFilters(); if(!integration || integration.isActive()) render(); }, {signal:lifetime.signal});
}

initFilterControls();
setCanonicalUrl();
readStateFromUrl();
bindEvents();
setupLineupChrome();
placeMobileFilters();
render();
const progressTimer=window.setInterval(()=>{if(!integration||integration.isActive())updateScheduleProgress();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(!integration||integration.isActive()))updateScheduleProgress();},{signal:lifetime.signal});
if (rallyManagedFavorites) sendToRally({ type: "rally-lineup-ready" });
else window.addEventListener("DOMContentLoaded", initializeOptionalAccount, { once: true });
return {
  receive: message => receive({data:message}),
  route(params) { integration.params=params; readStateFromUrl(); render(); },
  suspend() { discovery?.close();likesPicker?.close();root.querySelector('.toast')?.remove(); root.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close()); root.activeElement?.blur(); closeFilterPopovers(); },
  destroy() { discovery?.destroy();likesPicker?.destroy();lifetime.abort(); overlayObserver?.disconnect(); window.clearTimeout(cloudSaveTimer); window.clearInterval(progressTimer); }
};
};
