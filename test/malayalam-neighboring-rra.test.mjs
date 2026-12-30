import {test} from 'node:test';
import assert from 'node:assert/strict';
import {auditText,fixText,searchKey,clusterDuplicates} from '../dist/index.js';
const legacy='\u0D28\u0D4D\u0D31';
const stacked='\u0D7B\u0D4D\u0D31';
const ambiguous='\u0D28\u0D4D\u200D\u0D31';
const explicit='\u0D28\u0D4D\u200C\u0D31';
const side='\u0D7B\u0D31';
const options=[{}, {stripStrayZwnj:true,anusvaraToAnusvara:true,fixSpacing:true}];
test('Unicode 17 legacy no-joiner conjunct is search-equivalent only, original bytes retained',()=>{
  for(const p of ['', 'ആ', '📚', 'മാ📚']) for(const s of ['', 'ാ','ോ',' മലയാളം','📚']) {
    const input=p+legacy+s;
    const f=auditText(input).findings.filter(x=>x.ruleId==='ITA025');
    assert.equal(f.length,1);
    assert.equal(f[0].match,legacy);
    assert.equal(f[0].offset,p.length);
    assert.equal(f[0].length,3);
    assert.equal(f[0].severity,'info');
    assert.equal(f[0].fixClass,'report-only');
    for(const opt of options)assert.deepEqual(fixText(input,opt),{text:input,changes:[]});
    assert.equal(searchKey(input),searchKey(p+stacked+s));
    assert.equal(searchKey(input,{foldAnusvaraAllScripts:true,keepPunctuation:true}),searchKey(p+stacked+s,{foldAnusvaraAllScripts:true,keepPunctuation:true}));
  }
});
test('explicit visible candrakkala n-rra never word-final, neither folded nor fixed',()=>{
  for(const p of ['', 'ആ', '📚', 'മാ📚']) for(const s of ['', 'ാ','ോ',' മലയാളം','📚']) {
    const input=p+explicit+s;
    const findings=auditText(input).findings;
    assert.equal(findings.filter(x=>['ITA023','ITA024','ITA025'].includes(x.ruleId)).length,0);
    const info=findings.filter(x=>x.ruleId==='ITA011');
    assert.equal(info.length,1);assert.equal(info[0].offset,p.length+2);
    for(const opt of options)assert.deepEqual(fixText(input,opt),{text:input,changes:[]});
    assert.ok(searchKey(input).includes(explicit));
    assert.ok(searchKey(input,{foldAnusvaraAllScripts:true,keepPunctuation:true}).includes(explicit));
  }
});
test('only documented no-joiner / stacked forms cluster; explicit, side and ambiguous remain separate',()=>{
 const src=[legacy,stacked,ambiguous,explicit,side].map((text,i)=>({id:String(i),text}));
 assert.equal(new Set(src.map(x=>searchKey(x.text))).size,4);
 const groups=clusterDuplicates(src);
 assert.equal(groups.length,1);assert.equal(groups[0].kind,'encoding');
 assert.deepEqual(groups[0].members.map(x=>x.id),['0','1']);
 assert.equal(searchKey(ambiguous),ambiguous);
 assert.equal(searchKey(explicit),explicit);
 assert.equal(searchKey(side),side);
});
test('neighboring legacy chillus and modern forms have no ITA025 or unintended fix',()=>{
 const leads=['\u0D23','\u0D28','\u0D30','\u0D32','\u0D33','\u0D15'];
 for(const l of leads)for(const s of ['','\u0D31','\u0D30','\u0D2E','\u0D3E',' ','📚']){
  for(const j of ['','\u200D','\u200C']){
   const x=l+'\u0D4D'+j+s;
   assert.equal(auditText(x).findings.filter(f=>f.ruleId==='ITA025').length,x===legacy?1:0);
   assert.equal(fixText(fixText(x).text).text,fixText(x).text);
  }
 }
 for(const x of [stacked,side,'👩‍👩‍👧‍👧','می‌روم'])assert.deepEqual(fixText(x),{text:x,changes:[]});
});
