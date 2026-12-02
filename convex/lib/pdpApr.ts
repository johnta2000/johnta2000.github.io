type AprDisplay = 'numeric' | 'no-numeric' | 'unknown';
type AprVariant = Exclude<AprDisplay,'unknown'> | 'conflict' | null;

export function aprVariant(names:(string|undefined)[]):AprVariant {
  const text=names.join(' ');
  const numeric=/(?:^|[^a-z0-9])xx\.xx(?:[^a-z0-9]|$)/i.test(text);
  const seeTerms=/(?:^|[^a-z0-9])see[\s_-]+terms(?:[^a-z0-9]|$)/i.test(text);
  return numeric && seeTerms?'conflict':numeric?'numeric':seeTerms?'no-numeric':null;
}

const aprMention=/\b(?:APRs?|annual percentage rates?)\b/i;
const percentBeforeApr=/\b\d{1,3}(?:\.\d+)?\s*%\s*(?:(?:intro(?:ductory)?|promotional|regular|fixed|variable|purchase|balance transfer)\s+)*(?:APR|annual percentage rate)\b/i;
const percentAfterApr=/\b(?:APR|annual percentage rate)\s*(?:(?:that[’']s|is|of|at|currently|between|from|ranges?|ranging|starts?|starting|for purchases|on purchases|as low as)\s*)*[:–-]?\s*\d{1,3}(?:\.\d+)?\s*%/i;

export function liveAprDisplay(bullets:string[],summary?:AprDisplay):AprDisplay {
  const rateBullets=bullets.filter(b=>aprMention.test(b));
  if(summary==='numeric' || rateBullets.some(b=>percentBeforeApr.test(b) || percentAfterApr.test(b)))return 'numeric';
  if(summary!=='no-numeric' || rateBullets.some(b=>!/\bsee (?:rates (?:and|&) )?terms\b/i.test(b)))return 'unknown';
  return 'no-numeric';
}

// Selection uses the displayed rate and named PDP files. A copy mismatch never selects an easier PDF.
export function aprReference(sources:{fileKey:string;variant:AprVariant}[],configured:string,dated:boolean,display:AprDisplay,explicit:boolean) {
  const variants=sources.filter(s=>s.variant!==null);
  if(!variants.length)return null;
  if(display==='unknown')return {display,status:'unknown',fileKey:''};
  if(variants.some(s=>s.variant==='conflict'))return {display,status:'ambiguous',fileKey:''};
  const candidates=new Set(variants.filter(s=>s.variant===display).map(s=>s.fileKey));
  if(candidates.has(configured) && (explicit || candidates.size===1))return {display,status:'selected',fileKey:configured};
  // A separate offer launch can have its own files. Its effective date still controls which offer is approved.
  if(dated || candidates.size!==1)return {display,status:candidates.size===0?'missing':'ambiguous',fileKey:''};
  return {display,status:'selected',fileKey:[...candidates][0]};
}
