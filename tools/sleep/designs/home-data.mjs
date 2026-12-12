// Entirely fictional. The last four weeks use the exact same daily values as "You" in Groups.
import {ladderWeeks} from './sample-history.mjs';
import {format,metricKeys,metrics} from './sample.mjs';
export const sources = {whoop:'WHOOP',eight:'Eight Sleep',apple:'Apple Health'};
export const fields = {
  sleep:['Time asleep','Sleep'],score:['Sleep score','Score'],recovery:['Recovery','Recovery'],
  hrv:['Heart rate variability','HRV'],pulse:['Resting heart rate','Resting HR'],workout:['Workout time','Workouts']
};
export const devices = {
  sleep:['whoop','eight','apple'],score:['whoop','eight'],recovery:['whoop'],
  hrv:['whoop','eight','apple'],pulse:['whoop','eight','apple'],workout:['whoop','apple']
};
const dayMS=864e5, last=Date.parse(ladderWeeks.at(-1).dates.at(-1));
export const days=Array.from({length:140},(_,i)=>new Date(last+(i-139)*dayMS).toISOString().slice(0,10));
const shared = new Map(ladderWeeks.flatMap(w=>w.dates.map((date,i)=>[date,
  Object.fromEntries(metricKeys.map(k=>[k,w.byPerson[k].you.series[i]]))
])));
const calendar = new Map();
export function dateText(date,options={month:'short',day:'numeric'}) {
  const id=JSON.stringify(options);
  if(!calendar.has(id))calendar.set(id,new Intl.DateTimeFormat('en-US',{...options,timeZone:'UTC'}));
  return calendar.get(id).format(new Date(date+'T12:00:00Z'));
}
export const fullDay = day => dateText(day,{weekday:'short',month:'short',day:'numeric'});
export const tick = day => dateText(day,{weekday:'short'});
export const avg = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
export function display(key,value) {
  if(!Number.isFinite(value))return '—';
  if(key==='hrv'||key==='pulse')return Math.round(value)+(key==='hrv'?' ms':' bpm');
  return format(key,Math.round(value));
}
export function diff(key,a,b) {
  if(!Number.isFinite(a)||!Number.isFinite(b))return '—';
  const d=Math.round(a)-Math.round(b);
  if(!d)return 'Even';
  return (d>0?'+':'−')+(['score','recovery'].includes(key)?Math.abs(d)+(Math.abs(d)===1?' pt':' pts'):display(key,Math.abs(d)));
}
function buildRecord(day,i) {
  const noise = (seed,width) => Math.round(Math.sin((i+seed)*2.07+seed*i*.874)*width);
  const duration = 445+noise(1,35)+noise(2,18);
  const basic=shared.get(day) || {sleep:duration, score:Math.round(81+(duration-440)*.16+noise(3,5)),
    recovery:66+noise(4,16)+noise(7,9), workout:i%4===0?0:50+noise(6,34)};
  const whoop={...basic,hrv:Math.round(28+basic.recovery*.52)+noise(8,5),pulse:Math.round(67-basic.recovery*.21)+noise(4,3)};
  const extra=i-133;
  const eightSleep=basic.sleep+(extra>=0?[16,-13,19,16,12,-6,17][extra]:8+noise(9,18));
  const appleSleep=basic.sleep+(extra>=0?[-17,-23,-9,-18,-25,-13,-11][extra]:noise(10,14)-12);
  const eight={sleep:eightSleep,score:basic.score+noise(1,4)+2,hrv:whoop.hrv+3+noise(5,4),pulse:whoop.pulse-2+noise(1,2)};
  const apple={sleep:appleSleep,hrv:whoop.hrv-6+noise(3,4),pulse:whoop.pulse+2+noise(9,1),
    workout:basic.workout?Math.max(0,basic.workout-3+noise(6,4)):0};
  return {day,whoop,eight:i%23===12?{}:eight,apple:i%17===7?{}:apple};
}
export const records=days.map(buildRecord);
export const period = (index,duration) => {
  const size=duration==='all'?days.length:Number(duration);
  // Anchor each interval to the last sample. The oldest interval can be partial.
  const end=days.length-Math.floor((days.length-1-index)/size)*size;
  return records.slice(Math.max(0,end-size),end);
};
export function stats(series,key,source) {
  const readings=series.map(r=>r[source][key]);
  const values=readings.filter(Number.isFinite);
  const steps=readings.slice(1).flatMap((v,i)=>Number.isFinite(v) && Number.isFinite(readings[i])?[Math.abs(v-readings[i])]:[]);
  return {mean:avg(values),low:values.length?Math.min(...values):null,high:values.length?Math.max(...values):null,swing:avg(steps),count:values.length};
}
export function group(day) {
  const week=ladderWeeks.find(w=>w.dates.includes(day));
  if(!week)return null;
  return metricKeys.map(key=>{
    const rows=week.nightly[key][week.dates.indexOf(day)];
    const {rank,eligible,value}=rows.find(row=>row.person.id==='you');
    const numbers=rows.filter(row=>row.rank).map(row=>row.value);
    const mid=(numbers.length-1)/2;
    const median=numbers.length?(numbers[Math.floor(mid)]+numbers[Math.ceil(mid)])/2:null;
    return {key,label:metrics[key].label,rank,eligible,value,median};
  });
}
export const phases=['Awake','REM','Light','Deep'];
export function sleepStages(date,id) {
  const index=days.indexOf(date), minutes=records[index][id].sleep;
  if(!minutes)return null;
  const device=Object.keys(sources).indexOf(id);
  const seed=index+5*device;
  const awake=17+seed%12;
  const deep=Math.round(minutes*(.16+.006*(seed%8)));
  const rem=Math.round(minutes*(.205+.007*(seed%7)));
  const totals=[awake,rem,minutes-rem-deep,deep];
  const schedule=[[0,1],[2,3],[3,5],[2,2],[1,2],[2,3],[3,4],[2,1],[0,2],[2,3],[1,3],[2,4],[3,2],[2,3],[1,4],[0,1],[2,2],[3,1],[2,3],[1,4],[2,2],[0,2],[2,1],[1,3],[2,2]];
  const weights=schedule.map(([,weight],i)=>weight*(1+.22*Math.sin(seed+i*1.5)));
  const sums=totals.map((_,k)=>schedule.reduce((n,[stage],i)=>n+(stage===k?weights[i]:0),0));
  const remaining=[...totals];
  const wake=435+Math.round(23*Math.sin(index*2))+device*4;
  const start=wake-(minutes+awake);
  let offset=0;
  const blocks=schedule.map(([stage],i)=>{
    const length=Math.round(remaining[stage]*weights[i]/sums[stage]);
    remaining[stage]-=length;
    sums[stage]-=weights[i];
    const entry={offset,stage,length};
    offset+=length;
    return entry;
  });
  return {start,wake,blocks,totals,total:minutes+awake};
}
