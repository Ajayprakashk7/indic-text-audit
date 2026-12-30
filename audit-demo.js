import {auditText} from './modules/audit.js';
import {fixText} from './modules/fix.js';
import {searchKey} from './modules/searchkey.js';
const $=id=>document.getElementById(id), samples={chillu:"അവന\u0d4d\u200d",nukta:"\u0958िला",clean:"അവൻ"};
function run(showFix=false){const text=$('input').value.slice(0,8000),r=auditText(text);$('result').replaceChildren();const status=document.createElement('strong');status.textContent=r.findings.length? r.findings.length+' finding(s)':'No findings in this sample';status.className=r.findings.length?'error':'good';$('result').append(status);for(const f of r.findings){const p=document.createElement('p');p.textContent=f.ruleId+' · '+f.severity+' · '+f.codepoints+'\n'+f.message;$('result').append(p);}$('key').textContent=searchKey(text);$('fixed').textContent=showFix?fixText(text).text:"No changes applied to your input.";}
$('samples').addEventListener('click',e=>{const k=e.target.dataset.sample;if(Object.hasOwn(samples,k)){$('input').value=samples[k];run();}});
$('audit').addEventListener('click',()=>run());$('fix').addEventListener('click',()=>run(true));$('input').value=samples.chillu;run();
