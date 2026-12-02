const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const path=require('node:path');
const {buildSync}=require('esbuild');
const code=buildSync({entryPoints:[path.resolve(__dirname,'../../../convex/lib/pdpCopy.ts')],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text;
const moduleCopy={exports:{}};vm.runInNewContext(code,{module:moduleCopy,exports:moduleCopy.exports,require});
const {compareHighlights:compare}=moduleCopy.exports;

test('only visual whitespace is folded; punctuation, code points, wording and order are exact',()=>{
  assert.equal(compare(['Your\n rewards\u00a0don’t expire.'],['Your rewards don’t expire.']).status,'match');
  const approved='Your rewards don’t expire.';
  for(const live of ['Your rewards dont expire.','Your rewards don\'t expire.','your rewards don’t expire.',
    'Your rewards don’t expire','Your rewards don’t expire!','Your rewards don’t\u200b expire.']) {
    const r=compare([approved],[live]);assert.equal(r.status,'mismatch');assert.equal(r.rows[0].expectedNumber,1);
    assert.equal(r.rows[0].parts.filter(p=>p.side!=='live').map(p=>p.value).join(''),approved);
    assert.equal(r.rows[0].parts.filter(p=>p.side!=='approved').map(p=>p.value).join(''),live);
  }
  const typo=compare([approved],['Your rewards dont expire.']);
  assert.equal(typo.rows[0].parts.find(p=>p.side==='approved').value,'’');
  assert.equal(compare(['A','B','C'],['C','B','A']).status,'mismatch');
  assert.equal(compare(['A','B','C'],['A','C']).rows[0].kind,'missing');
  assert.equal(compare(['A','C'],['A','B','C']).rows[0].kind,'extra');
  assert.equal(compare(['A','A'],['A']).rows[0].kind,'missing');
  for(const r of [[],[''],['   ']])assert.throws(()=>compare(r,r));
});
test('rate placeholders never pass and a missing apostrophe in a variable-rate sentence remains a copy failure',()=>{
  const ref=['X% Intro APR for XX billing cycles. The rate that’s currently XX.XX% - XX.XX% will apply.'];
  const live=['0% Intro APR for 15 billing cycles. The rate that’s currently 12.34% - 23.45% will apply.'];
  assert.equal(compare(ref,live).status,'rates');
  assert.equal(compare(ref,[live[0].replace('that’s','thats')]).status,'mismatch');
  assert.equal(compare(ref,[live[0].replace(' - ',' – ')]).status,'mismatch');
  assert.equal(compare(ref,[live[0].replace('12.34','12.3')]).status,'mismatch');
});
