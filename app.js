const $=s=>document.querySelector(s), app=$('#app');
// תג Powered by Netlify מוזרק על ידי Netlify ומסתיר את הניווט התחתון במובייל.
// כיבויו נעשה בהגדרות הפרויקט בחשבון Netlify; כאן רק מרימים את הניווט מעליו כל עוד הוא נראה.
(function(){
 const sync=()=>{
  const f=document.getElementById('nl-badge-frame');
  const visible=!!f&&getComputedStyle(f).display!=='none'&&getComputedStyle(f).visibility!=='hidden'&&f.getBoundingClientRect().height>0;
  document.body.classList.toggle('netlify-badge',visible);
 };
 sync();
 new MutationObserver(sync).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['style','class','hidden']});
 setInterval(sync,2000);
})();
// אחסון בטוח: במצב פרטי/מכסה מלאה localStorage עלול לזרוק — האתר לא ייפול בגלל זה
const store={
 get(k){try{return localStorage.getItem(k)}catch(_){return null}},
 set(k,v){try{localStorage.setItem(k,v)}catch(_){}},
 remove(k){try{localStorage.removeItem(k)}catch(_){}},
 json(k,fallback){try{const v=JSON.parse(store.get(k)||'null');return v??fallback}catch(_){return fallback}},
 array(k){const v=store.json(k,[]);return Array.isArray(v)?v.filter(x=>typeof x==='string'):[]}
};
let DATA=[], likes={}, comments={}, favs=new Set(store.array('haraayon-favs'));
const FULL={}, SEARCH={}; let searchLoaded=false, searchLoading=null, SOURCES=null;
async function loadIssue(id){
 if(FULL[id])return FULL[id];
 const r=await fetch('issues/'+id+'.json'); if(!r.ok)throw new Error(r.status);
 return FULL[id]=await r.json();
}
function ensureSearch(){
 if(searchLoaded)return Promise.resolve();
 if(!searchLoading)searchLoading=fetch('search.json').then(r=>r.json()).then(rows=>{
  rows.forEach(x=>SEARCH[x.id]=x); searchLoaded=true;
 }).catch(e=>{searchLoading=null;throw e});
 return searchLoading;
}
const byId=id=>DATA.find(x=>x.id===id);
const cfg=window.HARAAYON_CONFIG||{}, remote=!!(cfg.supabaseUrl&&cfg.supabaseAnonKey);
// ---- מדידת כניסות (Cloudflare Web Analytics / Google Analytics 4) ----
// נטען רק אם הוזן מזהה ב-config.js. בלי מזהה — שום סקריפט חיצוני לא נטען.
const analyticsOn=!!(cfg.cloudflareAnalyticsToken||cfg.gaMeasurementId);
(function initAnalytics(){
 if(cfg.cloudflareAnalyticsToken){
  const sc=document.createElement('script');sc.defer=true;
  sc.src='https://static.cloudflareinsights.com/beacon.min.js';
  sc.setAttribute('data-cf-beacon',JSON.stringify({token:cfg.cloudflareAnalyticsToken,spa:true}));
  document.head.appendChild(sc);
 }
 if(cfg.gaMeasurementId){
  const sc=document.createElement('script');sc.async=true;
  sc.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(cfg.gaMeasurementId);
  document.head.appendChild(sc);
  window.dataLayer=window.dataLayer||[];
  window.gtag=function(){dataLayer.push(arguments)};
  gtag('js',new Date());
  gtag('config',cfg.gaMeasurementId,{send_page_view:false});
 }
})();
let lastTrackedHash=null;
function trackPage(){
 if(!analyticsOn)return;
 const h=location.hash||'#/';
 if(h===lastTrackedHash)return;
 lastTrackedHash=h;
 // Cloudflare beacon עם spa:true עוקב אחרי שינויי נתיב בעצמו.
 if(cfg.gaMeasurementId&&window.gtag){
  gtag('event','page_view',{page_path:'/'+h,page_location:location.href,page_title:document.title});
 }
}
const clientId=store.get('haraayon-client')||(()=>{const id=Math.random().toString(36).slice(2);store.set('haraayon-client',id);return id})();
const esc=s=>String(s&&typeof s==='object'?(s.html||s.text||s.label||s.heading||''):s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const issueLabel=it=>it&&it.parsha?('פרשת '+it.parsha):((it&&it.holidays&&it.holidays[0])||'הרעיון השבועי');
const scrollBehavior=()=>SET.reduceMotion||matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
function saveLocal(){store.set('haraayon-likes',JSON.stringify(likes));store.set('haraayon-comments',JSON.stringify(comments));store.set('haraayon-favs',JSON.stringify([...favs]))}
async function sb(path,opts={}){const r=await fetch(cfg.supabaseUrl+'/rest/v1/'+path,{...opts,headers:{apikey:cfg.supabaseAnonKey,Authorization:'Bearer '+cfg.supabaseAnonKey,'Content-Type':'application/json',...(opts.headers||{})}});if(!r.ok)throw new Error(r.status);return r.status===204?null:r.json()}
async function loadSocial(){
 if(remote){try{
   const L=await sb('likes?select=issue_id,client_id');likes={};L.forEach(x=>{(likes[x.issue_id]=likes[x.issue_id]||[]).push(x.client_id)});
   const C=await sb('comments?select=*&order=created_at.asc');comments={};C.forEach(x=>{(comments[x.issue_id]=comments[x.issue_id]||[]).push(x)});
   return}catch(e){console.warn('social remote failed, local fallback',e)}}
 likes=store.json('haraayon-likes',{}); if(!likes||typeof likes!=='object'||Array.isArray(likes))likes={};
 comments=store.json('haraayon-comments',{}); if(!comments||typeof comments!=='object'||Array.isArray(comments))comments={};
}
const likeCount=id=>(likes[id]||[]).length, liked=id=>(likes[id]||[]).includes(clientId);
async function toggleLike(id){
 if(!remote)return;
 if(remote){try{
   if(liked(id))await sb(`likes?issue_id=eq.${id}&client_id=eq.${clientId}`,{method:'DELETE'});
   else await sb('likes',{method:'POST',body:JSON.stringify({issue_id:id,client_id:clientId})});
 }catch(e){alert('לא הצלחנו לשמור את הלייק, נסו שוב');return}}
 likes[id]=likes[id]||[];
 likes[id]=liked(id)?likes[id].filter(x=>x!==clientId):[...likes[id],clientId];
 updateLikeButtons(id);
}
function updateLikeButtons(id){
 document.querySelectorAll(`[data-like="${id}"]`).forEach(b=>{
  b.classList.toggle('on',liked(id));b.setAttribute('aria-pressed',liked(id));
  if(b.dataset.likeLabel)b.textContent=`${liked(id)?'♥':'♡'} ${likeCount(id)} לייקים`;
 });
}
function toggleFav(id){if(favs.has(id)){favs.delete(id);lastRemovedFav=id}else{favs.add(id);lastRemovedFav=null}saveLocal();
 document.querySelectorAll(`[data-fav="${id}"]`).forEach(b=>{
  b.classList.toggle('on',favs.has(id));b.setAttribute('aria-pressed',favs.has(id));
  if(b.dataset.favTitle){b.title=favs.has(id)?'הסר מהמועדפים':'הוסף למועדפים';b.setAttribute('aria-label',b.title)}
  if(b.dataset.favLabel)b.textContent=favs.has(id)?'★ הסר מהמועדפים':'☆ הוסף למועדפים';
 });
 if(location.hash==='#/favorites')render(true);
}
const pdfBusy=new Set();
async function downloadPdf(id){
 if(pdfBusy.has(id))return; pdfBusy.add(id);
 const it=byId(id); toast('פותח PDF…');const win=window.open('','_blank');
 try{
  const r=await fetch('pdfs-b64/'+id+'.txt');
  if(!r.ok)throw new Error(r.status);
  const b64=(await r.text()).trim();
  const bin=atob(b64),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  if(win){win.location.href=url}
  else{const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';
   document.body.appendChild(a);a.click();a.remove()}
  setTimeout(()=>URL.revokeObjectURL(url),120000);
 }catch(e){
  console.warn('pdf download failed',e);
  if(win)win.close();alert('פתיחת ה־PDF נכשלה. בדקו את החיבור ונסו שוב.');
 }finally{pdfBusy.delete(id)}
}
async function printPdf(id){
 if(pdfBusy.has(id))return; pdfBusy.add(id);
 toast('מכין להדפסה…');const win=window.open('','_blank');
 try{
  const r=await fetch('pdfs-b64/'+id+'.txt');
  if(!r.ok)throw new Error(r.status);
  const b64=(await r.text()).trim();
  const bin=atob(b64),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  if(win){win.location.href=url;
   const tryPrint=()=>{try{win.focus();win.print()}catch(e){}};
   win.addEventListener&&win.addEventListener('load',()=>setTimeout(tryPrint,600));
   setTimeout(tryPrint,1800);
  }else{const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';
   document.body.appendChild(a);a.click();a.remove()}
  setTimeout(()=>URL.revokeObjectURL(url),120000);
 }catch(e){
  console.warn('pdf print failed',e);
  if(win)win.close();alert('פתיחת ה־PDF להדפסה נכשלה. בדקו את החיבור ונסו שוב.');
 }finally{pdfBusy.delete(id)}
}

// ---- personal settings (saved in browser) ----
const DEFSET={fs:18,font:'serif',theme:'auto',width:820,lh:1.7,ws:0,align:'justify',showSummary:true,showCover:true,sort:'new',density:'normal',showReaderSummary:true,showTags:true,accent:'orange',bg:'cream',reduceMotion:false};
function sanitizeSettings(raw){
 const out={...DEFSET,...(raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{})};
 out.fs=Math.min(28,Math.max(15,+out.fs||DEFSET.fs));
 out.width=[680,820,980].includes(+out.width)?+out.width:DEFSET.width;
 out.lh=({1.6:1.55,1.85:1.7,2.1:1.9})[+out.lh]||Math.min(2.2,Math.max(1.4,+out.lh||DEFSET.lh));
 out.ws=Math.min(.3,Math.max(0,+out.ws||0));
 const enums={font:['serif','sans'],theme:['auto','light','dark'],sort:['new','old','likes'],
  density:['spacious','normal','compact'],align:['justify','right','center'],accent:['orange','burgundy','gold'],bg:['cream','white','darkpaper']};
 for(const k in enums)if(!enums[k].includes(out[k]))out[k]=DEFSET[k];
 if(out.sort==='likes'&&!remote)out.sort='new';
 for(const k of ['showSummary','showCover','showReaderSummary','showTags','reduceMotion'])out[k]=!!out[k];
 return out;
}
let SET=sanitizeSettings(store.json('haraayon-settings',{}));
function applySettings(){
 document.documentElement.style.setProperty('--fs',SET.fs+'px');
 document.documentElement.style.setProperty('--reader-w',SET.width+'px');
 document.documentElement.style.setProperty('--lh',SET.lh);
 document.documentElement.style.setProperty('--ws',SET.ws+'em');
 document.body.classList.toggle('align-right',SET.align==='right');
 document.body.classList.toggle('align-center',SET.align==='center');
 document.documentElement.style.setProperty('--read-font',SET.font==='sans'?'Heebo,system-ui,sans-serif':'"Frank Ruhl Libre",serif');
 const dark=SET.theme==='dark'||(SET.theme==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);
 document.body.classList.toggle('dark',dark);
 const themeMeta=document.querySelector('meta[name="theme-color"]');
 if(themeMeta)themeMeta.setAttribute('content',dark?'#171114':'#5b1220');
 document.body.classList.toggle('compact',SET.density==='compact');
 document.body.classList.toggle('spacious',SET.density==='spacious');
 document.body.classList.toggle('bg-white',SET.bg==='white');
 document.body.classList.toggle('bg-darkpaper',SET.bg==='darkpaper');
 document.body.classList.toggle('reduce-motion',!!SET.reduceMotion);
 document.documentElement.style.setProperty('--orange',SET.accent==='burgundy'?'#a8324a':SET.accent==='gold'?'#c9962e':'#e8913a');
 document.documentElement.style.setProperty('--orange-text',SET.accent==='burgundy'?'#a8324a':SET.accent==='gold'?'#8a6414':'#9c560e');
 store.set('haraayon-settings',JSON.stringify(SET));
}
function setSetting(k,v){
 if(['fs','width','lh','ws'].includes(k))v=+v;
 SET=sanitizeSettings({...SET,[k]:v});applySettings();
 if(k==='sort')filters.sort=SET.sort;
 const fsVal=$('#fsVal');if(fsVal)fsVal.textContent=SET.fs;
 toast('ההגדרה נשמרה');
}
function toast(t){let e=$('#toast');if(!e){e=document.createElement('div');e.id='toast';e.setAttribute('role','status');document.body.appendChild(e)}e.textContent=t;e.classList.add('show');clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove('show'),2200)}
async function copyText(t){
 try{
  if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(t);
  else{const ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';
   document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove()}
  toast('הועתק');
 }catch(_){toast('ההעתקה נכשלה')}
}
function resetSettings(){SET={...DEFSET};filters.sort=SET.sort;applySettings();render();
 const b=$('#resetSettingsBtn');if(b)b.focus();toast('ההגדרות אופסו')}
function exportSettings(){
 const blob=new Blob([JSON.stringify({settings:SET,favs:[...favs],booklet:[...booklet]},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);
 a.download='haraayon-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
async function importSettings(input){
 try{
  if(!input.files||!input.files[0])return;
  const d=JSON.parse(await input.files[0].text());
  if(!d||typeof d!=='object')throw new Error('bad file');
  if(d.settings)SET=sanitizeSettings(d.settings);
  if(Array.isArray(d.favs))favs=new Set(d.favs.filter(x=>typeof x==='string'));
  if(Array.isArray(d.booklet))booklet=new Set(d.booklet.filter(x=>typeof x==='string'));
  store.set('haraayon-booklet',JSON.stringify([...booklet]));
  saveLocal();applySettings();render();alert('הייבוא הושלם');
 }catch(e){alert('קובץ לא תקין')}finally{input.value=''}
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(SET.theme==='auto')applySettings()});
// ---- cover thumbnails (lazy, base64 text files) ----
const coverCache={};
const coverObs=('IntersectionObserver' in window)?new IntersectionObserver(es=>{es.forEach(e=>{
 if(!e.isIntersecting)return;coverObs.unobserve(e.target);loadCover(e.target);
})},{rootMargin:'300px'}):null;
function loadCover(el){
 const id=el.dataset.cover;if(!id||el.dataset.coverLoaded)return;el.dataset.coverLoaded='1';
 (async()=>{try{
  if(!coverCache[id]){const r=await fetch('covers-b64/'+id+'.txt');if(!r.ok)throw 0;
   const bin=atob((await r.text()).trim()),bytes=new Uint8Array(bin.length);
   for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
   coverCache[id]=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));}
  el.innerHTML=`<img src="${coverCache[id]}" alt="" loading="lazy">`;
 }catch(_){el.classList.add('cover-missing')}})();
}
function observeCovers(){document.querySelectorAll('[data-cover]').forEach(el=>coverObs?coverObs.observe(el):loadCover(el))}
// ---- search: normalization, prefixes, ranking, snippets ----
const FIN={'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'};
const norm=s=>String(s??'').replace(/[\u0591-\u05C7]/g,'').replace(/[״”„]/g,'"').replace(/[׳’‘`]/g,"'")
 .replace(/[ךםןףץ]/g,c=>FIN[c]).replace(/["']/g,'').replace(/\s+/g,' ').toLowerCase();
const PREFIXES=['וה','וב','ול','ומ','וש','ה','ו','ב','ל','מ','ש','כ'];
function tokenVariants(t){const v=new Set([t]);
 for(const p of PREFIXES)if(t.startsWith(p)&&t.length-p.length>=3)v.add(t.slice(p.length));
 return [...v]}
function parseQuery(q){
 q=q.trim();const phrases=[];q=q.replace(/"([^"]+)"/g,(_,p)=>{phrases.push(norm(p));return ' '});
 const clean=t=>t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
 return {phrases:phrases.map(clean).filter(t=>t.length>=2),tokens:q.split(/\s+/).map(x=>clean(norm(x))).filter(t=>t.length>=2)};
}
function countOcc(hay,needle){let n=0,i=0;while((i=hay.indexOf(needle,i))>=0){n++;i+=needle.length}return n}
const HEB=/[א-ת]/;
function wordPos(hay,v,from=0){
 // whole-word match; for terms of 3+ letters a single Hebrew prefix letter
 // (ה/ו/ב/ל/מ/ש/כ) attached in the text is allowed, e.g. השגחה in בהשגחה.
 // Short terms (לך) must be exact words, so מלך does not match.
 let i=from;
 while((i=hay.indexOf(v,i))>=0){
  const before=i?hay[i-1]:' ',after=hay[i+v.length]||' ';
  const endOk=!HEB.test(after);
  const startOk=!HEB.test(before)||(v.length>=3&&'הובלמשכ'.includes(before)&&!HEB.test(i>=2?hay[i-2]:' '));
  if(startOk&&endOk)return i;
  i+=v.length;
 }
 return -1;
}
const wordIn=(hay,v)=>wordPos(hay,v)>=0;
function scoreIssue(it,parsed){
 const title=norm(it.title),sub=norm(it.subtitle),sum=norm(it.summary),
  heads=norm((it.headings||[]).join(' ')),
  meta=norm([it.parsha,it.chumash,it.year,it.hebrewDate,it.gregorianDate,'גיליון '+it.issue,...(it.tags||[]),...(it.holidays||[])].join(' ')),
  body=SEARCH[it.id]?SEARCH[it.id].n:'';
 let score=0;
 if(it.parsha&&parsed.phrases.includes(norm(it.parsha)))score+=100;
 for(const ph of parsed.phrases){
  if(wordIn(title,ph))score+=60;else if(wordIn(heads,ph))score+=40;
  else if(wordIn(sub,ph)||wordIn(sum,ph))score+=30;
  else if(wordIn(body,ph)||wordIn(meta,ph))score+=15;else return -1;
 }
 for(const t of parsed.tokens){
  const vars=tokenVariants(t);let best=0;
  for(const v of vars){
   if(wordIn(title,v))best=Math.max(best,30);
   else if(wordIn(heads,v))best=Math.max(best,20);
   else if(wordIn(sub,v))best=Math.max(best,16);
   else if(wordIn(sum,v))best=Math.max(best,12);
   else if(wordIn(meta,v))best=Math.max(best,10);
   else if(wordIn(body,v))best=Math.max(best,4+Math.min(countOcc(body,v),6));
  }
  if(!best)return -1;score+=best;
 }
 return score;
}
function highlight(text,parsed){
 const terms=[...parsed.phrases,...parsed.tokens.flatMap(tokenVariants)]
  .filter(t=>t.length>=2).sort((a,b)=>b.length-a.length);
 if(!terms.length)return esc(text);
 const pat=t=>[...t].map(ch=>({'כ':'[כך]','מ':'[מם]','נ':'[נן]','פ':'[פף]','צ':'[צץ]'}[ch]||
   ch.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))).join('[\\u0591-\\u05C7"\'״׳]*');
 const re=new RegExp('('+terms.map(pat).join('|')+')','g');
 return String(text??'').split(re).map((part,i)=>i%2?'<mark>'+esc(part)+'</mark>':esc(part)).join('');
}
function normWithMap(text){
 // normalized text plus map from normalized index to original index
 let n='',map=[];
 for(let i=0;i<text.length;i++){
  const c=norm(text[i]);
  for(const ch of c){n+=ch;map.push(i)}
 }
 let n2='',map2=[];
 for(let i=0;i<n.length;i++){
  if(/\s/.test(n[i])&&n2.endsWith(' '))continue;
  n2+=/\s/.test(n[i])?' ':n[i];map2.push(map[i]);
 }
 return {n:n2,map:map2};
}
function searchSnippets(it,parsed){
 const text=(SEARCH[it.id]||{}).text||'',{n:ntext,map}=normWithMap(text),snips=[];let from=0;
 const terms=[...parsed.phrases,...parsed.tokens.flatMap(tokenVariants)].filter(t=>t.length>=2);
 for(let k=0;k<2;k++){
  let pos=-1;
  for(const t of terms){const i=wordPos(ntext,t,from);if(i>=0&&(pos<0||i<pos))pos=i}
  if(pos<0)break;
  const opos=map[pos]??pos;
  const a=Math.max(0,opos-90),b=Math.min(text.length,opos+130);
  snips.push((a>0?'…':'')+highlight(text.slice(a,b).trim(),parsed)+(b<text.length?'…':''));
  from=pos+160;
 }
 return snips;
}
let searchTimer=null;
function recentSearches(){const r=store.json('haraayon-recent',[]);return Array.isArray(r)?r.filter(x=>typeof x==='string'):[]}
function saveRecent(q){q=q.trim();if(q.length<2)return;
 const r=[q,...recentSearches().filter(x=>x!==q)].slice(0,6);
 store.set('haraayon-recent',JSON.stringify(r));}
function syncUrl(){
 const h=location.hash||'#/';
 if(!h.startsWith('#/all'))return;
 const params=new URLSearchParams();
 if(filters.q)params.set('q',filters.q);
 for(const k of ['year','chumash','parsha','holiday','tag'])if(filters[k])params.set(k,filters[k]);
 if(filters.sort&&filters.sort!==SET.sort)params.set('sort',filters.sort);
 const base='#/all';
 const qs=params.toString();
 history.replaceState(null,'',base+(qs?'?'+qs:''));
}
function readUrlState(){
 const h=location.hash||'';
 if(!h.startsWith('#/all'))return;
 const i=h.indexOf('?');
 const params=new URLSearchParams(i<0?'':h.slice(i+1));
 const next={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:SET.sort};
 for(const k of ['q','year','chumash','parsha','holiday','tag'])next[k]=params.get(k)||'';
 const sort=params.get('sort');
 if(['rel','new','old','likes'].includes(sort)&&!(sort==='likes'&&!remote))next.sort=sort;
 if(JSON.stringify(next)!==JSON.stringify(filters)){filters=next;shownCount=24;filterPick=''}
}
function onSearch(v){filters.q=v;shownCount=24;syncUrl();clearTimeout(searchTimer);
 /* pamphlet results first: topics/discover and recent searches step aside
    the moment typing starts, before the (short) debounce fires */
 const disc=$('.discover');if(disc)disc.hidden=filtersActive();
 const rec=$('#recentSearches');if(rec)rec.hidden=!!v.trim();
 searchTimer=setTimeout(()=>{saveRecent(v);renderList()},120)}
/* filters are added one at a time via the "+ הוספת מסנן" button;
   nothing is shown until the user asks for it */
let filterPick=''; // '' closed · 'menu' choosing a type · otherwise the type being added
const FILTER_TYPES=[['year','שנה'],['chumash','חומש'],['parsha','פרשה'],['holiday','מועד'],['tag','נושא']];
const PARSHA_ORDER=['בראשית','נח','לך לך','וירא','חיי שרה','תולדות','ויצא','וישלח','וישב','מקץ','ויגש','ויחי','שמות','וארא','בא','בשלח','יתרו','משפטים','תרומה','תצווה','כי תשא','תשא','ויקהל','פקודי','ויקרא','צו','שמיני','תזריע','מצורע','אחרי קדושים','אחרי מות','קדושים','אמור','בהר','בחוקותי','במדבר','נשא','בהעלותך','שלח','קורח','קרח','חוקת','בלק','פנחס','מטות מסעי','מטות','מסעי','דברים','ואתחנן','עקב','ראה','שופטים','כי תצא','תצא','כי תבוא','תבוא','ניצבים וילך','נצבים וילך','ניצבים','וילך','האזינו','וזאת הברכה'];
function yearVal(y){const v={'א':1,'ב':2,'ג':3,'ד':4,'ה':5,'ו':6,'ז':7,'ח':8,'ט':9,'י':10,'כ':20,'ך':20,'ל':30,'מ':40,'ם':40,'נ':50,'ן':50,'ס':60,'ע':70,'פ':80,'ף':80,'צ':90,'ץ':90,'ק':100,'ר':200,'ש':300,'ת':400};
 return [...String(y||'')].reduce((a,c)=>a+(v[c]||0),0)}
function filterCount(k,v){
 return DATA.filter(it=>{
  for(const key of ['year','chumash','parsha','holiday','tag']){
   if(key===k)continue;const f=filters[key];if(!f)continue;
   if(key==='holiday'&&!(it.holidays||[]).includes(f))return false;
   if(key==='tag'&&!(it.tags||[]).includes(f))return false;
   if(!['holiday','tag'].includes(key)&&it[key]!==f)return false;
  }
  return k==='year'?it.year===v:k==='chumash'?it.chumash===v:
   k==='parsha'?it.parsha===v:k==='holiday'?(it.holidays||[]).includes(v):(it.tags||[]).includes(v)}).length;
}
function filterVals(k){
 let vals;
 if(k==='chumash')vals=['בראשית','שמות','ויקרא','במדבר','דברים'].filter(c=>uniq('chumash').includes(c));
 else if(k==='parsha')vals=uniq('parsha').sort((a,b)=>{
   const ia=PARSHA_ORDER.indexOf(a),ib=PARSHA_ORDER.indexOf(b);
   return (ia<0?99:ia)-(ib<0?99:ib)||a.localeCompare(b,'he')});
 else if(k==='year')vals=uniq('year').sort((a,b)=>yearVal(b)-yearVal(a));
 else vals=uniq({holiday:'holidays',tag:'tags'}[k]).sort((a,b)=>filterCount(k,b)-filterCount(k,a));
 return vals;
}
function refreshSearchBar(focusSel){
 const el=$('#searchbar');
 if(el){el.innerHTML=searchBarInner();
  if(focusSel){const s=el.querySelector(focusSel);if(s)s.focus()}}
 renderList();
}
function toggleFilterMenu(){filterPick=filterPick==='menu'?'':'menu';refreshSearchBar()}
function pickFilterType(k){filterPick=k;refreshSearchBar('.filter-value')}
function setFilter(k,v){filters[k]=v;filterPick='';shownCount=24;syncUrl();render()}
function goFilter(k,v){filters={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:'rel'};filters[k]=v;filterPick='';shownCount=24;
 const target='#/all?'+k+'='+encodeURIComponent(v);
 if(location.hash===target)render();else location.hash=target}
function goTag(t){goFilter('tag',t)}
function removeFilter(k){filters[k]='';shownCount=24;syncUrl();render()}
function cancelFilterPick(){filterPick='';refreshSearchBar()}
let suggestItems=[],suggestSel=-1;
function suggestionsFor(q){
 q=norm(q.trim());if(q.length<2)return [];
 /* matching pamphlets first (newest first), then parsha/topic/other
    suggestions below them */
 const pamphlets=[],others=[],seen=new Set();
 const addOther=(label,kind,value)=>{const k=label+'|'+kind;if(label&&!seen.has(k)&&norm(label).includes(q)){seen.add(k);others.push({label,kind,value:value??label})}};
 [...DATA].reverse().forEach(it=>{
  const title=it.shortTitle||it.title||'';
  if(norm(title).includes(q)||(it.parsha&&norm('פרשת '+it.parsha).includes(q))||String(it.issue||'').startsWith(q))
   pamphlets.push({label:title||('גיליון '+it.issue),kind:'גיליון '+it.issue,value:it.id,issue:true});
 });
 DATA.forEach(it=>{if(it.parsha)addOther('פרשת '+it.parsha,'פרשה',it.parsha);
  (it.holidays||[]).forEach(h=>addOther(h,'מועד',h));
  (it.tags||[]).forEach(t=>addOther(t,'נושא',t));
  if(it.chumash)addOther('חומש '+it.chumash,'חומש',it.chumash);
  (it.headings||[]).forEach(h=>addOther(h,'כותרת ביניים'));
  if(it.storyCard&&it.storyCard.heading)addOther(it.storyCard.heading,'סיפור');
 });
 const top=pamphlets.slice(0,5);
 return [...top,...others.slice(0,8-top.length)];
}
function showSuggest(input){
 const box=$('#suggest');if(!box)return;
 suggestItems=suggestionsFor(input.value);suggestSel=-1;
 if(!suggestItems.length){box.hidden=true;return}
 box.innerHTML=suggestItems.map((x,i)=>`<button type="button" role="option" id="suggest-${i}" aria-selected="false" data-i="${i}" onmousedown="pickSuggest(${i})" onclick="pickSuggest(${i})"><span class="kind">${esc(x.kind)}</span>${esc(x.label)}</button>`).join('');
 box.hidden=false;
 input.setAttribute('aria-expanded','true');
}
function hideSuggest(){const b=$('#suggest');if(b)b.hidden=true;
 const input=$('#searchInput');if(input){input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')}}
function pickSuggest(i){
 const x=suggestItems[i];if(!x)return;hideSuggest();shownCount=24;
 if(x.issue){location.hash='#/issue/'+x.value;return}
 const kindMap={'פרשה':'parsha','חומש':'chumash','מועד':'holiday','נושא':'tag'};
 if(kindMap[x.kind]){filters={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:'rel'};filters[kindMap[x.kind]]=x.value;syncUrl();render();return}
 filters.q='"'+x.label.replace(/"/g,'')+'"';syncUrl();saveRecent(x.label);render();
 const input=$('#searchInput');if(input){input.value=filters.q;input.focus()}
}
function suggestKey(e,input){
 const box=$('#suggest');
 if(!box||box.hidden)return;
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();
  suggestSel=(suggestSel+(e.key==='ArrowDown'?1:-1)+suggestItems.length)%suggestItems.length;
  box.querySelectorAll('button').forEach((b,i)=>{b.classList.toggle('sel',i===suggestSel);b.setAttribute('aria-selected',i===suggestSel)});
  input.setAttribute('aria-activedescendant','suggest-'+suggestSel);
 }else if(e.key==='Enter'&&suggestSel>=0){e.preventDefault();pickSuggest(suggestSel)}
 else if(e.key==='Escape')hideSuggest();
}
function clearSearch(){filters={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:'rel'};filterPick='';syncUrl();render()}

// ---- hooks, reading progress, views (honest counts only) ----
const firstSentence=t=>{t=String(t||'').trim();const m=t.match(/^.{20,180}?[.!?׃](?=\s|$)/);return (m?m[0]:t.slice(0,160)).trim()};
const hookOf=it=>firstSentence((it.summaryParts&&it.summaryParts.article)||it.summary||it.title||'');
const readState=()=>{const v=store.json('haraayon-read',{});return v&&typeof v==='object'&&!Array.isArray(v)?v:{}};
function saveRead(id,patch){const all=readState();all[id]={...(all[id]||{}),...patch,at:Date.now()};store.set('haraayon-read',JSON.stringify(all))}
let views={},viewsRemote=false;
function localViews(){const v=store.json('haraayon-views',{});return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}
async function loadViews(){
 if(remote){try{const rows=await sb('views?select=issue_id,count');views={};rows.forEach(r=>views[r.issue_id]=+r.count||0);viewsRemote=true;return}catch(e){console.warn('views remote unavailable',e)}}
 views=localViews();viewsRemote=false;
}
async function countView(id){
 if(sessionStorage.getItem('haraayon-viewed-'+id))return;
 try{sessionStorage.setItem('haraayon-viewed-'+id,'1')}catch(_){}
 if(remote){try{await sb('rpc/count_view',{method:'POST',body:JSON.stringify({p_issue_id:id})});views[id]=(views[id]||0)+1;viewsRemote=true;return}catch(e){console.warn('count_view failed',e)}}
 const v=localViews();v[id]=(+v[id]||0)+1;store.set('haraayon-views',JSON.stringify(v));views=v;viewsRemote=false;
}
function popularItems(n=6){return DATA.filter(x=>(views[x.id]||0)>0).sort((a,b)=>(views[b.id]-views[a.id])||b.issue-a.issue).slice(0,n)}
function popularSection(){
 const picks=[700,699,693,630,582,569].map(n=>DATA.find(x=>x.issue===n)).filter(Boolean);
 const items=picks.length?picks:[...DATA].reverse().slice(0,6);
 return `<section class="mag-sec"><div class="mag-head"><h2>הכי פופולריים</h2><span>העלונים שאהבתם</span></div>
 <ol class="popular-list">${items.map((it,i)=>`<li><a href="#/issue/${it.id}"><b>${i+1}</b><span><strong>${esc(issueLabel(it))} · גיליון ${it.issue}</strong><small>${esc(it.shortTitle||it.title)}</small></span></a></li>`).join('')}</ol></section>`;
}
function topicTiles(){
 const skip=new Set(['שבת','הרבי']);
 const counts={};DATA.forEach(x=>(x.tags||[]).forEach(t=>{if(!skip.has(t))counts[t]=(counts[t]||0)+1}));
 return Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,8)
  .map(([t,n])=>`<button type="button" class="topic-tile" data-tag="${esc(t)}" onclick="goTag(this.dataset.tag)"><b>${esc(t)}</b><span>${n} עלונים</span></button>`).join('');
}
function coverShelf(items){
 return `<div class="cover-shelf" aria-label="מדף חזיתות">${items.map(it=>`<a class="shelf-item" href="#/issue/${it.id}">${it.cover?`<span class="shelf-cover" data-cover="${it.id}"></span>`:''}<b>${esc(issueLabel(it))}</b><small>גיליון ${it.issue} · ${esc(it.year)}</small></a>`).join('')}</div>`;
}


function summaryPartsHtml(it){
 const p=it.summaryParts||{};
 const rows=[['הרעיון',p.article||it.summary||''],['פתגם המלך',p.pitgam||''],['הסיפור',p.story||'']];
 return rows.filter(([,v])=>v&&String(v).trim())
  .map(([label,v])=>`<p class="sum-part"><b class="sum-head">${label}</b> ${esc(v)}</p>`).join('');
}

function card(it,i=0,snips=null){
 if(Array.isArray(snips))snips=snips.filter(x=>x&&(typeof x==='string'?x.trim():(x.html||(x.text||'').trim())));
 const hl=filters.q.trim()?('?hl='+encodeURIComponent(filters.q.trim())):'';
 return `<article class="card poster">
  ${SET.showCover&&it.cover?`<a class="poster-cover" data-cover="${it.id}" href="#/issue/${it.id}" aria-label="חזית גיליון ${it.issue}"></a>`:''}
  <div class="card-inner">
  <div class="card-top"><span class="issue">גיליון ${it.issue??''}</span>
   <div class="parsha">${esc(issueLabel(it))}</div>
   <div class="heb">${[it.hebrewDate,it.year,it.readingMinutes?'כ־'+it.readingMinutes+' דקות':''].filter(Boolean).map(esc).join(' · ')}</div></div>
  <div class="card-body"><h3>${esc(it.shortTitle||it.title||'הרעיון השבועי')}</h3>
   ${snips&&snips.length?snips.map(x=>`<a class="snip" href="#/issue/${it.id}${hl}">${typeof x==='object'?(x.html||esc(x.text||'')):x}</a>`).join('')
    :`<p class="hook">${esc(hookOf(it))}</p>${SET.showSummary?`<details class="card-sum"><summary>תקציר מלא</summary><div class="card-summary">${summaryPartsHtml(it)}<div class="ai-note">נוצר באמצעות AI</div></div></details>`:''}`}
   ${SET.showTags&&(it.tags||[]).length?`<div class="tags">${it.tags.filter(t=>t!=='שבת'&&t!=='הרבי').slice(0,3).map(t=>`<button type="button" class="tag" data-tag="${esc(t)}" onclick="goTag(this.dataset.tag)" aria-label="סינון לפי נושא ${esc(t)}">${esc(t)}</button>`).join('')}</div>`:''}</div>
  <div class="card-actions"><a class="btn burg" href="#/issue/${it.id}">לקריאה</a>
   <button class="iconbtn" onclick="downloadPdf('${it.id}')" title="PDF מקורי" aria-label="הורדת PDF גיליון ${it.issue}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 13h6M9 17h6"/></svg></button>
   <button class="iconbtn ${favs.has(it.id)?'on':''}" data-fav="${it.id}" data-fav-title="1" aria-pressed="${favs.has(it.id)}" title="${favs.has(it.id)?'הסר מהמועדפים':'הוסף למועדפים'}" aria-label="${favs.has(it.id)?'הסר מהמועדפים':'הוסף למועדפים'}" onclick="toggleFav('${it.id}')">★</button>
   ${remote?`<button class="iconbtn ${liked(it.id)?'on':''}" data-like="${it.id}" aria-pressed="${liked(it.id)}" title="לייק" aria-label="לייק" onclick="toggleLike('${it.id}')">♥</button>`:''}</div>
  </div></article>`;
}
let booklet=new Set(store.array('haraayon-booklet'));
function saveBooklet(){store.set('haraayon-booklet',JSON.stringify([...booklet]))}
function toggleBooklet(id){booklet.has(id)?booklet.delete(id):booklet.add(id);
 saveBooklet();
 document.querySelectorAll(`[data-booklet="${id}"]`).forEach(b=>{
  b.classList.toggle('on',booklet.has(id));b.setAttribute('aria-pressed',booklet.has(id));
  if(b.textContent.includes('חוברת'))b.textContent=booklet.has(id)?'✓ בחוברת':'חוברת';
  b.title=booklet.has(id)?'הסרה מהחוברת':'הוספה לחוברת';});
 toast(booklet.has(id)?'נוסף לחוברת ('+booklet.size+')':'הוסר מהחוברת ('+booklet.size+')');}
const uniq=k=>[...new Set(DATA.flatMap(x=>Array.isArray(x[k])?x[k]:[x[k]]).filter(Boolean))];
let filters={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:SET.sort};
let lastParsed=null;
function filtered(){
 let r=DATA.filter(it=>{
  if(filters.year&&it.year!==filters.year)return false;
  if(filters.chumash&&it.chumash!==filters.chumash)return false;
  if(filters.parsha&&it.parsha!==filters.parsha)return false;
  if(filters.tag&&!(it.tags||[]).includes(filters.tag))return false;
  if(filters.holiday&&!(it.holidays||[]).includes(filters.holiday))return false;
  return true});
 const q=filters.q.trim();
 lastParsed=null;
 if(q){
  if(/^\d+$/.test(q))return r.filter(it=>it.issue===+q);
  const parsed=parseQuery(q);
  if(!parsed.phrases.length&&!parsed.tokens.length)return [];
  // multi-word query: if the exact phrase exists anywhere, search the phrase
  // (so לך לך finds the parsha, not every לך in the archive)
  if(!parsed.phrases.length&&parsed.tokens.length>=2){
   const phrase=parsed.tokens.join(' ');
   const phraseParsed={phrases:[phrase],tokens:[]};
   if(r.some(it=>scoreIssue(it,phraseParsed)>=0))parsed.phrases=[phrase],parsed.tokens=[];
  }
  lastParsed=parsed;
  r=r.map(it=>({it,score:scoreIssue(it,parsed)})).filter(x=>x.score>=0)
     .sort((a,b)=>b.score-a.score||b.it.issue-a.it.issue).map(x=>x.it);
  if(filters.sort==='new')r=[...r].sort((a,b)=>b.issue-a.issue);
  else if(filters.sort==='old')r=[...r].sort((a,b)=>a.issue-b.issue);
  else if(filters.sort==='likes')r=[...r].sort((a,b)=>likeCount(b.id)-likeCount(a.id));
  return r;
 }
 if(filters.sort==='new')r=[...r].reverse();
 if(filters.sort==='likes')r=[...r].sort((a,b)=>likeCount(b.id)-likeCount(a.id));
 return r;
}
function searchBarInner(){
 const active=FILTER_TYPES.filter(([k])=>filters[k]);
 const available=FILTER_TYPES.filter(([k])=>!filters[k]);
 const pickLabel=(FILTER_TYPES.find(([k])=>k===filterPick)||[])[1];
 return `
  <div class="search-wrap"><input type="search" id="searchInput" autocomplete="off" aria-label="חיפוש בארכיון" role="combobox" aria-expanded="false" aria-controls="suggest" aria-autocomplete="list" placeholder="חיפוש: מילה, \"ביטוי מדויק\", או מספר גיליון…" value="${esc(filters.q)}"
   oninput="onSearch(this.value);showSuggest(this)" onfocus="showSuggest(this)" onblur="setTimeout(hideSuggest,180)"
   onkeydown="suggestKey(event,this)"><div class="suggest" id="suggest" role="listbox" aria-label="הצעות חיפוש" hidden></div></div>
  ${available.length?`<button type="button" class="btn ghost addfilter" aria-expanded="${filterPick!==''}" onclick="toggleFilterMenu()">＋ הוספת מסנן</button>`:''}
  <select aria-label="מיון" onchange="filters.sort=this.value;shownCount=24;syncUrl();renderList()">
   <option value="rel" ${filters.sort==='rel'?'selected':''}>לפי רלוונטיות</option>
   <option value="new" ${filters.sort==='new'?'selected':''}>מהחדש לישן</option>
   <option value="old" ${filters.sort==='old'?'selected':''}>מהישן לחדש</option>
   ${remote?`<option value="likes" ${filters.sort==='likes'?'selected':''}>הכי אהובים</option>`:''}</select>
  <button class="btn ghost clearbtn" id="clearSearchBtn" onclick="clearSearch()" ${filtersActive()?'':'hidden'}>ניקוי חיפוש</button>
  ${filterPick==='menu'?`<div class="filter-menu" role="group" aria-label="בחירת סוג מסנן">${available.map(([k,label])=>`<button type="button" class="chip" onclick="pickFilterType('${k}')">${label}</button>`).join('')}</div>`:''}
  ${pickLabel?`<div class="filter-pick"><label for="filterValue">${pickLabel}:</label>
   <select id="filterValue" class="filter-value" onchange="if(this.value)setFilter('${filterPick}',this.value)">
    <option value="">בחירת ${pickLabel}…</option>
    ${filterVals(filterPick).map(v=>`<option value="${esc(v)}">${esc(v)} (${filterCount(filterPick,v)})</option>`).join('')}</select>
   <button type="button" class="btn ghost" onclick="cancelFilterPick()">ביטול</button></div>`:''}
  ${recentSearches().length?`<div class="recent" id="recentSearches" ${filters.q?'hidden':''}>חיפושים אחרונים: ${recentSearches().map(q=>`<button type="button" data-q="${esc(q)}" onclick="filters.q=this.dataset.q;shownCount=24;syncUrl();refreshSearchBar('#searchInput')">${esc(q)}</button>`).join('')}</div>`:''}
  ${active.length?`<div class="active-filters">${active.map(([k,label])=>`<span class="active-chip">${label}: ${esc(filters[k])}<button type="button" aria-label="הסרת מסנן ${label}" onclick="removeFilter('${k}')">✕</button></span>`).join('')}</div>`:''}`;
}
function searchBar(){return `<div class="searchbar" id="searchbar">${searchBarInner()}</div>`}
let shownCount=24;
const filtersActive=()=>!!(filters.q.trim()||filters.year||filters.chumash||filters.parsha||filters.tag||filters.holiday);
function renderList(){
 const el=$('#list');if(!el)return;
 const clearBtn=$('#clearSearchBtn');if(clearBtn)clearBtn.hidden=!filtersActive();
 const recent=$('#recentSearches');if(recent)recent.hidden=!!filters.q;
 const disc=$('.discover');if(disc)disc.hidden=filtersActive();
 if(filters.q.trim()&&!/^\d+$/.test(filters.q.trim())&&!searchLoaded){
  el.innerHTML='<div class="loading">מחפש בכל העלונים…</div>';
  ensureSearch().then(renderList).catch(()=>{el.innerHTML='<div class="empty">החיפוש נכשל, נסו שוב.</div>'});
  return;
 }
 const isHome=(location.hash||'#/')==='#/'||location.hash==='';
 const latest=$('#latest');
 if(isHome&&!filtersActive()){el.innerHTML='';if(latest)latest.style.display='';observeCovers();return}
 if(latest)latest.style.display='none';
 const r=filtered();
 const q=filters.q.trim(),parsed=lastParsed;
 const page=isHome?r:r.slice(0,shownCount);
 el.innerHTML=r.length?`<p class="sub" role="status">${q?`נמצאו ${r.length} עלונים עבור „${esc(q)}”`:`נמצאו ${r.length} עלונים`}</p><div class="grid">${page.map((it,i)=>card(it,i,parsed?searchSnippets(it,parsed):null)).join('')}</div>${page.length<r.length?`<div style="text-align:center;margin-top:22px"><button class="btn" onclick="shownCount+=24;renderList()">הצגת עוד עלונים (${r.length-page.length} נוספים)</button></div>`:''}`
  :`<div class="empty">לא נמצאו עלונים לפי החיפוש הזה.<p>נסו מילה קצרה יותר, בלי מרכאות, או בחרו נושא:</p><div class="topic-grid">${topicTiles()}</div><br><button class="btn" onclick="clearSearch()">ניקוי החיפוש</button></div>`;
 observeCovers();
}
function hebrewNumeral(n){
 const ones=['','א','ב','ג','ד','ה','ו','ז','ח','ט'],tens=['','י','כ','ל'];
 if(n===15)return 'ט״ו'; if(n===16)return 'ט״ז';
 const t=tens[Math.floor(n/10)],o=ones[n%10];
 if(!o)return t+'׳'; if(!t)return o+'׳'; return t+'״'+o;
}
function nextShabbat(){
 const d=new Date(); d.setHours(12,0,0,0);
 d.setDate(d.getDate()+((6-d.getDay()+7)%7||7));
 let heb=''; try{const parts=new Intl.DateTimeFormat('he-u-ca-hebrew',{day:'numeric',month:'long'}).formatToParts(d);
  const day=+parts.find(x=>x.type==='day').value,month=parts.find(x=>x.type==='month').value;
  heb=hebrewNumeral(day)+' '+month}catch(_){}
 const iso=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const match=DATA.find(x=>x.gregorianDate===iso);
 return {date:d,heb,iso,match};
}

function home(){
 if(!DATA.length){app.innerHTML='<div class="empty">אין עלונים בארכיון עדיין.</div>';return}
 const latest=DATA[DATA.length-1],ns=nextShabbat(),gate=ns.match||latest;
 const reads=readState();
 const cont=Object.entries(reads).map(([id,r])=>({it:byId(id),r})).filter(x=>x.it&&x.r.pct>2&&x.r.pct<98).sort((a,b)=>b.r.at-a.r.at)[0];
 const storyIt=[...DATA].reverse().find(x=>x.storyCard);
 const pitIt=[...DATA].reverse().find(x=>x.pitgamCard);
 const chumashim=['בראשית','שמות','ויקרא','במדבר','דברים'].map(c=>[c,DATA.filter(x=>x.chumash===c).length]).filter(([,n])=>n);
 const holCounts={};DATA.forEach(x=>(x.holidays||[]).forEach(h=>holCounts[h]=(holCounts[h]||0)+1));
 const holidays=Object.entries(holCounts).sort((a,b)=>b[1]-a[1]).slice(0,6);
 app.innerHTML=`
 <section class="gate">
  <span class="gate-ghost" aria-hidden="true">${gate.issue}</span>
  ${gate.cover?`<a class="gate-cover" data-cover="${gate.id}" href="#/issue/${gate.id}" aria-label="חזית גיליון ${gate.issue}"></a>`:''}
  <div class="gate-body">
   <div class="kicker">${ns.match?'העלון לשבת הקרובה':'הגיליון האחרון'} · ${esc(issueLabel(gate))} · ${esc(gate.hebrewDate||ns.heb)} ${esc(gate.year||'')}</div>
   <h1>${esc(gate.title||'הרעיון השבועי')}</h1>
   <blockquote>${esc(hookOf(gate))}</blockquote>
   <div class="gate-actions"><a class="btn" href="#/issue/${gate.id}">לקריאת העלון</a>
   <button type="button" class="btn gate-pdf" onclick="downloadPdf('${gate.id}')">PDF להדפסה</button></div>
   <p class="gate-meta">גיליון ${gate.issue} · כ־${gate.readingMinutes||''} דקות קריאה · הרעיון, פתגם המלך וסיפור</p>
  </div>
 </section>
 <nav class="section-cards" aria-label="מדורי האתר">
  <a class="section-card" href="#/all"><span class="sc-icon" aria-hidden="true">⌕</span><b>חיפוש</b><span>${DATA.length} עלונים · מילה, פרשה, נושא</span></a>
  <a class="section-card" href="#/stories"><span class="sc-icon" aria-hidden="true">✦</span><b>סיפורים</b><span>${DATA.filter(x=>x.storyCard).length} סיפורים שבועיים</span></a>
  <a class="section-card" href="#/pitgamim"><span class="sc-icon" aria-hidden="true">♛</span><b>פתגמי המלך</b><span>${DATA.filter(x=>x.pitgamCard).length} פתגמים מהרבי</span></a>
  <a class="section-card" href="#/timeline"><span class="sc-icon" aria-hidden="true">◷</span><b>מפת הארכיון</b><span>לפי שנים, עם חסרים</span></a>
  <a class="section-card" href="#/shelf"><span class="sc-icon" aria-hidden="true">★</span><b>המדף שלי</b><span>המשך קריאה ומועדפים</span></a>
 </nav>
 ${cont?`<section class="continue-card"><div><b>המשך קריאה</b><span>${esc(issueLabel(cont.it))} · גיליון ${cont.it.issue} · קראת ${Math.round(cont.r.pct)}%</span></div><a class="btn burg" href="#/issue/${cont.it.id}?resume=1">המשך</a></section>`:''}
 ${(()=>{const byYear={};DATA.forEach(x=>{(byYear[x.year]=byYear[x.year]||[]).push(x)});
   const years=Object.keys(byYear).sort((a,b)=>yearVal(b)-yearVal(a));
   const have=new Set(DATA.map(x=>x.issue)),missing=(Math.max(...have)-Math.min(...have)+1)-have.size;
   return `<section class="archive-map"><div class="mag-head"><h2>מפת הארכיון</h2><a href="#/timeline">לציר הזמן המלא ←</a></div>
   <div class="map-years">${years.map(y=>{const items=byYear[y];const cover=items[items.length-1];
     return `<a class="map-year" href="#/timeline"><span class="map-cover" data-cover="${cover.id}"></span><b>${esc(y)}</b><span>${items.length} עלונים · גיליונות ${items[0].issue}–${items[items.length-1].issue}</span><i style="width:${Math.round(items.length/DATA.length*100)}%"></i></a>`}).join('')}</div>
   <p class="map-missing">${missing} גיליונות חסרים בטווח, מסומנים במפה · <a href="#/missing">לרשימת החסרים</a></p></section>`})()}
 ${popularSection()}
 ${storyIt?`<section class="mag-sec"><div class="mag-head"><h2>סיפור השבוע</h2><a href="#/stories">כל הסיפורים ←</a></div>
  <a class="story-feature" href="#/issue/${storyIt.id}?sec=story"><h3>${esc(storyIt.storyCard.heading||'הסיפור השבועי')}</h3><p>${esc(storyIt.storyCard.opening)}</p><span>גיליון ${storyIt.issue} · ${esc(issueLabel(storyIt))} · לקריאת הסיפור ←</span></a></section>`:''}
 ${pitIt?`<section class="pitgam-strip"><div class="kicker">♛ פתגם המלך</div>
  <h3 class="pitgam-title">${esc(pitIt.pitgamCard.heading||'')}</h3>
  <blockquote id="pitgamFull">${esc(pitIt.pitgamCard.full||pitIt.pitgamCard.opening)}</blockquote>
  <div class="pitgam-actions">
   <button type="button" onclick="copyFullSection('${pitIt.id}','pitgamCard')">העתקה</button>
   <button type="button" onclick="shareFullSection('${pitIt.id}','pitgamCard')"><span class="wa-icon" aria-hidden="true">✆</span> שיתוף</button>
   <button type="button" onclick="openShareSheet('${pitIt.id}','pitgam')">כרטיס מעוצב</button>
   <a href="#/issue/${pitIt.id}?sec=pitgam">גיליון ${pitIt.issue} ←</a>
  </div></section>`:''}
 <section class="mag-sec"><div class="mag-head"><h2>לפי נושא</h2><a href="#/all">חיפוש ←</a></div><div class="topic-grid">${topicTiles()}</div></section>
 <section class="mag-sec"><div class="mag-head"><h2>מדף החזיתות</h2><a href="#/timeline">מפת הארכיון ←</a></div>${coverShelf([...DATA].reverse().slice(0,14))}</section>
 <section class="mag-sec two-col">
  <div><div class="mag-head"><h2>לפי חומש</h2></div><div class="tile-list">${chumashim.map(([c,n])=>`<button type="button" data-c="${c}" onclick="goFilter('chumash',this.dataset.c)"><b>חומש ${c}</b><span>${n} עלונים</span></button>`).join('')}</div></div>
  <div><div class="mag-head"><h2>לפי מועד</h2></div><div class="tile-list">${holidays.map(([h,n])=>`<button type="button" data-h="${esc(h)}" onclick="goFilter('holiday',this.dataset.h)"><b>${esc(h)}</b><span>${n} עלונים</span></button>`).join('')}</div></div>
 </section>
 <section class="mag-sec"><div class="mag-head"><h2>האחרונים שיצאו</h2><a href="#/all">לכל העלונים ←</a></div>
 <div class="grid">${[...DATA].reverse().filter(x=>x.id!==gate.id).slice(0,6).map(it=>card(it)).join('')}</div></section>
 <p class="home-stats">${DATA.length} עלונים · גיליונות ${DATA[0].issue}–${latest.issue} · ${DATA.filter(x=>x.storyCard).length} סיפורים · ${DATA.filter(x=>x.pitgamCard).length} פתגמי המלך</p>`;
 observeCovers();
}

function all(){
 const holCounts={};DATA.forEach(x=>(x.holidays||[]).forEach(h=>holCounts[h]=(holCounts[h]||0)+1));
 const holidays=Object.entries(holCounts).sort((a,b)=>b[1]-a[1]).slice(0,6);
 app.innerHTML=`<h2 class="section">חיפוש וגילוי</h2><p class="sub">מילה, ביטוי, פרשה, נושא או מספר גיליון</p>${searchBar()}
 ${!filtersActive()?`<div class="discover"><h3>נושאים</h3><div class="topic-grid">${topicTiles()}</div>
 <h3>מועדים</h3><div class="quick-links">${holidays.map(([h,n])=>`<button type="button" class="chip" data-h="${esc(h)}" onclick="setFilter('holiday',this.dataset.h)">${esc(h)} · ${n}</button>`).join('')}</div></div>`:''}
 <div id="list"></div>`;ensureSearch().catch(()=>{});renderList();
}
function parenSmall(t){let out='',depth=0,start=-1;for(let i=0;i<t.length;i++){const c=t[i];if(c==='('){if(depth===0)start=i;depth++}else if(c===')'&&depth>0){depth--;if(depth===0&&start>=0){out+='<span class="paren">'+esc(t.slice(start,i+1))+'</span>';start=-1;continue}}if(depth===0)out+=esc(c)}if(start>=0)out+=esc(t.slice(start));return out}
function paras(ps){return ps.map(p=>`<p>${parenSmall(String(p))}</p>`).join('')}
async function reader(id){
 const idx=DATA.findIndex(x=>x.id===id),cat=DATA[idx];
 if(!cat){app.innerHTML='<div class="empty">העלון לא נמצא.<br><a class="btn burg" href="#/all">לחיפוש בארכיון</a></div>';return}
 app.innerHTML='<div class="loading">טוען עלון…</div>';
 let it; try{it=await loadIssue(id)}catch(e){
  if(location.hash.slice(8).split('?')[0]===id)
   app.innerHTML='<div class="empty">לא הצלחנו לטעון את העלון.<br><button class="btn burg" onclick="render()">ניסיון חוזר</button></div>';
  return}
 if(location.hash.slice(8).split('?')[0]!==id)return;
 countView(id);
 const prev=DATA[idx-1],next=DATA[idx+1];
 it.article=it.article||[];it.pitgam=it.pitgam||[];it.story=it.story||[];it.dedications=it.dedications||[];
 const heads=[...it.article,...it.pitgam,...it.story].map(x=>x.heading).filter(Boolean);
 let hid=0;
 const secHtml=(secs,boxTitle,anchor)=>secs.map((sec,si)=>{
  const h=sec.heading?`<h${boxTitle?3:2} id="sec-${hid++}">${esc(sec.heading)}</h${boxTitle?3:2}>`:'';
  const inner=h+paras(sec.paragraphs);
  return boxTitle?`<div class="box"${si===0&&anchor?` id="sec-${anchor}"`:''}><span class="box-title">${boxTitle}</span>${inner}</div>`:inner;
 }).join('');
 const sameParsha=cat.parsha?DATA.filter(x=>x.parsha===cat.parsha&&x.id!==id):[];
 const related=DATA.filter(x=>x.id!==id&&x.parsha!==cat.parsha)
  .map(x=>({x,n:(x.tags||[]).filter(t=>(cat.tags||[]).includes(t)).length}))
  .filter(r=>r.n>=2).sort((a,b)=>b.n-a.n).slice(0,4).map(r=>r.x);
 const resumeAt=+store.get('haraayon-pos-'+id)||0;
 const urlParams=new URLSearchParams((location.hash.split('?')[1]||''));
 const reportUrl='https://github.com/BRODshlomo1/haraayon-hashavui/issues/new?title='+
  encodeURIComponent('טעות בגיליון '+cat.issue)+'&body='+
  encodeURIComponent('גיליון '+cat.issue+' ('+(cat.parsha||'')+'):\n\n');
 app.innerHTML=`<article class="reader">
 <p class="back-row"><button type="button" class="btn ghost" onclick="goBack()">→ חזרה</button><button type="button" class="btn burg print-btn" onclick="printPdf('${id}')" aria-label="הדפסת העלון"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>הדפסת העלון</button></p>
 <div class="reader-head"><div class="parsha">${esc(issueLabel(cat))}</div>
 <div class="meta">${['גיליון '+cat.issue,cat.hebrewDate,cat.year,cat.gregorianDate?cat.gregorianDate.split('-').reverse().join('.'):'',cat.readingMinutes?'כ־'+cat.readingMinutes+' דקות קריאה':''].filter(Boolean).map(esc).join(' · ')}</div></div>
 <h1>${esc(it.title)}</h1>${it.subtitle?`<p class="subtitle">${esc(it.subtitle)}</p>`:''}
 ${SET.showReaderSummary&&(it.summaryParts||it.summary)?`<div class="summary"><div class="sum-title">תקציר</div>${summaryPartsHtml({...cat,...it})}<div class="ai-note">נוצר באמצעות AI</div></div>`:''}
 ${(()=>{const mins=a=>Math.max(1,Math.round(a.reduce((n,x)=>n+(x.paragraphs||[]).join(' ').length,0)/900));
  const doors=[['הרעיון','article',it.article],['פתגם המלך','pitgam',it.pitgam],['הסיפור','story',it.story]].filter(([, ,a])=>a.length);
  return `<nav class="doors" aria-label="מדורי העלון">${doors.map(([l,k,a])=>`<button type="button" onclick="document.getElementById('sec-${k}')?.scrollIntoView({behavior:scrollBehavior()})"><b>${l}</b><span>כ־${mins(a)} דקות</span></button>`).join('')}</nav>
  <div class="read-progress" id="readProgress" aria-label="התקדמות קריאה">
   <div class="rp-track">${doors.map(([l,k])=>`<span class="rp-seg" data-seg="${k}"><i></i><small>${l}</small></span>`).join('')}</div>
   <div class="rp-label" id="rpLabel">התחלתם לקרוא</div></div>`})()}
 <div class="ornament">✦ ✦ ✦</div>
 <nav class="float-actions" aria-label="פעולות בעלון">
  <button type="button" data-fav="${id}" data-fav-title="1" aria-pressed="${favs.has(id)}" class="${favs.has(id)?'on':''}" title="${favs.has(id)?'הסר מהמועדפים':'הוסף למועדפים'}" aria-label="${favs.has(id)?'הסר מהמועדפים':'הוסף למועדפים'}" onclick="toggleFav('${id}')"><span aria-hidden="true">★</span><small>מועדפים</small></button>
  <button type="button" title="שיתוף" aria-label="שיתוף" onclick="shareIssue('${id}')"><span aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></span><small>שיתוף</small></button>
  <button type="button" title="צבע רקע" aria-label="צבע רקע" onclick="cycleBg()"><span aria-hidden="true">◐</span><small>רקע</small></button>
  <button type="button" id="textBtn" title="עיצוב טקסט" aria-label="עיצוב טקסט" aria-expanded="false" aria-controls="textPanel" onclick="toggleTextPanel(event)"><span aria-hidden="true">א</span><small>טקסט</small></button>
  ${remote?`<button type="button" data-like="${id}" aria-pressed="${liked(id)}" class="${liked(id)?'on':''}" title="לייק" aria-label="לייק" onclick="toggleLike('${id}')">♥<small>לייק</small></button>`:''}
 </nav>
 <div class="text-panel" id="textPanel" hidden role="group" aria-label="עיצוב טקסט">
  <div class="tp-row"><span>גודל טקסט</span>
   <span class="tp-font"><button type="button" aria-label="הקטנת טקסט" onclick="bumpFont(-1)">א−</button><b id="tpFs">${SET.fs}</b><button type="button" aria-label="הגדלת טקסט" onclick="bumpFont(1)">א+</button></span></div>
  <label class="tp-row tp-slider"><span>מרווח שורות <b id="tpLh">${SET.lh.toFixed(2)}</b></span>
   <input type="range" min="1.4" max="2.2" step="0.05" value="${SET.lh}" aria-label="מרווח בין שורות" oninput="setTextSetting('lh',this.value)"></label>
  <label class="tp-row tp-slider"><span>מרווח מילים <b id="tpWs">${Math.round(SET.ws*100)}%</b></span>
   <input type="range" min="0" max="0.3" step="0.01" value="${SET.ws}" aria-label="מרווח בין מילים" oninput="setTextSetting('ws',this.value)"></label>
  <div class="tp-row"><span>יישור פסקאות</span>
   <button type="button" class="tp-align" id="tpAlign" onclick="cycleAlign()" aria-label="החלפת יישור פסקאות">${alignLabel()}</button></div>
 </div>
 ${resumeAt>600&&!urlParams.get('hl')&&!urlParams.get('sec')?`<p class="sub" style="text-align:center"><button type="button" class="btn ghost resume-btn" onclick="resumeReading(${resumeAt})">המשך מהמקום שעצרת ↓</button></p>`:''}
 ${heads.length>1?`<div class="toc"><button type="button" class="toc-head" aria-expanded="false" aria-controls="tocList" onclick="toggleToc(this)"><span class="toc-title">☰ תוכן העניינים</span><span class="toc-hint">לחצו לפתיחה</span><span class="toc-chev" aria-hidden="true">⌄</span></button><ol id="tocList" hidden>${heads.map((h,i)=>`<li><button type="button" class="toc-link" onclick="jumpToHeading(${i})">${esc(h)}</button></li>`).join('')}</ol></div>`:''}
 ${it.incomplete?'<p class="sub" style="text-align:center">שים לב: בקובץ המקורי נמצא עמוד אחד בלבד.</p>':''}
 <div class="paper" id="paper">
  <div id="sec-article">${secHtml(it.article)}</div>
  ${cat.headings&&cat.headings.length>2?`<blockquote class="pull-quote">${esc(cat.headings[Math.floor(cat.headings.length/2)])}</blockquote>`:''}
  ${secHtml(it.pitgam,'פתגם המלך','pitgam')}
  ${secHtml(it.story,'הסיפור השבועי','story')}
  ${it.dedications.length?`<div class="dedication">${it.dedications.map(esc).join('<br>')}</div>`:''}
 </div>
  ${cat.tags&&cat.tags.length?`<div class="tags reader-tags">${cat.tags.filter(t=>t!=='שבת'&&t!=='הרבי').map(t=>`<button type="button" class="tag" data-tag="${esc(t)}" onclick="goTag(this.dataset.tag)" aria-label="סינון לפי נושא ${esc(t)}">${esc(t)}</button>`).join('')}</div>`:''}
  <p class="finish-line" id="finishLine" hidden>✓ סיימתם את גיליון ${cat.issue}</p>
  ${sameParsha.length||related.length?`<div class="related">
  ${sameParsha.length?`<h3>פרשת ${esc(cat.parsha)} בשנים אחרות</h3>${sameParsha.map(x=>`<a class="rel-card" href="#/issue/${x.id}">${x.cover?`<span data-cover="${x.id}"></span>`:''}<span>גיליון ${x.issue} · ${esc(x.hebrewDate||'')} ${esc(x.year)}<br><b>${esc(x.shortTitle||x.title)}</b></span></a>`).join('')}`:''}
  ${related.length?`<h3>עלונים קשורים</h3>${related.map(x=>`<a class="rel-card" href="#/issue/${x.id}">${x.cover?`<span data-cover="${x.id}"></span>`:''}<span>גיליון ${x.issue} · ${esc(issueLabel(x))} · ${esc(x.hebrewDate||'')} ${esc(x.year||'')}<br><b>${esc(x.shortTitle||x.title)}</b></span></a>`).join('')}`:''}
 </div>`:''}
 <div class="prevnext">
  ${prev?`<a class="pn-card" href="#/issue/${prev.id}">${prev.cover?`<span data-cover="${prev.id}"></span>`:''}<span><small>→ העלון הקודם · גיליון ${prev.issue} · ${esc(prev.hebrewDate||'')} ${esc(prev.year||'')}</small><b>${esc(issueLabel(prev))}</b><em>${esc(prev.shortTitle||prev.title)}</em></span></a>`:'<span></span>'}
  ${next?`<a class="pn-card" href="#/issue/${next.id}">${next.cover?`<span data-cover="${next.id}"></span>`:''}<span><small>העלון הבא · גיליון ${next.issue} · ${esc(next.hebrewDate||'')} ${esc(next.year||'')} ←</small><b>${esc(issueLabel(next))}</b><em>${esc(next.shortTitle||next.title)}</em></span></a>`:'<span></span>'}
 </div>
 ${remote?`<section class="comments"><h2>תגובות</h2>
  <div id="clist">${(comments[id]||[]).map(c=>`<div class="comment"><b>${esc(c.name||'אורח')}</b> <time>${new Date(c.created_at).toLocaleDateString('he-IL')}</time><div>${esc(c.body)}</div></div>`).join('')||'<p class="sub">עדיין אין תגובות. היו הראשונים.</p>'}</div>
  <input id="cname" aria-label="השם שלכם" placeholder="השם שלכם (לא חובה)">
  <textarea id="cbody" rows="3" aria-label="תגובה" placeholder="כתבו תגובה על העלון…"></textarea>
  <button class="btn burg" onclick="addComment('${id}')">שליחת תגובה</button>
 </section>`:''}
 </article>`;
 document.title=`גיליון ${cat.issue} · ${issueLabel(cat)} — הרעיון השבועי`;
 if(commentDraft&&$('#cbody')){$('#cbody').value=commentDraft.body;if($('#cname'))$('#cname').value=commentDraft.name}
 const hl=urlParams.get('hl'),sec=urlParams.get('sec');
 if(sec==='story'||sec==='pitgam'){
  const target=document.getElementById('sec-'+sec);
  if(target){target.scrollIntoView({block:'start'});target.classList.add('sec-flash');
   setTimeout(()=>target.classList.remove('sec-flash'),2600)}
 }else if(urlParams.get('resume')&&resumeAt>0)scrollTo({top:resumeAt});
 else if(hl)highlightInPaper(hl);
 observeCovers();updateProgress();
}
function toggleToc(btn){const list=document.getElementById('tocList');if(!list)return;
 const open=list.hidden;list.hidden=!open;btn.setAttribute('aria-expanded',open);
 btn.classList.toggle('open',open);
 const hint=btn.querySelector('.toc-hint');if(hint)hint.textContent=open?'לחצו לסגירה':'לחצו לפתיחה'}
function jumpToHeading(i){const el=document.getElementById('sec-'+i);if(!el)return;
 el.scrollIntoView({behavior:scrollBehavior(),block:'start'});
 el.classList.add('sec-flash');setTimeout(()=>el.classList.remove('sec-flash'),2600)}
function resumeReading(at){const max=document.documentElement.scrollHeight-innerHeight;
 scrollTo({top:Math.min(at,Math.max(0,max)),behavior:scrollBehavior()})}
function highlightInPaper(q){
 const paper=$('#paper');if(!paper)return;
 const parsed=parseQuery(q);
 const terms=[...parsed.phrases,...parsed.tokens.flatMap(tokenVariants)].filter(t=>t.length>=2);
 const walker=document.createTreeWalker(paper,NodeFilter.SHOW_TEXT);
 let node;
 while(node=walker.nextNode()){
  const n=norm(node.textContent);
  for(const t of terms){
   const i=wordPos(n,t);
   if(i>=0){
    const {map}=normWithMap(node.textContent);
    const a=map[i]??i,b=map[Math.min(i+t.length,map.length-1)]??a+t.length;
    const mark=document.createElement('mark');
    const mid=node.splitText(a);mid.splitText(Math.max(1,b-a));
    mark.textContent=mid.textContent;mid.replaceWith(mark);
    mark.scrollIntoView({block:'center',behavior:scrollBehavior()});
    return;
   }
  }
 }
}
async function addComment(id){
 const body=$('#cbody').value.trim(),name=$('#cname').value.trim()||'אורח';
 if(!body)return;
 const c={issue_id:id,name,body,created_at:new Date().toISOString()};
 if(remote){try{await sb('comments',{method:'POST',body:JSON.stringify({issue_id:id,name,body})})}catch(e){alert('שליחת התגובה נכשלה');return}}
 (comments[id]=comments[id]||[]).push(c);if(!remote)saveLocal();render();
}
function shareIssue(id){openShareSheet(id,'issue')}

async function fullSectionText(id,key){
 const it=byId(id);if(!it)return '';
 const kind=key==='storyCard'?'story':'pitgam';
 const label=kind==='story'?'הסיפור השבועי':'פתגם המלך';
 let heading=(it[key]&&it[key].heading)||label;
 let body=(it[key]&&(it[key].full||''))||'';
 if(!body){
  try{const d=await (await fetch('issues/'+id+'.json')).json();
   const secs=d[kind]||[]; if(secs[0]&&secs[0].heading)heading=secs[0].heading;
   body=secs.flatMap(x=>x.paragraphs||[]).join('\n\n');
  }catch(_){body=(it[key]&&it[key].opening)||''}
 }
 const url=new URL('issue/'+id+'.html?sec='+kind,location.href).href;
 return heading+'\n\n'+body+'\n\n— הרעיון השבועי, גיליון '+it.issue+' · '+issueLabel(it)+'\n'+url;
}
async function copyFullSection(id,key){copyText(await fullSectionText(id,key))}
async function shareFullSection(id,key){
 const text=await fullSectionText(id,key);
 window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener');
}

// ---- שיתוף מעוצב: כרטיס תמונה בסגנון ספוטיפיי ----
let shareState=null;
function shareData(it,kind){
 const url=kind==='issue'?new URL('issue/'+it.id+'.html',location.href).href
  :new URL('issue/'+it.id+'.html?sec='+kind,location.href).href;
 if(kind==='story')return{label:'הסיפור השבועי',title:it.storyCard?.heading||'הסיפור השבועי',
  excerpt:it.storyCard?.opening||'',url};
 if(kind==='pitgam')return{label:'פתגם המלך',title:it.pitgamCard?.heading||'פתגם המלך',
  excerpt:it.pitgamCard?.full||it.pitgamCard?.opening||'',url};
 return{label:issueLabel(it),title:it.title,excerpt:hookOf(it),url};
}
const coverImgCache={};
function withTimeout(promise,ms){
 return Promise.race([promise,new Promise(r=>setTimeout(()=>r(null),ms))]);
}
async function coverImage(id){
 // עם גבול זמן: אם טעינת השער או פענוחו נתקעים, הכרטיס יוצא בלי תמונה
 // במקום להיתקע על „יוצר כרטיס…”.
 if(coverImgCache[id])return coverImgCache[id];
 try{
  if(!coverCache[id]){
   const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),1500);
   let r;try{r=await fetch('covers-b64/'+id+'.txt',{signal:ctrl.signal})}finally{clearTimeout(timer)}
   if(!r.ok)return null;
   const bin=atob((await r.text()).trim()),bytes=new Uint8Array(bin.length);
   for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
   coverCache[id]=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));}
  const img=new Image();
  const loaded=new Promise(res=>{img.onload=()=>res(img);img.onerror=()=>res(null);img.src=coverCache[id]});
  const ok=await withTimeout(loaded,1500);
  if(ok)coverImgCache[id]=ok;
  return ok;
 }catch(_){return null}
}
function wrapLines(ctx,text,maxW,maxLines){
 const words=String(text||'').replace(/\s+/g,' ').trim().split(' '),lines=[];let line='';
 for(const w of words){
  const t=line?line+' '+w:w;
  if(ctx.measureText(t).width>maxW&&line){lines.push(line);line=w;if(lines.length===maxLines)break}
  else line=t;
 }
 if(lines.length<maxLines&&line)lines.push(line);
 if(lines.length===maxLines){
  let last=lines[maxLines-1];
  while(ctx.measureText(last+'…').width>maxW&&last.includes(' '))last=last.slice(0,last.lastIndexOf(' '));
  lines[maxLines-1]=last+'…';
 }
 return lines;
}
const SHARE_STYLES=[
 {id:'burgundy',name:'בורדו',swatch:'#7a1f2b'},
 {id:'cream',name:'בהיר',swatch:'#f3dfc2'},
 {id:'orange',name:'כתום',swatch:'#e07b24'},
 {id:'cover',name:'שער גדול',swatch:'#fdf6ec'},
 {id:'quote',name:'ציטוט',swatch:'#4a0f1c'}
];
function shareStyle(){
 const v=store.get('haraayon-share-style');
 return SHARE_STYLES.some(x=>x.id===v)?v:'burgundy';
}
function drawCover(x,img,cx,cy,cw,ch,r){
 x.save();x.shadowColor='rgba(0,0,0,.35)';x.shadowBlur=38;x.shadowOffsetY=14;
 x.fillStyle='#fdf6ec';x.beginPath();if(x.roundRect)x.roundRect(cx,cy,cw,ch,r);else x.rect(cx,cy,cw,ch);x.fill();x.restore();
 if(img){x.save();x.beginPath();if(x.roundRect)x.roundRect(cx,cy,cw,ch,r);else x.rect(cx,cy,cw,ch);x.clip();
  const sc=Math.max(cw/img.width,ch/img.height),dw=img.width*sc,dh=img.height*sc;
  x.drawImage(img,cx+(cw-dw)/2,cy+(ch-dh)/2,dw,dh);x.restore();}
}
function cardFooter(x,W,H,accent,main){
 x.strokeStyle=accent;x.lineWidth=3;
 x.beginPath();x.moveTo(72,H-118);x.lineTo(W-72,H-118);x.stroke();
 x.direction='rtl';x.textAlign='right';x.fillStyle=accent;x.font='700 36px Georgia,serif';
 x.fillText('הרעיון השבועי',W-72,H-58);
 x.direction='ltr';x.textAlign='left';x.fillStyle=main;x.font='400 32px Georgia,serif';
 x.fillText('haraayon-hashavui.netlify.app',72,H-58);
}
async function makeShareCard(it,kind,styleId){
 const d=shareData(it,kind),W=1080,H=1350,style=styleId||shareStyle();
 const cv=document.createElement('canvas');cv.width=W;cv.height=H;
 const x=cv.getContext('2d');
 const img=await coverImage(it.id);
 const palettes={
  burgundy:{bg:['#4a0f1c','#7a1f2b','#c25e1e'],accent:'#f6c177',main:'#fdf6ec',soft:'rgba(253,246,236,.9)',glow:'rgba(255,214,170,.14)'},
  cream:{bg:['#fdf6ec','#f7e8d2','#eed3ae'],accent:'#a8541a',main:'#5a1a24',soft:'rgba(90,26,36,.85)',glow:'rgba(194,94,30,.14)'},
  orange:{bg:['#8a3c0d','#c25e1e','#e8913a'],accent:'#ffe3b3',main:'#fffaf2',soft:'rgba(255,250,242,.92)',glow:'rgba(255,227,179,.18)'}
 };
 x.direction='rtl';x.textAlign='right';
 if(style==='cover'){
  x.fillStyle='#fdf6ec';x.fillRect(0,0,W,H);
  x.fillStyle='#7a1f2b';x.font='700 46px Georgia,serif';
  x.fillText('הרעיון השבועי',W-72,86);
  x.fillStyle='#a8541a';x.font='400 32px Georgia,serif';
  x.fillText(d.label+' · גיליון '+it.issue,W-72,134);
  drawCover(x,img,(W-640)/2,170,640,905,24);
  x.fillStyle='#5a1a24';x.font='700 52px Georgia,serif';
  wrapLines(x,d.title,W-144,1).forEach(l=>x.fillText(l,W-72,1168));
  cardFooter(x,W,H,'#a8541a','#5a1a24');
 }else if(style==='quote'){
  const g=x.createLinearGradient(0,0,W,H);
  g.addColorStop(0,'#fdf6ec');g.addColorStop(1,'#f0d9b8');
  x.fillStyle=g;x.fillRect(0,0,W,H);
  x.fillStyle='#7a1f2b';x.font='700 46px Georgia,serif';
  x.fillText('הרעיון השבועי',W-72,86);
  x.fillStyle='#a8541a';x.font='400 34px Georgia,serif';
  x.fillText(d.label+' · גיליון '+it.issue,W-72,138);
  x.fillStyle='rgba(194,94,30,.35)';x.font='700 220px Georgia,serif';
  x.fillText('”',W-60,360);
  let y=330;
  x.fillStyle='#4a0f1c';x.font='700 62px Georgia,serif';
  wrapLines(x,d.excerpt||d.title,W-180,7).forEach(l=>{x.fillText(l,W-90,y);y+=88});
  y+=24;x.fillStyle='#7a1f2b';x.font='700 44px Georgia,serif';
  wrapLines(x,d.title,W-180,2).forEach(l=>{x.fillText(l,W-90,y);y+=58});
  if(img)drawCover(x,img,72,H-430,190,269,14);
  cardFooter(x,W,H,'#a8541a','#5a1a24');
 }else{
  const p=palettes[style]||palettes.burgundy;
  const g=x.createLinearGradient(0,0,W,H);
  g.addColorStop(0,p.bg[0]);g.addColorStop(.55,p.bg[1]);g.addColorStop(1,p.bg[2]);
  x.fillStyle=g;x.fillRect(0,0,W,H);
  x.fillStyle=p.glow;
  x.beginPath();x.arc(120,180,300,0,7);x.fill();
  x.beginPath();x.arc(1010,1180,360,0,7);x.fill();
  x.fillStyle=p.accent;x.font='700 44px Georgia,serif';
  x.fillText('הרעיון השבועי',W-72,84);
  x.fillStyle=p.soft;x.font='400 30px Georgia,serif';
  x.fillText('עלון שבועי בדרכי החסידות',W-72,128);
  const cw=430,ch=608,cx=W-72-cw,cy=168;
  drawCover(x,img,cx,cy,cw,ch,22);
  x.fillStyle=p.accent;x.font='700 38px Georgia,serif';
  wrapLines(x,d.label,430,2).forEach((l,i)=>x.fillText(l,cx-48,250+i*50));
  x.fillStyle=p.main;x.font='700 92px Georgia,serif';
  x.fillText('גיליון '+it.issue,cx-48,430);
  x.font='400 36px Georgia,serif';x.fillStyle=p.soft;
  x.fillText((it.hebrewDate||'')+' '+(it.year||''),cx-48,492);
  let y=880;
  x.fillStyle=p.main;x.font='700 64px Georgia,serif';
  wrapLines(x,d.title,W-144,2).forEach(l=>{x.fillText(l,W-72,y);y+=78});
  y+=6;x.fillStyle=p.soft;x.font='400 40px Georgia,serif';
  wrapLines(x,d.excerpt,W-144,3).forEach(l=>{x.fillText(l,W-72,y);y+=56});
  cardFooter(x,W,H,p.accent,p.main);
 }
 let blob=await withTimeout(new Promise(res=>cv.toBlob(res,'image/png')),3000);
 if(!blob){ // נפילה: JPEG דרך dataURL, אם toBlob נתקע או נכשל
  const bin=atob(cv.toDataURL('image/jpeg',.92).split(',')[1]),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  blob=new Blob([bytes],{type:'image/jpeg'});
 }
 return {blob,data:d,style};
}
async function renderShareCard(wrap,it,kind,style){
 const preview=wrap.querySelector('.share-preview');
 preview.innerHTML='<span class="share-loading">יוצר כרטיס…</span>';
 const ib=wrap.querySelector('#shareImgBtn');
 ib.disabled=true;
 const {blob,data}=await makeShareCard(it,kind,style);
 if(!document.getElementById('shareSheet'))return;
 if(shareState?.url)URL.revokeObjectURL(shareState.url);
 const url=URL.createObjectURL(blob);
 shareState={blob,url,it,kind,data,style};
 preview.innerHTML=`<img src="${url}" alt="כרטיס שיתוף מעוצב לגיליון ${it.issue}">`;
 ib.disabled=false;
 ib.onclick=shareCardImage;
 wrap.querySelectorAll('.share-style-btn').forEach(b=>{
  const on=b.dataset.style===style;
  b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
 });
}
async function openShareSheet(id,kind){
 const it=byId(id);if(!it)return;
 closeShareSheet();
 const style=shareStyle();
 const wrap=document.createElement('div');wrap.id='shareSheet';wrap.className='share-sheet';
 wrap.innerHTML=`<div class="share-backdrop" onclick="closeShareSheet()"></div>
  <div class="share-box" role="dialog" aria-modal="true" aria-label="שיתוף מעוצב">
   <button type="button" class="share-x" aria-label="סגירה" onclick="closeShareSheet()">✕</button>
   <h3>שיתוף מעוצב</h3>
   <div class="share-styles" role="group" aria-label="סגנון הכרטיס">
    ${SHARE_STYLES.map(s=>`<button type="button" class="share-style-btn${s.id===style?' on':''}" data-style="${s.id}" aria-pressed="${s.id===style}"><span class="share-swatch" style="background:${s.swatch}"></span>${s.name}</button>`).join('')}
   </div>
   <div class="share-preview"><span class="share-loading">יוצר כרטיס…</span></div>
   <div class="share-btns">
    <button type="button" class="btn burg share-wide" id="shareImgBtn" disabled>שיתוף תמונה וקישור</button>
    ${kind==='issue'
      ?`<button type="button" class="btn ghost share-wide" onclick="shareIssueText('${id}')">שיתוף רגיל</button>`
      :`<button type="button" class="btn ghost" onclick="shareFullSection('${id}','${kind}Card')">שיתוף רגיל בוואטסאפ</button>`}
    ${kind==='issue'?''
      :`<button type="button" class="btn ghost share-wide" onclick="copyFullSection('${id}','${kind}Card')">העתקת טקסט מלא</button>`}
   </div></div>`;
 document.body.appendChild(wrap);
 document.body.style.overflow='hidden';
 wrap.querySelectorAll('.share-style-btn').forEach(b=>b.onclick=async()=>{
  store.set('haraayon-share-style',b.dataset.style);
  try{await renderShareCard(wrap,it,kind,b.dataset.style)}
  catch(e){console.warn(e);wrap.querySelector('.share-preview').innerHTML='<span class="share-loading">יצירת הכרטיס נכשלה</span>'}
 });
 try{await renderShareCard(wrap,it,kind,style)}
 catch(e){console.warn(e);wrap.querySelector('.share-preview').innerHTML='<span class="share-loading">יצירת הכרטיס נכשלה</span>'}
}
function closeShareSheet(){
 const el=document.getElementById('shareSheet');if(el)el.remove();
 document.body.style.overflow='';
 if(shareState?.url)URL.revokeObjectURL(shareState.url);
 shareState=null;
}
async function shareCardImage(){
 if(!shareState)return;
 const {blob,it,data}=shareState;
 const file=new File([blob],'haraayon-'+it.issue+'.png',{type:'image/png'});
 const text=data.title+'\n'+data.label+' · גיליון '+it.issue+' — הרעיון השבועי';
 const textWithUrl=text+'\n'+data.url;
 if(navigator.share){
  // תמונה + טקסט + קישור יחד. הקישור רק בשדה url, לא גם בתוך הטקסט,
  // אחרת המכשיר מחבר את שניהם והקישור מופיע פעמיים
  const payloads=[
   {files:[file],title:data.title,text,url:data.url},
   {files:[file],title:data.title,text:textWithUrl}
  ];
  for(const payload of payloads){
   if(navigator.canShare&&!navigator.canShare(payload))continue;
   try{await navigator.share(payload);return}
   catch(e){if(e.name==='AbortError')return}
  }
 }
 downloadCardImage();copyText(textWithUrl);
 toast('התמונה ירדה והקישור הועתק');
}
function downloadCardImage(){
 if(!shareState)return;
 const a=document.createElement('a');a.href=shareState.url;
 a.download='haraayon-'+shareState.it.issue+'.png';
 document.body.appendChild(a);a.click();a.remove();
}
function shareIssueText(id){
 const it=byId(id);if(!it)return;
 const url=new URL('issue/'+id+'.html',location.href).href;
 const text='„'+hookOf(it)+'”\n'+issueLabel(it)+' · גיליון '+it.issue+' — '+it.title+'\nהרעיון השבועי';
 if(navigator.share)navigator.share({title:it.title,text,url}).catch(()=>{});
 else copyText(text+'\n'+url);
}

function goTop(){window.scrollTo({top:0,left:0,behavior:document.body.classList.contains('reduce-motion')?'auto':'smooth'})}
function cycleBg(){
 const order=['cream','white','darkpaper'];
 const cur=SET.bg==='darkpaper'?'darkpaper':SET.bg==='white'?'white':'cream';
 const next=order[(order.indexOf(cur)+1)%order.length];
 setSetting('bg',next);
 toast(next==='cream'?'רקע דף':next==='white'?'רקע לבן':'רקע כהה');
}
function reportIssue(id){
 const it=byId(id);if(!it)return;
 copyText('דיווח על טעות — הרעיון השבועי, גיליון '+it.issue+' ('+issueLabel(it)+'):\n');
 toast('הדיווח הועתק, אפשר להדביק ולשלוח');
}
function randomIssue(){if(!DATA.length)return;
 const cur=location.hash.slice(8).split('?')[0];
 let it=DATA[Math.floor(Math.random()*DATA.length)];
 if(DATA.length>1&&it.id===cur)it=DATA[(DATA.indexOf(it)+1)%DATA.length];
 location.hash='#/issue/'+it.id}
let secFilter={q:'',year:'',parsha:''},lastSecKind='';
function secBar(kind){
 const years=filterVals('year'),parshas=filterVals('parsha');
 return `<div class="searchbar">
  <div class="search-wrap"><input type="search" aria-label="חיפוש ב${kind==='story'?'סיפורים':'פתגמים'}" placeholder="חיפוש…" value="${esc(secFilter.q)}"
   oninput="secFilter.q=this.value;renderSecList('${kind}')"></div>
  <select aria-label="שנה" onchange="secFilter.year=this.value;renderSecList('${kind}')">
   <option value="">כל השנים</option>${years.map(y=>`<option ${secFilter.year===y?'selected':''}>${esc(y)}</option>`).join('')}</select>
  <select aria-label="פרשה" onchange="secFilter.parsha=this.value;renderSecList('${kind}')">
   <option value="">כל הפרשות</option>${parshas.map(y=>`<option ${secFilter.parsha===y?'selected':''}>${esc(y)}</option>`).join('')}</select>
 </div><div id="secList"></div>`;
}
function renderSecList(kind){
 const el=$('#secList');if(!el)return;
 const key=kind==='story'?'storyCard':'pitgamCard';
 const q=norm(secFilter.q);
 const r=[...DATA].reverse().filter(x=>x[key]&&(x[key].opening||x[key].heading))
  .filter(x=>!secFilter.year||x.year===secFilter.year)
  .filter(x=>!secFilter.parsha||x.parsha===secFilter.parsha)
  .filter(x=>!q||norm(x[key].heading+' '+(x[key].full||x[key].opening)+' '+x.parsha).includes(q));
 el.innerHTML=r.length?`<p class="sub" role="status">${r.length} תוצאות</p><div class="clean-list">${r.map(it=>{
  const c=it[key],label=kind==='story'?'הסיפור השבועי':'פתגם המלך';
  const txt=(c.heading?c.heading+'\n':'')+c.opening+'\n— הרעיון השבועי, גיליון '+it.issue;
  return `<article class="clean-card">
   <a class="clean-open" href="#/issue/${it.id}?sec=${kind}"><h3>${esc(c.heading||label)}</h3>
   <p>${esc(kind==='pitgam'?(c.full||c.opening):c.opening)}${kind==='story'&&c.opening.length>=240?'…':''}</p></a>
   <span class="clean-meta">${label} · גיליון ${it.issue} · ${esc(issueLabel(it))} · ${esc(it.year)}</span>
   <div class="mini-actions">
    <a class="btn burg" href="#/issue/${it.id}?sec=${kind}">${kind==='story'?'לקריאת הסיפור':'לקריאת הפתגם'}</a>
    <button type="button" class="btn ghost" onclick="copyFullSection('${it.id}','${key}')">העתקה</button>
    <button type="button" class="btn ghost wa-btn" onclick="shareFullSection('${it.id}','${key}')"><span class="wa-icon" aria-hidden="true">✆</span> וואטסאפ</button>
    <button type="button" class="btn ghost" onclick="openShareSheet('${it.id}','${kind}')">כרטיס מעוצב</button>
   </div></article>`}).join('')}</div>`
  :'<div class="empty">לא נמצאו תוצאות.</div>';
}
function stories(){
 if(lastSecKind!=='story'){secFilter={q:'',year:'',parsha:''};lastSecKind='story'}
 app.innerHTML=`<h2 class="section">אינדקס הסיפורים</h2><p class="sub">הסיפורים השבועיים מהעלונים</p>${secBar('story')}`;
 renderSecList('story');
}
function pitgamim(){
 if(lastSecKind!=='pitgam'){secFilter={q:'',year:'',parsha:''};lastSecKind='pitgam'}
 app.innerHTML=`<h2 class="section">פתגמי המלך</h2><p class="sub">פתגמים מהרבי</p>${secBar('pitgam')}`;
 renderSecList('pitgam');
}
function timeline(){
 const byYear={};DATA.forEach(it=>{(byYear[it.year]=byYear[it.year]||[]).push(it)});
 const have=new Set(DATA.map(x=>x.issue)),lo=Math.min(...have),hi=Math.max(...have);
 const missing=[];for(let n=lo;n<=hi;n++)if(!have.has(n))missing.push(n);
 const years=Object.keys(byYear).sort((a,b)=>yearVal(b)-yearVal(a));
 app.innerHTML=`<h2 class="section">מפת הארכיון</h2><p class="sub">${DATA.length} עלונים, גיליונות ${lo}–${hi}. ${missing.length} חסרים מסומנים.</p>
 <nav class="quick-links" aria-label="קפיצה לשנה">${years.map(y=>`<a href="#/timeline" onclick="event.preventDefault();document.getElementById('yr-${esc(y)}')?.scrollIntoView({behavior:scrollBehavior()})">${esc(y)} · ${byYear[y].length}</a>`).join('')}</nav>
 <div class="timeline">${years.map(y=>`<div class="tl-year" id="yr-${esc(y)}">${esc(y)} · ${byYear[y].length} עלונים</div>
  ${[...byYear[y]].reverse().map(it=>`<div class="tl-item"><b>גיליון ${it.issue}</b><a href="#/issue/${it.id}">${esc(issueLabel(it))} — ${esc(it.shortTitle||it.title)}</a><span class="sub">${esc(it.hebrewDate)}</span></div>`).join('')}`).join('')}
  <div class="tl-year">חסרים</div><p class="sub">${missing.length} גיליונות בטווח ${lo}–${hi} אינם בארכיון. <a href="#/missing" style="text-decoration:underline">לרשימה המלאה</a></p></div>`;
}
let favSort='new',favQuery='',lastRemovedFav=null;
function undoFav(){if(lastRemovedFav){favs.add(lastRemovedFav);lastRemovedFav=null;saveLocal();render(true);toast('הוחזר למועדפים')}}
function favorites(){
 let r=DATA.filter(x=>favs.has(x.id));
 if(favQuery)r=r.filter(x=>norm(x.title+' '+x.parsha+' '+x.issue).includes(norm(favQuery)));
 if(favSort==='new')r=[...r].reverse();
 app.innerHTML=`<h2 class="section">המועדפים שלי</h2>
 ${lastRemovedFav?`<p class="sub">הוסר מהמועדפים. <button type="button" class="btn ghost" onclick="undoFav()">ביטול</button></p>`:''}
 <div class="searchbar"><div class="search-wrap"><input type="search" aria-label="חיפוש במועדפים" placeholder="חיפוש במועדפים…" value="${esc(favQuery)}" oninput="favQuery=this.value;render(true);const i=document.querySelector('[aria-label=&quot;חיפוש במועדפים&quot;]');i.focus();i.setSelectionRange(i.value.length,i.value.length)"></div>
 <select aria-label="מיון מועדפים" onchange="favSort=this.value;render(true)"><option value="new" ${favSort==='new'?'selected':''}>מהחדש לישן</option><option value="old" ${favSort==='old'?'selected':''}>מהישן לחדש</option></select></div>
 ${r.length?`<div class="grid">${r.map(it=>card(it)).join('')}</div>`:'<div class="empty">אין כאן עלונים עדיין. לחצו „הוסף למועדפים” על עלון כדי לשמור אותו כאן.</div>'}`;
 observeCovers();
}
function shelfPage(){
 const reads=readState();
 const recent=Object.entries(reads).map(([id,r])=>({it:byId(id),r})).filter(x=>x.it).sort((a,b)=>b.r.at-a.r.at).slice(0,6);
 const favItems=DATA.filter(x=>favs.has(x.id)).reverse().slice(0,6);
 const bookItems=[...booklet].map(byId).filter(Boolean);
 app.innerHTML=`<h2 class="section">המדף שלי</h2><p class="sub">המשך קריאה ומועדפים — במקום אחד, במכשיר זה</p>
 ${recent.length?`<section class="mag-sec"><div class="mag-head"><h2>נקראו לאחרונה</h2></div>
  <div class="clean-list">${recent.map(({it,r})=>`<a class="clean-card" href="#/issue/${it.id}?resume=1"><h3>${esc(issueLabel(it))} · גיליון ${it.issue}</h3><p>${esc(it.shortTitle||it.title)} · קראתם ${Math.round(r.pct||0)}%</p><span class="clean-meta">${r.pct>=97?'✓ סיימתם':'להמשך קריאה ←'}</span></a>`).join('')}</div></section>`:'<div class="empty">עדיין לא קראתם עלון כאן. <a href="#/" style="text-decoration:underline">לגיליון האחרון</a></div>'}
 ${popularSection()}
 <section class="mag-sec"><div class="mag-head"><h2>מועדפים</h2><a href="#/favorites">הכול ←</a></div>
 ${favItems.length?`<div class="grid">${favItems.map(it=>card(it)).join('')}</div>`:'<p class="sub">אין מועדפים עדיין.</p>'}</section>
 <p style="text-align:center"><a class="btn ghost" href="#/settings">הגדרות קריאה</a></p>`;
 observeCovers();
}
function settingsPage(){
 const sel=(k,opts)=>`<select onchange="setSetting('${k}',this.value);render(true)">${opts.map(([v,l])=>`<option value="${v}" ${String(SET[k])===String(v)?'selected':''}>${l}</option>`).join('')}</select>`;
 const chk=(k,l)=>`<label class="set-row"><span>${l}</span><input type="checkbox" ${SET[k]?'checked':''} onchange="setSetting('${k}',this.checked)"></label>`;
 app.innerHTML=`<h2 class="section">הגדרות קריאה</h2><p class="sub">נשמר אוטומטית בדפדפן הזה</p>
 <div class="settings">
  <div class="set-preview paper"><h2>דוגמה חיה</h2><p>כך ייראה טקסט העלון. לכל כוכב יש שם, ולכל יהודי יש שליחות.</p></div>
  <label class="set-row"><span>גודל גופן <b id="fsVal">${SET.fs}</b></span>
   <input type="range" min="16" max="25" step="1" value="${SET.fs}" oninput="setSetting('fs',+this.value)"></label>
  <label class="set-row"><span>מצב תצוגה</span>${sel('theme',[['auto','אוטומטי'],['light','בהיר'],['dark','כהה']])}</label>
  <label class="set-row"><span>גופן וריווח</span>${sel('font',[['serif','סריף'],['sans','סנס']])}</label>
  <label class="set-row"><span>רוחב קריאה</span>${sel('width',[['680','צר'],['820','רגיל'],['980','רחב']])}</label>
  ${chk('showSummary','תקצירים בכרטיסים')}
  ${chk('showCover','תמונות חזית')}
  ${chk('reduceMotion','צמצום אנימציות')}
  <details class="set-more"><summary>עוד אפשרויות</summary>
   <label class="set-row"><span>מרווח שורות <b>${SET.lh.toFixed(2)}</b></span>
    <input type="range" min="1.4" max="2.2" step="0.05" value="${SET.lh}" oninput="setTextSetting('lh',this.value);this.previousElementSibling.querySelector('b').textContent=SET.lh.toFixed(2)"></label>
   <label class="set-row"><span>מרווח מילים <b>${Math.round(SET.ws*100)}%</b></span>
    <input type="range" min="0" max="0.3" step="0.01" value="${SET.ws}" oninput="setTextSetting('ws',this.value);this.previousElementSibling.querySelector('b').textContent=Math.round(SET.ws*100)+'%'"></label>
   <label class="set-row"><span>יישור פסקאות</span>${sel('align',[['justify','שווה'],['right','ימין'],['center','מרכז']])}</label>
   <label class="set-row"><span>רקע</span>${sel('bg',[['cream','קרם'],['white','לבן']])}</label>
   <label class="set-row"><span>צבע הדגשה</span>${sel('accent',[['orange','כתום'],['burgundy','בורדו'],['gold','זהב']])}</label>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
    <button class="btn ghost" onclick="exportSettings()">ייצוא מועדפים והגדרות</button>
    <label class="btn ghost import-label" style="cursor:pointer">ייבוא<input type="file" accept=".json,application/json" onchange="importSettings(this)"></label>
    <button class="btn ghost" id="resetSettingsBtn" onclick="resetSettings()">איפוס</button>
   </div></details>
 </div>`;
}
function missingRanges(missing){
 const ranges=[];let a=missing[0],b=missing[0];
 for(const n of missing.slice(1)){if(n===b+1)b=n;else{ranges.push([a,b]);a=b=n}}
 if(missing.length)ranges.push([a,b]);return ranges;
}
function missingPage(){
 const have=new Set(DATA.map(x=>x.issue));
 const lo=Math.min(...have),hi=Math.max(...have);
 const missing=[];for(let n=lo;n<=hi;n++)if(!have.has(n))missing.push(n);
 const ranges=missingRanges(missing);
 const listText='גיליונות חסרים בארכיון הרעיון השבועי: '+ranges.map(([a,b])=>a===b?a:a+'–'+b).join(', ');
 app.innerHTML=`<h2 class="section">חסרים בארכיון</h2>
 <p class="sub">בארכיון ${DATA.length} עלונים מתוך ${hi-lo+1} בטווח ${lo}–${hi}. חסרים ${missing.length} גיליונות, מקובצים בטווחים:</p>
 <div class="missing-list">${ranges.map(([a,b])=>`<span>${a===b?'גיליון '+a:'גיליונות '+a+'–'+b}</span>`).join('')}</div>
 <p>יש לכם אחד מהם כ־PDF? נשמח לקבל אותו ולהוסיף לארכיון.</p>
 <button type="button" class="btn burg" data-list="${esc(listText)}" onclick="copyText(this.dataset.list)">העתקת רשימת החסרים</button>
 <a class="btn ghost" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(listText)}">שליחה בוואטסאפ</a>`;
}
function aboutPage(){
 app.innerHTML=`<h2 class="section">אודות</h2>
 <div class="paper" style="max-width:720px;margin:0 auto">
 <p><b>הרעיון השבועי</b> הוא עלון שבועי בדרכי החסידות, מהנלמד בכולל תפארת מנחם – ליובאוויטש נוף הגליל, על ידי הרב דוד טייכטל, רב בית הכנסת ובית המדרש תפארת מנחם – חב״ד נוף הגליל.</p>
 <p>בכל עלון מאמר על פרשת השבוע והמועד, „פתגם המלך” וסיפור שבועי. האתר מאגד את העלונים לקריאה, חיפוש והדפסת הקובץ המקורי.</p>
 <h2>איך משתמשים</h2>
 <p>בדף הבית הגיליון האחרון, סיפור השבוע ופתגם המלך. בחיפוש אפשר לחפש מילה, ביטוי במרכאות, פרשה, נושא או מספר גיליון, ולהוסיף מסננים. לחיצה על סיפור או פתגם קופצת ישר למדור בעלון. „המדף שלי” שומר המשך קריאה ומועדפים.</p>
 <h2>התקצירים</h2>
 <p>לכל עלון תקציר מופרד לרעיון, לפתגם המלך ולסיפור. התקציר נוצר באמצעות AI על בסיס טקסט העלון, והוא מסומן כך. לקריאה מלאה ומדויקת, קראו את העלון עצמו או את ה־PDF המקורי.</p>
 <h2>מצאתם טעות?</h2>
 <p>בעמוד העלון יש כפתור „טעות?” שמעתיק דיווח מוכן לשליחה. אפשר גם להעתיק מכאן: <button type="button" class="btn ghost" onclick="copyText('דיווח על טעות באתר הרעיון השבועי:
')">העתקת דיווח</button></p>
 <p>העלונים מוקדשים לעילוי נשמת הרה״ח מוה״ר חיים מנחם ע״ה בן הרה״ג הרה״ח ישכר שלמה הי״ד טייכטל ולע״נ מרת חי׳ פייגל בת הרה״ח יהודה טרייטל ע״ה.</p>
 <p><a href="#/missing" style="text-decoration:underline">גיליונות חסרים בארכיון</a> · <a href="feed.xml" style="text-decoration:underline">RSS לעלונים חדשים</a></p>
 </div>`;
}
let srcQuery='',srcType='',srcShown=100;
async function sourcesPage(){
 app.innerHTML=`<h2 class="section">אינדקס מראי מקומות</h2><p class="sub">אזכורי מקורות כפי שהם מופיעים בעלונים</p><div id="srcList"><div class="loading">טוען…</div></div>`;
 if(!SOURCES){try{const r=await fetch('sources.json');if(!r.ok)throw new Error(r.status);SOURCES=await r.json()}
  catch(e){if(location.hash==='#/sources')$('#srcList').innerHTML='<div class="empty">לא הצלחנו לטעון את המקורות.<br><button class="btn burg" onclick="sourcesPage()">ניסיון חוזר</button></div>';return}}
 if(location.hash!=='#/sources')return;
 const types=[...new Set(SOURCES.map(x=>x.type))];
 const el=$('#srcList');
 el.innerHTML=`<div class="searchbar">
  <div class="search-wrap"><input type="search" id="srcQuery" aria-label="חיפוש מקור" placeholder="חיפוש מקור…" value="${esc(srcQuery)}"></div>
  <select id="srcType" aria-label="סוג מקור"><option value="">כל הסוגים</option>${types.map(t=>`<option ${srcType===t?'selected':''}>${esc(t)}</option>`).join('')}</select></div>
  <div id="srcResults"></div>`;
 const draw=()=>{
  const q=norm(srcQuery);
  const all=SOURCES.filter(x=>(!srcType||x.type===srcType)&&(!q||norm(x.label+' '+x.context).includes(q)));
  const r=all.slice(0,srcShown);
  $('#srcResults').innerHTML=all.length?`<p class="sub" role="status">${all.length} אזכורים</p><div class="clean-list">${r.map(x=>`
   <a class="clean-card" href="#/issue/${x.id}"><h3>${esc(x.label)}</h3>
   <p>${esc(x.context)}</p>
   <span class="clean-meta">${esc(x.type)} · גיליון ${x.issue} · ${esc(x.parsha?('פרשת '+x.parsha):'')}</span></a>`).join('')}</div>
   ${all.length>r.length?`<div style="text-align:center;margin-top:18px"><button class="btn" id="srcMore">הצגת עוד (${all.length-r.length} נוספים)</button></div>`:''}`
   :'<div class="empty">לא נמצאו מקורות לפי החיפוש הזה.</div>';
  const more=$('#srcMore');if(more)more.onclick=()=>{srcShown+=100;draw()};
 };
 $('#srcQuery').oninput=e=>{srcQuery=e.target.value;srcShown=100;draw()};
 $('#srcType').onchange=e=>{srcType=e.target.value;srcShown=100;draw()};
 draw();
}
function bookletChromeHtml(sel){
 return sel.length?`<p><button class="btn burg" onclick="printBooklet()">הדפסת החוברת (${sel.length} עלונים)</button>
 <button class="btn ghost" onclick="booklet.clear();saveBooklet();render(true)">ניקוי הבחירה</button></p>
 <div class="booklet-order">${sel.map((it,i)=>`<div class="booklet-row"><span>${i+1}. גיליון ${it.issue} · ${esc(issueLabel(it))}</span><button type="button" class="btn ghost" data-move="${it.id}:-1" aria-label="העלאת גיליון ${it.issue}" onclick="moveBooklet('${it.id}',-1)">↑</button><button type="button" class="btn ghost" data-move="${it.id}:1" aria-label="הורדת גיליון ${it.issue}" onclick="moveBooklet('${it.id}',1)">↓</button><button type="button" class="btn ghost" onclick="booklet.delete('${it.id}');saveBooklet();render(true)">הסרה</button></div>`).join('')}</div>`:'';
}
function refreshBookletChrome(){
 const sel=[...booklet].map(byId).filter(Boolean);
 const count=$('#bookletCount');if(count)count.textContent=sel.length;
 const chrome=$('#bookletChrome');if(chrome)chrome.innerHTML=bookletChromeHtml(sel);
}
function bookletPage(){
 const sel=[...booklet].map(byId).filter(Boolean);
 app.innerHTML=`<h2 class="section">חוברת להדפסה</h2>
 <p class="sub">בחרו עלונים, ואז הדפיסו את כולם כחוברת אחת (או שמרו כ־PDF מהדפדפן). נבחרו <b id="bookletCount">${sel.length}</b>.</p>
 <div id="bookletChrome">${bookletChromeHtml(sel)}</div>
 <div class="booklet-pick">${[...DATA].reverse().map(it=>`
  <label><input type="checkbox" ${booklet.has(it.id)?'checked':''}
   onchange="this.checked?booklet.add('${it.id}'):booklet.delete('${it.id}');saveBooklet();refreshBookletChrome()">
  <span><b>גיליון ${it.issue}</b> · ${esc(issueLabel(it))} · ${esc(it.year)} — ${esc(it.shortTitle||it.title)}</span></label>`).join('')}</div>`;
}
function moveBooklet(id,d){const a=[...booklet],i=a.indexOf(id),j=i+d;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];booklet=new Set(a);saveBooklet();refreshBookletChrome();
 const b=document.querySelector(`[data-move="${id}:${d}"]`);if(b)b.focus()}
async function printBooklet(){
 const items=[...booklet].map(byId).filter(Boolean);
 if(!items.length)return;
 app.innerHTML='<div class="loading">מכין חוברת…</div>';
 let html='<h2 class="section">הרעיון השבועי — חוברת</h2>';
 try{
 for(const cat of items){
  const it=await loadIssue(cat.id);
  if(location.hash!=='#/booklet')return;
  html+=`<article class="reader" style="page-break-after:always">
   <div class="reader-head"><div class="parsha">${esc(issueLabel(cat))}</div>
   <div class="meta">גיליון ${cat.issue} · ${esc(cat.hebrewDate)} · ${esc(cat.year)}</div></div>
   <h1>${esc(it.title)}</h1><div class="paper">
   ${it.article.map(x=>`${x.heading?`<h2>${esc(x.heading)}</h2>`:''}${paras(x.paragraphs)}`).join('')}
   ${it.pitgam.map(x=>`<div class="box"><span class="box-title">פתגם המלך</span>${x.heading?`<h3>${esc(x.heading)}</h3>`:''}${paras(x.paragraphs)}</div>`).join('')}
   ${it.story.map(x=>`<div class="box"><span class="box-title">הסיפור השבועי</span>${x.heading?`<h3>${esc(x.heading)}</h3>`:''}${paras(x.paragraphs)}</div>`).join('')}
   ${(it.dedications||[]).length?`<div class="dedication">${it.dedications.map(esc).join('<br>')}</div>`:''}
   </div></article>`;
 }
 }catch(e){app.innerHTML='<div class="empty">לא הצלחנו להכין את החוברת.<br><button class="btn burg" onclick="render()">חזרה לחוברת</button></div>';return}
 app.innerHTML=html+'<p class="no-print" style="text-align:center"><button class="btn burg" onclick="window.print()">הדפסה / שמירה כ־PDF</button> <button class="btn ghost" onclick="render()">חזרה לבחירה</button></p>';
 window.scrollTo(0,0);
}
// ---- admin ----
function adminPage(){
 const have=new Set(DATA.map(x=>x.issue));
 const lo=Math.min(...have),hi=Math.max(...have);
 const missing=[];for(let n=lo;n<=hi;n++)if(!have.has(n))missing.push(n);
 const byYear={};DATA.forEach(x=>byYear[x.year]=(byYear[x.year]||0)+1);
 const recent=recentSearches();
 app.innerHTML=`<h2 class="section">מנהל</h2><p class="sub">סטטיסטיקות הארכיון והעלאת עלון חדש</p>
 <div class="admin">
  <h3>סטטיסטיקות</h3>
  <div class="statgrid">
   <div class="stat"><b>${DATA.length}</b><span>עלונים</span></div>
   <div class="stat"><b>${lo}–${hi}</b><span>טווח גיליונות</span></div>
   <div class="stat"><b>${missing.length}</b><span>חסרים</span></div>
   <div class="stat"><b>${DATA.filter(x=>x.storyCard).length}</b><span>סיפורים</span></div>
   <div class="stat"><b>${DATA.filter(x=>x.pitgamCard).length}</b><span>פתגמי המלך</span></div>
   <div class="stat"><b>${favs.size}</b><span>מועדפים במכשיר</span></div>
  </div>
  <p class="note">לפי שנים: ${Object.entries(byYear).map(([y,n])=>esc(y)+' — '+n).join(' · ')}</p>
  <p class="note">הגיליון האחרון: ${hi}. הבא הצפוי: ${hi+1}.</p>
  ${recent.length?`<p class="note">חיפושים אחרונים במכשיר זה: ${recent.map(esc).join(', ')}</p>`:''}
  <p class="note"><a href="#/missing" style="text-decoration:underline">רשימת הגיליונות החסרים</a></p>
  <h3>נתוני כניסה</h3>
  ${analyticsOn?`<p class="note">המדידה מחוברת${cfg.cloudflareAnalyticsToken?' (Cloudflare Web Analytics)':''}${cfg.gaMeasurementId?' (Google Analytics)':''}.
   לצפייה בנתונים: ${cfg.cloudflareAnalyticsToken?'<a href="https://dash.cloudflare.com/?to=/:account/web-analytics" target="_blank" rel="noopener" style="text-decoration:underline">Cloudflare Web Analytics</a>':''}
   ${cfg.gaMeasurementId?'<a href="https://analytics.google.com/" target="_blank" rel="noopener" style="text-decoration:underline">Google Analytics</a>':''}</p>`
  :`<p class="note">המדידה עדיין לא מחוברת. כדי לראות כמה נכנסים ולאילו עלונים:
   פתחו חשבון חינמי ב־<a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener" style="text-decoration:underline">Cloudflare</a>,
   היכנסו ל־Web Analytics, הוסיפו את האתר haraayon-hashavui.netlify.app, העתיקו את הטוקן,
   ושלחו אותו ל־Muse או הדביקו ב־config.js בשדה cloudflareAnalyticsToken.
   לחלופין Google Analytics 4: מזהה G-… בשדה gaMeasurementId.</p>`}

  <h3>העלאת עלון חדש</h3>
  <p class="note">הקובץ והטוקן נשארים בדפדפן שלכם בלבד. הטוקן לא נשלח לשום שרת חוץ מ־GitHub,
  ולא נשמר אלא אם סימנתם לשמור אותו במכשיר זה. צריך טוקן GitHub עם הרשאת כתיבה למאגר
  haraayon-hashavui (Contents: Read and write).</p>
  <label for="admFile">קובץ PDF של העלון</label>
  <input type="file" id="admFile" accept="application/pdf">
  <div class="row">
   <div><label for="admIssue">מספר גיליון</label><input type="text" id="admIssue" inputmode="numeric" value="${hi+1}"></div>
   <div><label for="admParsha">פרשה</label><input type="text" id="admParsha" placeholder="למשל: וארא"></div>
  </div>
  <div class="row">
   <div><label for="admDate">תאריך עברי</label><input type="text" id="admDate" placeholder="למשל: א׳ שבט"></div>
   <div><label for="admYear">שנה</label><input type="text" id="admYear" value="תשפ&quot;ז"></div>
  </div>
  <label for="admTitle">כותרת המאמר</label>
  <input type="text" id="admTitle" placeholder="כותרת העלון">
  <label for="admSummary">תקציר (נוצר ב־AI או ידני)</label>
  <textarea id="admSummary" rows="3"></textarea>
  <label for="admToken">טוקן GitHub (רק בדפדפן שלכם)</label>
  <input type="password" id="admToken" autocomplete="off" placeholder="github_pat_…"
   value="${esc(store.get('haraayon-gh-token')||'')}">
  <label style="font-weight:400"><input type="checkbox" id="admSaveToken" style="width:20px;height:20px;vertical-align:middle"
   ${store.get('haraayon-gh-token')?'checked':''}> לשמור את הטוקן במכשיר זה</label>
  <div>
   <button class="btn burg" onclick="adminUpload()">העלאת העלון לאתר</button>
   <button class="btn ghost" onclick="adminPackage()">הורדת חבילה מוכנה בלבד</button>
  </div>
  <div id="adminStatus" role="status"></div>
  <p class="note">מה קורה בהעלאה: ה־PDF נשמר במאגר, נוצר עמוד קריאה בסיסי, והעלון נוסף לקטלוג ולחיפוש.
  חילוץ מדורים מלא, תקציר AI ותמונת חזית נעשים בעדכון הבא מהמחשב.</p>
 </div>`;
}
function admStatus(t){const el=$('#adminStatus');if(el)el.textContent=t}
async function adminPrepare(){
 const file=$('#admFile').files[0];
 if(!file)throw new Error('בחרו קובץ PDF');
 if(file.type&&file.type!=='application/pdf'&&!/\.pdf$/i.test(file.name))throw new Error('הקובץ אינו PDF');
 const issue=+$('#admIssue').value,parsha=$('#admParsha').value.trim(),
  hebrewDate=$('#admDate').value.trim(),year=$('#admYear').value.trim(),
  title=$('#admTitle').value.trim()||('פרשת '+parsha),
  summary=$('#admSummary').value.trim();
 if(!Number.isInteger(issue)||issue<=0||!parsha)throw new Error('חסר מספר גיליון תקין או פרשה');
 if(DATA.some(x=>x.issue===issue))throw new Error('גיליון '+issue+' כבר קיים בארכיון');
 const buf=new Uint8Array(await file.arrayBuffer());
 let bin='';for(let i=0;i<buf.length;i+=32768)bin+=String.fromCharCode(...buf.subarray(i,i+32768));
 const b64=btoa(bin);
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))]
  .map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,8);
 const id=issue+'-'+hash;
 const CHUMASH_BY_PARSHA={'בראשית':['בראשית','נח','לך לך','וירא','חיי שרה','תולדות','ויצא','וישלח','וישב','מקץ','ויגש','ויחי'],
  'שמות':['שמות','וארא','בא','בשלח','יתרו','משפטים','תרומה','תצווה','כי תשא','תשא','ויקהל','פקודי'],
  'ויקרא':['ויקרא','צו','שמיני','תזריע','מצורע','אחרי מות','אחרי קדושים','קדושים','אמור','בהר','בחוקותי'],
  'במדבר':['במדבר','נשא','בהעלותך','שלח','קורח','קרח','חוקת','בלק','פנחס','מטות','מסעי','מטות מסעי'],
  'דברים':['דברים','ואתחנן','עקב','ראה','שופטים','כי תצא','תצא','כי תבוא','תבוא','ניצבים','וילך','ניצבים וילך','נצבים וילך','האזינו','וזאת הברכה']};
 const chumash=Object.keys(CHUMASH_BY_PARSHA).find(c=>CHUMASH_BY_PARSHA[c].includes(parsha))||'';
 const summaryParts={article:summary,pitgam:'',story:''};
 const cat={id,issue,issuePrinted:issue,parsha,chumash,year,title,subtitle:'',summary,summaryParts,
  tags:[],holidays:[],cover:'',incomplete:false,chars:0,pages:0,hebrewDate,
  gregorianDate:'',shortTitle:title,headings:[],storyCard:null,pitgamCard:null,readingMinutes:5};
 const full={id,issue,parsha,chumash,year,title,subtitle:'',summary,summaryParts,hebrewDate,gregorianDate:'',
  article:[{heading:'',paragraphs:['העלון המלא זמין בקובץ ה־PDF המקורי.']}],
  pitgam:[],story:[],dedications:[],shabbatTimes:[],incomplete:false,tags:[],holidays:[]};
 return {file,id,cat,full,b64,issue,parsha};
}
async function ghPut(token,path,content,message){
 const url='https://api.github.com/repos/BRODshlomo1/haraayon-hashavui/contents/'+path;
 const head=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'}});
 const sha=head.ok?(await head.json()).sha:undefined;
 const r=await fetch(url,{method:'PUT',headers:{Authorization:'Bearer '+token,
  Accept:'application/vnd.github+json','Content-Type':'application/json'},
  body:JSON.stringify({message,content:btoa(unescape(encodeURIComponent(content))),...(sha?{sha}:{})})});
 if(!r.ok)throw new Error('GitHub '+r.status+': '+(await r.text()).slice(0,200));
 return r.json();
}
async function adminUpload(){
 try{
  admStatus('מכין את העלון…');
  const token=$('#admToken').value.trim();
  if(!token)throw new Error('הזינו טוקן GitHub, או השתמשו בהורדת חבילה');
  if($('#admSaveToken').checked)store.set('haraayon-gh-token',token);
  else store.remove('haraayon-gh-token');
  const p=await adminPrepare();
  admStatus('מעלה PDF…');
  await ghPut(token,'pdfs-b64/'+p.id+'.txt',p.b64,'גיליון '+p.issue+' PDF');
  admStatus('מעלה עמוד קריאה…');
  await ghPut(token,'issues/'+p.id+'.json',JSON.stringify(p.full),'גיליון '+p.issue+' תוכן');
  admStatus('מעדכן קטלוג…');
  let fresh=DATA;
  try{const r=await fetch('catalog.json',{cache:'no-store'});if(r.ok)fresh=await r.json()}catch(_){}
  if(fresh.some(x=>x.issue===p.issue&&x.id!==p.id))throw new Error('גיליון '+p.issue+' כבר קיים בארכיון');
  const catalog=[...fresh.filter(x=>x.id!==p.id),p.cat].sort((a,b)=>a.issue-b.issue);
  await ghPut(token,'catalog.json',JSON.stringify(catalog),'גיליון '+p.issue+' קטלוג');
  admStatus('מעדכן חיפוש…');
  try{
   const r=await fetch('search.json',{cache:'no-store'});
   if(r.ok){const rows=await r.json();
    const text=[p.cat.title,p.cat.parsha,p.cat.summary].filter(Boolean).join(' ');
    await ghPut(token,'search.json',JSON.stringify([...rows.filter(x=>x.id!==p.id),{id:p.id,text,n:norm(text)}]),'גיליון '+p.issue+' חיפוש');}
  }catch(_){/* חיפוש מלא יושלם בעדכון מהמחשב */}
  admStatus('העלון עלה. האתר יתעדכן בעוד דקה־שתיים: גיליון '+p.issue+' פרשת '+p.parsha);
 }catch(e){admStatus('שגיאה: '+e.message)}
}
async function adminPackage(){
 try{
  const p=await adminPrepare();
  const pkg={catalogEntry:p.cat,issueFile:p.full,pdfBase64File:'pdfs-b64/'+p.id+'.txt',pdfBase64:p.b64};
  const blob=new Blob([JSON.stringify(pkg,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download='haraayon-'+p.issue+'-package.json';a.click();
  admStatus('החבילה ירדה. אפשר להעלות אותה למאגר או לשלוח לעדכון מהמחשב.');
 }catch(e){admStatus('שגיאה: '+e.message)}
}

const scrollByHash={};let lastHash=null,commentDraft=null,navCount=0;
function goBack(){if(navCount>0)history.back();else location.hash='#/'}
if('scrollRestoration' in history)history.scrollRestoration='manual';
function render(preserve){
 const h=location.hash||'#/';
 if(lastHash!==null)scrollByHash[lastHash]=scrollY;
 if(h.startsWith('#/issue/')&&lastHash&&lastHash.startsWith('#/issue/')===false){}
 const prevIssue=(lastHash||'').match(/^#\/issue\/([^?]+)/);
 if(prevIssue)store.set('haraayon-pos-'+prevIssue[1],String(scrollY));
 const sameRoute=preserve||h===lastHash;
 const keepY=sameRoute?scrollY:(scrollByHash[h]||0);
 if($('#cbody'))commentDraft={name:$('#cname')?.value||'',body:$('#cbody').value};
 readUrlState();
 const route=h.split('?')[0];
 document.body.classList.toggle('reader-mode',route.startsWith('#/issue/'));
 if(route.startsWith('#/issue/')&&route.length>8)reader(route.slice(8));
 else if(route.startsWith('#/shabbat/')){location.hash='#/issue/'+route.slice(10);return}
 else if(route==='#/all')all();
 else if(route==='#/missing')missingPage();
 else if(route==='#/about')aboutPage();
 else if(route==='#/sources'){location.hash='#/';return}
 else if(route==='#/booklet'){location.hash='#/shelf';return}
 else if(route==='#/admin')adminPage();
 else if(route==='#/stories')stories();
 else if(route==='#/pitgamim')pitgamim();
 else if(route==='#/timeline')timeline();
 else if(route==='#/favorites')favorites();
 else if(route==='#/shelf')shelfPage();
 else if(route==='#/settings')settingsPage();
 else if(route==='#/'||route===''||route==='#')home();
 else app.innerHTML='<div class="empty">הדף לא נמצא.<br><a class="btn burg" href="#/">לדף הבית</a></div>';
 observeCovers();
 window.scrollTo(0,route.startsWith('#/issue/')&&!sameRoute&&!(h.includes('sec=')||h.includes('hl='))?0:keepY);
 const routeChanged=!sameRoute&&lastHash!==null;
 if(routeChanged)navCount++;
 lastHash=h;updateProgress();markBottomNav();trackPage();
 const titles={'#/':'הרעיון השבועי — ארכיון העלונים','#/all':'חיפוש — הרעיון השבועי','#/stories':'סיפורים — הרעיון השבועי','#/pitgamim':'פתגמי המלך — הרעיון השבועי','#/sources':'מקורות — הרעיון השבועי','#/timeline':'ציר זמן — הרעיון השבועי','#/booklet':'חוברת — הרעיון השבועי','#/favorites':'מועדפים — הרעיון השבועי','#/shelf':'המדף שלי — הרעיון השבועי','#/settings':'הגדרות — הרעיון השבועי','#/missing':'חסרים בארכיון — הרעיון השבועי','#/admin':'מנהל — הרעיון השבועי','#/about':'אודות — הרעיון השבועי'};
 if(!route.startsWith('#/issue/'))document.title=titles[route]||'הרעיון השבועי — ארכיון העלונים';
 if(routeChanged){
  const heading=app.querySelector('h1,h2.section');
  if(heading){heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true})}
 }
}
window.addEventListener('hashchange',()=>render());
applySettings();
function updateProgress(){
 const bar=$('#progress'),top=$('#toTop');if(!bar)return;
 const reader=location.hash.startsWith('#/issue/');
 const h=document.documentElement,max=h.scrollHeight-innerHeight;
 const pct=reader&&max>0?Math.min(100,Math.max(0,scrollY/max*100)):0;
 bar.style.width=pct+'%';
 if(top)top.style.display=scrollY>600?'block':'none';
 const rp=$('#readProgress');
 if(reader&&rp){
  const id=location.hash.slice(8).split('?')[0],cat=byId(id);
  let done=[];
  document.querySelectorAll('.rp-seg').forEach(seg=>{
   const el=document.getElementById('sec-'+seg.dataset.seg);if(!el)return;
   const r=el.getBoundingClientRect(),total=el.offsetHeight||1;
   const frac=Math.min(1,Math.max(0,(innerHeight*.55-r.top)/total));
   seg.querySelector('i').style.width=(frac*100)+'%';
   seg.classList.toggle('done',frac>=.98);
   if(frac>=.98)done.push(seg.dataset.seg);
  });
  const mins=cat?cat.readingMinutes||10:10,left=Math.max(0,Math.ceil(mins*(1-pct/100)));
  const label=$('#rpLabel');
  if(label)label.textContent=pct>=97?'✓ סיימתם את העלון':'קראתם '+Math.round(pct)+'% · נשארו כ־'+left+' דקות';
  const fin=$('#finishLine');if(fin)fin.hidden=pct<97;
  if(pct>2)saveRead(id,{pct:Math.round(pct),pos:scrollY,done});
 }
}
addEventListener('scroll',updateProgress,{passive:true});
// ---- mobile: menu, bottom bar, swipe, pinch ----
function bumpFont(d){SET.fs=Math.min(28,Math.max(15,SET.fs+d));applySettings();
 const v=$('#tpFs');if(v)v.textContent=SET.fs;const fv=$('#fsVal');if(fv)fv.textContent=SET.fs}
function alignLabel(){return SET.align==='right'?'ימין':SET.align==='center'?'מרכז':'שווה'}
function setTextSetting(k,v){SET=sanitizeSettings({...SET,[k]:+v});applySettings();
 const lh=$('#tpLh');if(lh)lh.textContent=SET.lh.toFixed(2);
 const ws=$('#tpWs');if(ws)ws.textContent=Math.round(SET.ws*100)+'%'}
function cycleAlign(){const order=['justify','right','center'];
 SET=sanitizeSettings({...SET,align:order[(order.indexOf(SET.align)+1)%order.length]});
 applySettings();const b=$('#tpAlign');if(b)b.textContent=alignLabel();
 toast('יישור: '+alignLabel())}
function toggleTextPanel(e){if(e)e.stopPropagation();
 const p=$('#textPanel'),btn=$('#textBtn');if(!p)return;
 const open=p.hidden;p.hidden=!open;
 if(btn){btn.setAttribute('aria-expanded',open);btn.classList.toggle('on',open)}}
function closeTextPanel(){const p=$('#textPanel'),btn=$('#textBtn');
 if(p&&!p.hidden){p.hidden=true;if(btn){btn.setAttribute('aria-expanded','false');btn.classList.remove('on')}}}
document.addEventListener('click',e=>{
 if(!e.target.closest('#textPanel,#textBtn'))closeTextPanel()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeTextPanel()});
const menuBtn=$('#menuBtn'),mainNav=$('#mainNav');
menuBtn.onclick=()=>{
 const open=mainNav.classList.toggle('open');
 menuBtn.setAttribute('aria-expanded',open);
};
function closeMenu(){mainNav.classList.remove('open');menuBtn.setAttribute('aria-expanded','false')}
mainNav.addEventListener('click',e=>{if(e.target.closest('a'))closeMenu()});
document.addEventListener('click',e=>{if(mainNav.classList.contains('open')&&!e.target.closest('.topbar'))closeMenu()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mainNav.classList.contains('open')){closeMenu();menuBtn.focus()}});
function markBottomNav(){
 const h=location.hash||'#/';
 const route=h.split('?')[0];
 const key=route==='#/'||route===''?'home':route==='#/all'?'search':route==='#/stories'?'stories':route==='#/pitgamim'?'pitgamim':(route==='#/shelf'||route==='#/favorites'||route==='#/settings'||route==='#/booklet')?'shelf':'';
 document.querySelectorAll('#bottomBar a').forEach(a=>a.classList.toggle('on',a.dataset.nav===key));
 document.querySelectorAll('#mainNav a').forEach(a=>{const on=a.getAttribute('href')===route;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 document.querySelectorAll('#bottomBar a').forEach(a=>{if(a.classList.contains('on'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
}
document.querySelector('#bottomBar [data-nav="search"]').addEventListener('click',()=>{
 setTimeout(()=>{const i=$('#searchInput');if(i){i.focus();i.scrollIntoView({block:'center',behavior:scrollBehavior()})}},60);
});
// swipe between issues (reader only): horizontal, decisive, not while selecting text
let touchStart=null,pinchDist=0;
addEventListener('touchstart',e=>{
 if(e.touches.length===2){
  pinchDist=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  touchStart=null;return;
 }
 const t=e.touches[0];
 if(e.target.closest('a,button,input,select,textarea,.float-actions,.text-panel,.toc,details')){touchStart=null;return}
 touchStart={x:t.clientX,y:t.clientY,time:Date.now()};
},{passive:true});
addEventListener('touchmove',e=>{
 if(e.touches.length===2&&pinchDist&&location.hash.startsWith('#/issue/')){
  const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  if(Math.abs(d-pinchDist)>28){bumpFont(d>pinchDist?1:-1);pinchDist=d}
 }
},{passive:true});
addEventListener('touchend',e=>{
 if(!touchStart||!location.hash.startsWith('#/issue/')){touchStart=null;return}
 const t=e.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;
 const dt=Date.now()-touchStart.time;touchStart=null;
 if(dt>700||Math.abs(dx)<70||Math.abs(dx)<Math.abs(dy)*1.8)return;
 if(getSelection&&String(getSelection()).trim())return;
 const id=location.hash.slice(8).split('?')[0],idx=DATA.findIndex(x=>x.id===id);
 // RTL: swipe left (dx<0) = next issue, swipe right = previous
 const target=dx<0?DATA[idx+1]:DATA[idx-1];
 if(target)location.hash='#/issue/'+target.id;
},{passive:true});
(async()=>{try{const r=await fetch('catalog.json');if(!r.ok)throw new Error(r.status);
 DATA=await r.json();if(!Array.isArray(DATA))throw new Error('bad catalog');
 const validIds=new Set(DATA.map(x=>x.id));
 favs=new Set([...favs].filter(id=>validIds.has(id)));
 booklet=new Set([...booklet].filter(id=>validIds.has(id)));
 saveLocal();saveBooklet();
 await loadSocial();await loadViews();render();
 if('requestIdleCallback' in window)requestIdleCallback(()=>ensureSearch().catch(()=>{}),{timeout:4000});
 if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});}
catch(e){app.innerHTML='<div class="empty">לא הצלחנו לטעון את נתוני העלונים.<br><button class="btn burg" onclick="location.reload()">ניסיון חוזר</button></div>'}})();
