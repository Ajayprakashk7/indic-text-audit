import {auditText} from './modules/audit.js';
import {fixText} from './modules/fix.js';
import {searchKey} from './modules/searchkey.js';
const $=id=>document.getElementById(id), samples={chillu:"അവന\u0d4d\u200d",nukta:"\u0958िला",clean:"അവൻ"};
function run(showFix=false){
  const text=$('input').value.slice(0,8000),r=auditText(text);
  $('text-count').textContent=text.length+' / 8,000';
  $('source-codepoints').textContent=[...text].map(c=>'U+'+c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')).join(' ')||'No input';
  $('result').replaceChildren();const status=document.createElement('strong');
  status.textContent=!text?'Enter text to inspect':r.findings.length?r.findings.length+' finding(s)':'No findings in this sample';status.className=r.findings.length?'error':'good';$('result').append(status);
  for(const f of r.findings){const p=document.createElement('div'),head=document.createElement('b'),code=document.createElement('span'),desc=document.createElement('div');p.className='finding';head.textContent=f.ruleId+' · '+f.severity;code.textContent=f.codepoints;desc.textContent=f.message;p.append(head,code,desc);$('result').append(p);}
  $('key').textContent=searchKey(text);$('fixed').textContent=showFix?fixText(text).text:"No changes applied to your input.";
}
$('samples').addEventListener('click',e=>{const k=e.target.dataset.sample;if(Object.hasOwn(samples,k)){$('input').value=samples[k];document.querySelectorAll('#samples button').forEach(b=>b.setAttribute('aria-pressed',String(b===e.target)));run();}});
$('audit').addEventListener('click',()=>run());$('fix').addEventListener('click',()=>run(true));
$('input').addEventListener('input',()=>{document.querySelectorAll('#samples button').forEach(b=>b.setAttribute('aria-pressed','false'));run();});
$('input').value=samples.chillu;run();
