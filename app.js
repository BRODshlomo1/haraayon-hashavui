const $=s=>document.querySelector(s), app=$('#app');
let DATA=[], likes={}, comments={}, favs=new Set(JSON.parse(localStorage.getItem('haraayon-favs')||'[]'));
const cfg=window.HARAAYON_CONFIG||{}, remote=!!(cfg.supabaseUrl&&cfg.supabaseAnonKey);
const clientId=localStorage.getItem('haraayon-client')||(()=>{const id=Math.random().toString(36).slice(2);localStorage.setItem('haraayon-client',id);return id})();
const esc=s=>String(s&&typeof s==='object'?(s.html||s.text||s.label||s.heading||''):s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const srcLabel=s=>s.map(x=>x==='email'?'מייל':'דרייב').join(' + ');
function saveLocal(){localStorage.setItem('haraayon-likes',JSON.stringify(likes));localStorage.setItem('haraayon-comments',JSON.stringify(comments));localStorage.setItem('haraayon-favs',JSON.stringify([...favs]))}
async function sb(path,opts={}){const r=await fetch(cfg.supabaseUrl+'/rest/v1/'+path,{...opts,headers:{apikey:cfg.supabaseAnonKey,Authorization:'Bearer '+cfg.supabaseAnonKey,'Content-Type':'application/json',...(opts.headers||{})}});if(!r.ok)throw new Error(r.status);return r.status===204?null:r.json()}
async function loadSocial(){
 if(remote){try{
   const L=await sb('likes?select=issue_id,client_id');likes={};L.forEach(x=>{(likes[x.issue_id]=likes[x.issue_id]||[]).push(x.client_id)});
   const C=await sb('comments?select=*&order=created_at.asc');comments={};C.forEach(x=>{(comments[x.issue_id]=comments[x.issue_id]||[]).push(x)});
   return}catch(e){console.warn('social remote failed, local fallback',e)}}
 likes=JSON.parse(localStorage.getItem('haraayon-likes')||'{}');
 comments=JSON.parse(localStorage.getItem('haraayon-comments')||'{}');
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
  b.classList.toggle('on',liked(id));
  if(b.dataset.likeLabel)b.textContent=`${liked(id)?'♥':'♡'} ${likeCount(id)} לייקים`;
 });
}
function toggleFav(id){favs.has(id)?favs.delete(id):favs.add(id);saveLocal();
 document.querySelectorAll(`[data-fav="${id}"]`).forEach(b=>{
  b.classList.toggle('on',favs.has(id));
  if(b.dataset.favLabel)b.textContent=favs.has(id)?'★ במועדפים':'☆ הוספה למועדפים';
 });
 if(location.hash==='#/favorites')render(true);
}
async function downloadPdf(id){
 const it=DATA.find(x=>x.id===id);
 try{
  const r=await fetch('pdfs-b64/'+id+'.txt');
  if(!r.ok)throw new Error(r.status);
  const b64=(await r.text()).trim();
  const bin=atob(b64),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const a=document.createElement('a');
  a.href=url;a.download='haraayon-'+(it?it.issue:id)+'.pdf';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }catch(e){
  console.warn('pdf download failed',e);
  alert('הורדת ה־PDF נכשלה. בדקו את החיבור ונסו שוב.');
 }
}

// ---- personal settings (saved in browser) ----
const DEFSET={fs:19,font:'serif',theme:'auto',width:820,lh:1.85,showSummary:true,showCover:true,sort:'new'};
let SET={...DEFSET,...JSON.parse(localStorage.getItem('haraayon-settings')||'{}')};
function applySettings(){
 document.documentElement.style.setProperty('--fs',SET.fs+'px');
 document.documentElement.style.setProperty('--reader-w',SET.width+'px');
 document.documentElement.style.setProperty('--lh',SET.lh);
 document.documentElement.style.setProperty('--read-font',SET.font==='sans'?'Heebo,system-ui,sans-serif':'"Frank Ruhl Libre",serif');
 const dark=SET.theme==='dark'||(SET.theme==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);
 document.body.classList.toggle('dark',dark);
 localStorage.setItem('haraayon-settings',JSON.stringify(SET));
}
function setSetting(k,v){if(['fs','width','lh'].includes(k))v=+v;SET[k]=v;applySettings();if(k==='sort')filters.sort=v;render()}
function resetSettings(){SET={...DEFSET};filters.sort=SET.sort;applySettings();render()}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{if(SET.theme==='auto')applySettings()});
// ---- cover thumbnails (lazy, base64 text files) ----
const coverCache={};
const coverObs=('IntersectionObserver' in window)?new IntersectionObserver(es=>{es.forEach(async e=>{
 if(!e.isIntersecting)return;const el=e.target;coverObs.unobserve(el);
 const id=el.dataset.cover;if(!id)return;
 try{
  if(!coverCache[id]){const r=await fetch('covers-b64/'+id+'.txt');if(!r.ok)throw 0;
   const bin=atob((await r.text()).trim()),bytes=new Uint8Array(bin.length);
   for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
   coverCache[id]=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));}
  el.innerHTML=`<img src="${coverCache[id]}" alt="חזית העלון" loading="lazy">`;
 }catch(_){el.remove()}
})},{rootMargin:'300px'}):null;
function observeCovers(){document.querySelectorAll('.cover[data-cover]').forEach(el=>coverObs?coverObs.observe(el):el.remove())}
// ---- search: normalization, prefixes, ranking, snippets ----
const FIN={'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'};
const norm=s=>(s||'').replace(/[\u0591-\u05C7]/g,'').replace(/[״”„]/g,'"').replace(/[׳’‘`]/g,"'")
 .replace(/[ךםןףץ]/g,c=>FIN[c]).replace(/["']/g,'').replace(/\s+/g,' ').toLowerCase();
const PREFIXES=['וה','וב','ול','ומ','וש','ה','ו','ב','ל','מ','ש','כ'];
function tokenVariants(t){const v=new Set([t]);
 for(const p of PREFIXES)if(t.startsWith(p)&&t.length-p.length>=3)v.add(t.slice(p.length));
 return [...v]}
function parseQuery(q){
 q=q.trim();const phrases=[];q=q.replace(/"([^"]+)"/g,(_,p)=>{phrases.push(norm(p));return ' '});
 return {phrases,tokens:q.split(/\s+/).filter(Boolean).map(norm)};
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
  heads=norm([...it.article,...it.pitgam,...it.story].map(s=>s.heading||'').join(' ')),
  meta=norm([it.parsha,it.chumash,it.year,it.hebrewDate,'גיליון '+it.issue,...it.tags,...it.holidays].join(' ')),body=norm(it.text);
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
 let out=esc(text);
 const terms=[...parsed.phrases,...parsed.tokens.flatMap(tokenVariants)]
  .filter(t=>t.length>=2).sort((a,b)=>b.length-a.length);
 for(const t of terms){
  const pat=[...t].map(ch=>({'כ':'[כך]','מ':'[מם]','נ':'[נן]','פ':'[פף]','צ':'[צץ]'}[ch]||
   ch.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))).join('["\'״׳]?');
  out=out.replace(new RegExp('('+pat+')','g'),'<mark>$1</mark>');
 }
 return out;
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
 const text=it.text||'',{n:ntext,map}=normWithMap(text),snips=[];let from=0;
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
function onSearch(v){filters.q=v;shownCount=24;clearTimeout(searchTimer);searchTimer=setTimeout(renderList,110)}
/* filters are added one at a time via the "+ הוספת מסנן" button;
   nothing is shown until the user asks for it */
let filterPick=''; // '' closed · 'menu' choosing a type · otherwise the type being added
const FILTER_TYPES=[['year','שנה'],['chumash','חומש'],['parsha','פרשה'],['holiday','מועד'],['tag','נושא']];
function filterVals(k){
 if(k==='chumash')return ['בראשית','שמות','ויקרא','במדבר','דברים'].filter(c=>uniq('chumash').includes(c));
 return uniq({year:'year',parsha:'parsha',holiday:'holidays',tag:'tags'}[k]);
}
function refreshSearchBar(focusSel){
 const el=$('#searchbar');
 if(el){el.innerHTML=searchBarInner();
  if(focusSel){const s=el.querySelector(focusSel);if(s)s.focus()}}
 renderList();
}
function toggleFilterMenu(){filterPick=filterPick==='menu'?'':'menu';refreshSearchBar()}
function pickFilterType(k){filterPick=k;refreshSearchBar('.filter-value')}
function setFilter(k,v){filters[k]=v;filterPick='';shownCount=24;refreshSearchBar()}
function removeFilter(k){filters[k]='';shownCount=24;refreshSearchBar()}
function cancelFilterPick(){filterPick='';refreshSearchBar()}
let suggestItems=[],suggestSel=-1;
function suggestionsFor(q){
 q=norm(q.trim());if(q.length<2)return [];
 const out=[],seen=new Set();
 const add=(label,kind)=>{const k=label+'|'+kind;if(!seen.has(k)&&norm(label).includes(q)){seen.add(k);out.push({label,kind})}};
 DATA.forEach(it=>{add('פרשת '+it.parsha,'פרשה');add(it.title,'כותרת');
  it.tags.forEach(t=>add(t,'נושא'));
  [...it.article,...it.story,...it.pitgam].forEach(sec=>{if(sec.heading)add(sec.heading,sec===it.story[0]?'סיפור':'כותרת ביניים')});
 });
 return out.slice(0,8);
}
function showSuggest(input){
 const box=$('#suggest');if(!box)return;
 suggestItems=suggestionsFor(input.value);suggestSel=-1;
 if(!suggestItems.length){box.hidden=true;return}
 box.innerHTML=suggestItems.map((x,i)=>`<button type="button" data-i="${i}" onmousedown="pickSuggest(${i})"><span class="kind">${esc(x.kind)}</span>${esc(x.label)}</button>`).join('');
 box.hidden=false;
}
function hideSuggest(){const b=$('#suggest');if(b)b.hidden=true}
function pickSuggest(i){
 const x=suggestItems[i];if(!x)return;
 filters.q=x.label.replace(/^פרשת /,'');shownCount=24;hideSuggest();renderList();
 const input=$('#searchInput');if(input)input.value=filters.q;
}
function suggestKey(e,input){
 const box=$('#suggest');
 if(!box||box.hidden)return;
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();
  suggestSel=(suggestSel+(e.key==='ArrowDown'?1:-1)+suggestItems.length)%suggestItems.length;
  box.querySelectorAll('button').forEach((b,i)=>b.classList.toggle('sel',i===suggestSel));
 }else if(e.key==='Enter'&&suggestSel>=0){e.preventDefault();pickSuggest(suggestSel)}
 else if(e.key==='Escape')hideSuggest();
}
function clearSearch(){filters={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:SET.sort};filterPick='';render()}

function card(it,i=0,snips=null){
 const snippet=it.summary||(it.article?.[0]?.paragraphs?.[0]||it.subtitle||'').slice(0,180);
 return `<article class="card" style="animation-delay:${Math.min(i*40,400)}ms">
  ${SET.showCover&&it.cover?`<a class="cover" data-cover="${it.id}" href="#/issue/${it.id}" aria-label="חזית גיליון ${it.issue}"></a>`:''}
  <div class="card-top"><span class="issue">גיליון ${it.issue??''}</span>
   <div class="parsha">${esc(it.parsha?('פרשת '+it.parsha):(it.holidays[0]||'הרעיון השבועי'))}</div>
   <div class="heb">${esc(it.hebrewDate)} · ${esc(it.year)}</div></div>
  <div class="card-body"><h3>${esc(it.title||'הרעיון השבועי')}</h3>${snips&&snips.length?snips.map(s=>`<p class="snip">${typeof s==='object'?(s.html||esc(s.text||'')):s}</p>`).join(''):(SET.showSummary?`<p class="card-summary"><b>תקציר (נוצר ב־AI):</b> ${esc(snippet)}</p>`:'')}
   <div class="tags">${it.tags.slice(0,4).map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div></div>
  <div class="card-actions"><a class="btn burg" href="#/issue/${it.id}">לקריאה</a>
   <button class="btn ghost" onclick="downloadPdf('${it.id}')">PDF להדפסה</button>
   <button class="iconbtn ${favs.has(it.id)?'on':''}" data-fav="${it.id}" title="מועדפים" onclick="toggleFav('${it.id}')">★</button>
   ${remote?`<button class="iconbtn ${liked(it.id)?'on':''}" data-like="${it.id}" title="לייק" onclick="toggleLike('${it.id}')">♥</button>`:''}</div></article>`;
}
const uniq=k=>[...new Set(DATA.flatMap(x=>Array.isArray(x[k])?x[k]:[x[k]]).filter(Boolean))];
let filters={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:SET.sort};
function filtered(){
 let r=DATA.filter(it=>{
  if(filters.year&&it.year!==filters.year)return false;
  if(filters.chumash&&it.chumash!==filters.chumash)return false;
  if(filters.parsha&&it.parsha!==filters.parsha)return false;
  if(filters.tag&&!it.tags.includes(filters.tag))return false;
  if(filters.holiday&&!it.holidays.includes(filters.holiday))return false;
  return true});
 const q=filters.q.trim();
 if(q){
  if(/^\d+$/.test(q))return r.filter(it=>String(it.issue)===q);
  const parsed=parseQuery(q);
  // multi-word query: if the exact phrase exists anywhere, search the phrase
  // (so לך לך finds the parsha, not every לך in the archive)
  if(!parsed.phrases.length&&parsed.tokens.length>=2){
   const phrase=parsed.tokens.join(' ');
   const phraseParsed={phrases:[phrase],tokens:[]};
   if(r.some(it=>scoreIssue(it,phraseParsed)>=0))parsed.phrases=[phrase],parsed.tokens=[];
  }
  r=r.map(it=>({it,score:scoreIssue(it,parsed)})).filter(x=>x.score>=0)
     .sort((a,b)=>b.score-a.score||b.it.issue-a.it.issue).map(x=>x.it);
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
  <div class="search-wrap"><input type="search" id="searchInput" autocomplete="off" placeholder="חיפוש: מילה, \"ביטוי מדויק\", או מספר גיליון…" value="${esc(filters.q)}"
   oninput="onSearch(this.value);showSuggest(this)" onfocus="showSuggest(this)" onblur="setTimeout(hideSuggest,180)"
   onkeydown="suggestKey(event,this)"><div class="suggest" id="suggest" hidden></div></div>
  ${available.length?`<button type="button" class="btn ghost addfilter" aria-expanded="${filterPick==='menu'}" onclick="toggleFilterMenu()">＋ הוספת מסנן</button>`:''}
  <select aria-label="מיון" onchange="filters.sort=this.value;shownCount=24;renderList()">
   <option value="new" ${filters.sort==='new'?'selected':''}>מהחדש לישן</option>
   <option value="old" ${filters.sort==='old'?'selected':''}>מהישן לחדש</option>
   ${remote?`<option value="likes" ${filters.sort==='likes'?'selected':''}>הכי אהובים</option>`:''}</select>
  ${filtersActive()?`<button class="btn ghost clearbtn" onclick="clearSearch()">ניקוי חיפוש</button>`:''}
  ${filterPick==='menu'?`<div class="filter-menu" role="group" aria-label="בחירת סוג מסנן">${available.map(([k,label])=>`<button type="button" class="chip" onclick="pickFilterType('${k}')">${label}</button>`).join('')}</div>`:''}
  ${pickLabel?`<div class="filter-pick"><label for="filterValue">${pickLabel}:</label>
   <select id="filterValue" class="filter-value" onchange="if(this.value)setFilter('${filterPick}',this.value)">
    <option value="">בחירת ${pickLabel}…</option>
    ${filterVals(filterPick).map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>
   <button type="button" class="btn ghost" onclick="cancelFilterPick()">ביטול</button></div>`:''}
  ${active.length?`<div class="active-filters">${active.map(([k,label])=>`<span class="active-chip">${label}: ${esc(filters[k])}<button type="button" aria-label="הסרת מסנן ${label}" onclick="removeFilter('${k}')">✕</button></span>`).join('')}</div>`:''}`;
}
function searchBar(){return `<div class="searchbar" id="searchbar">${searchBarInner()}</div>`}
let shownCount=24;
const filtersActive=()=>!!(filters.q.trim()||filters.year||filters.chumash||filters.parsha||filters.tag||filters.holiday);
function renderList(){
 const el=$('#list');if(!el)return;
 const isHome=(location.hash||'#/')==='#/'||location.hash==='';
 const latest=$('#latest');
 if(isHome&&!filtersActive()){el.innerHTML='';if(latest)latest.style.display='';observeCovers();return}
 if(latest)latest.style.display='none';
 const r=filtered();
 const q=filters.q.trim(),parsed=(q&&!/^\d+$/.test(q))?parseQuery(q):null;
 const page=isHome?r:r.slice(0,shownCount);
 el.innerHTML=r.length?`<p class="sub">${q?`נמצאו ${r.length} עלונים עבור „${esc(q)}”`:`נמצאו ${r.length} עלונים`}</p><div class="grid">${page.map((it,i)=>card(it,i,parsed?searchSnippets(it,parsed):null)).join('')}</div>${page.length<r.length?`<div style="text-align:center;margin-top:22px"><button class="btn" onclick="shownCount+=24;renderList()">הצגת עוד עלונים (${r.length-page.length} נוספים)</button></div>`:''}`
  :`<div class="empty">לא נמצאו עלונים לפי החיפוש הזה.<br><button class="btn" onclick="clearSearch()">ניקוי החיפוש</button></div>`;
 observeCovers();
}
function home(){
 const latest=DATA[DATA.length-1], years=uniq('year');
 app.innerHTML=`
 <section class="hero"><div class="kicker">עלון שבועי בדרכי החסידות</div>
  <h1>הרעיון השבועי</h1>
  <p>כל העלונים במקום אחד: לקרוא בנחת לפי מדורים, לחפש לפי פרשה, נושא או מילה, ולהדפיס את הקובץ המקורי.</p>
  <a class="btn" href="#/issue/${latest.id}">העלון האחרון · גיליון ${latest.issue}</a>
  <button class="btn ghost" onclick="randomIssue()">עלון אקראי</button>
  <a class="btn ghost" href="#/all">לכל הארכיון</a></section>
 <div class="stats">
  <div class="stat"><b>${DATA.length}</b><span>עלונים בארכיון</span></div>
  <div class="stat"><b>${DATA[0].issue}–${latest.issue}</b><span>טווח גיליונות</span></div>
  <div class="stat"><b>${years.length}</b><span>שנים · ${years.join(', ')}</span></div>
  <div class="stat"><b>${DATA.filter(x=>x.story.length).length}</b><span>סיפורים שבועיים</span></div>
  <div class="stat"><b>${DATA.filter(x=>x.pitgam.length).length}</b><span>פתגמי המלך</span></div></div>
 ${searchBar()}<div id="list"></div>
 <div id="latest"><h2 class="section">האחרונים שיצאו</h2><p class="sub">מהגיליונות החדשים ביותר בארכיון · <a href="#/all" style="text-decoration:underline">לכל העלונים</a></p>
 <div class="grid">${[...DATA].reverse().slice(0,6).map(card).join('')}</div></div>`;
 renderList();
}
function all(){app.innerHTML=`<h2 class="section">כל העלונים</h2><p class="sub">סינון לפי שנה, חומש, פרשה, מועד ונושא — או חיפוש חופשי בכל הטקסט</p>${searchBar()}<div id="list"></div>`;renderList()}
function paras(ps){return ps.map(p=>`<p>${esc(p)}</p>`).join('')}
function reader(id){
 const idx=DATA.findIndex(x=>x.id===id),it=DATA[idx];
 if(!it){app.innerHTML='<div class="empty">העלון לא נמצא</div>';return}
 const prev=DATA[idx-1],next=DATA[idx+1];
 app.innerHTML=`<article class="reader">
 <div class="reader-head"><div class="parsha">${esc(it.parsha?('פרשת '+it.parsha):(it.holidays[0]||''))}</div>
 <div class="meta">גיליון ${it.issue} · ${esc(it.hebrewDate)} · ${esc(it.year)}${it.shabbatTimes.length?` · זמני השבת (חיפה): ${it.shabbatTimes.join(' / ')}`:''} · מקור: ${srcLabel(it.source)}</div></div>
 <h1>${esc(it.title)}</h1>${it.subtitle?`<p class="subtitle">${esc(it.subtitle)}</p>`:''}
 ${it.summary?`<div class="summary"><b>תקציר (נוצר ב־AI):</b> ${esc(it.summary)}</div>`:''}
 <div class="ornament">✦ ✦ ✦</div>
 <div class="reader-actions">
  <button class="btn burg" onclick="downloadPdf('${it.id}')">הורדת PDF מקורי להדפסה</button>
  <button class="btn ghost" onclick="window.print()">הדפסת הטקסט</button>
  <button class="btn ghost" onclick="setClean(true)">מצב קריאה נקי</button>
  <button class="btn ghost" aria-label="הקטנת טקסט" onclick="bumpFont(-1)">א−</button>
  <button class="btn ghost" aria-label="הגדלת טקסט" onclick="bumpFont(1)">א+</button>
  <button class="btn ghost" onclick="shareIssue('${it.id}')">שיתוף</button>
  <button class="btn ghost" onclick="navigator.clipboard.writeText(location.href).then(()=>alert('הקישור הישיר לעלון הועתק'))">העתקת קישור</button>
  <button class="btn ghost" data-fav="${it.id}" data-fav-label="1" onclick="toggleFav('${it.id}')">${favs.has(it.id)?'★ במועדפים':'☆ הוספה למועדפים'}</button>
  ${remote?`<button class="btn" data-like="${it.id}" data-like-label="1" onclick="toggleLike('${it.id}')">${liked(it.id)?'♥':'♡'} ${likeCount(it.id)} לייקים</button>`:''}</div>
 ${it.incomplete?'<p class="sub" style="text-align:center">שים לב: בקובץ המקורי נמצא עמוד אחד בלבד, ייתכן שהעלון חסר חלק.</p>':''}
 <div class="paper">
  ${it.article.map(s=>`${s.heading?`<h2>${esc(s.heading)}</h2>`:''}${paras(s.paragraphs)}`).join('')}
  ${it.pitgam.map(s=>`<div class="box"><span class="box-title">פתגם המלך</span>${s.heading?`<h3>${esc(s.heading)}</h3>`:''}${paras(s.paragraphs)}</div>`).join('')}
  ${it.story.map(s=>`<div class="box"><span class="box-title">הסיפור השבועי</span>${s.heading?`<h3>${esc(s.heading)}</h3>`:''}${paras(s.paragraphs)}</div>`).join('')}
  ${it.dedications.length?`<div class="dedication">${it.dedications.map(esc).join('<br>')}</div>`:''}
 </div>
 <div class="prevnext">
  ${prev?`<a href="#/issue/${prev.id}"><small>העלון הקודם · גיליון ${prev.issue}</small>${esc(prev.parsha||'')} — ${esc(prev.title)}</a>`:'<span></span>'}
  ${next?`<a href="#/issue/${next.id}" style="text-align:left"><small>העלון הבא · גיליון ${next.issue}</small>${esc(next.parsha||'')} — ${esc(next.title)}</a>`:'<span></span>'}
 </div>
 ${remote?`<section class="comments"><h2>תגובות</h2>
  <div id="clist">${(comments[it.id]||[]).map(c=>`<div class="comment"><b>${esc(c.name||'אורח')}</b> <time>${new Date(c.created_at).toLocaleDateString('he-IL')}</time><div>${esc(c.body)}</div></div>`).join('')||'<p class="sub">עדיין אין תגובות. היו הראשונים.</p>'}</div>
  <input id="cname" placeholder="השם שלכם (לא חובה)">
  <textarea id="cbody" rows="3" placeholder="כתבו תגובה על העלון…"></textarea>
  <button class="btn burg" onclick="addComment('${it.id}')">שליחת תגובה</button>
 </section>`:''}
 </section></article>`;
}
async function addComment(id){
 const body=$('#cbody').value.trim(),name=$('#cname').value.trim()||'אורח';
 if(!body)return;
 const c={issue_id:id,name,body,created_at:new Date().toISOString()};
 if(remote){try{await sb('comments',{method:'POST',body:JSON.stringify({issue_id:id,name,body})})}catch(e){alert('שליחת התגובה נכשלה');return}}
 (comments[id]=comments[id]||[]).push(c);if(!remote)saveLocal();render();
}
function shareIssue(id){
 const it=DATA.find(x=>x.id===id),url=location.href;
 const text=`הרעיון השבועי · גיליון ${it.issue} · פרשת ${it.parsha||''} — ${it.title}`;
 if(navigator.share)navigator.share({title:text,text,url});
 else navigator.clipboard.writeText(text+'\n'+url).then(()=>alert('הקישור הועתק'));
}
function randomIssue(){location.hash='#/issue/'+DATA[Math.floor(Math.random()*DATA.length)].id}
function cleanCards(items,sec,fallback){
 return `<div class="clean-list">${items.map(it=>{
  const s=it[sec][0];
  const opening=(s.paragraphs[0]||'').slice(0,240);
  return `<a class="clean-card" href="#/issue/${it.id}">
   <h3>${esc(s.heading||fallback)}</h3>
   <p>${esc(opening)}${(s.paragraphs[0]||'').length>240?'…':''}</p>
   <span class="clean-meta">גיליון ${it.issue}${it.parsha?' · פרשת '+esc(it.parsha):''} · לקריאה בעלון ←</span>
  </a>`}).join('')}</div>`;
}
function stories(){
 const r=DATA.filter(x=>x.story.length&&x.story[0].paragraphs.join('').trim());
 app.innerHTML=`<h2 class="section">אינדקס הסיפורים</h2><p class="sub">${r.length} סיפורים שבועיים</p>${cleanCards(r,'story','הסיפור השבועי')}`;
}
function pitgamim(){
 const r=DATA.filter(x=>x.pitgam.length&&x.pitgam[0].paragraphs.join('').trim());
 app.innerHTML=`<h2 class="section">פתגמי המלך</h2><p class="sub">${r.length} פתגמים מהרבי</p>${cleanCards(r,'pitgam','פתגם המלך')}`;
}
function timeline(){
 const byYear={};DATA.forEach(it=>{(byYear[it.year]=byYear[it.year]||[]).push(it)});
 app.innerHTML=`<h2 class="section">ציר זמן</h2><p class="sub">העלונים שנה אחר שנה, גיליון אחר גיליון</p>
 <div class="timeline">${Object.entries(byYear).map(([y,items])=>`<div class="tl-year">${esc(y)} · ${items.length} עלונים</div>
  ${items.map(it=>`<div class="tl-item"><b>גיליון ${it.issue}</b><a href="#/issue/${it.id}">פרשת ${esc(it.parsha||it.holidays[0]||'')} — ${esc(it.title)}</a><span class="sub">${esc(it.hebrewDate)}</span></div>`).join('')}`).join('')}</div>`;
}
function favorites(){
 const r=DATA.filter(x=>favs.has(x.id));
 app.innerHTML=`<h2 class="section">המועדפים שלי</h2>${r.length?`<div class="grid">${r.map(card).join('')}</div>`:'<div class="empty">עדיין לא סימנתם עלונים במועדפים. לחצו ★ על עלון כדי לשמור אותו כאן.</div>'}`;
}

function settingsPage(){
 const sel=(k,opts)=>`<select onchange="setSetting('${k}',this.value)">${opts.map(([v,l])=>`<option value="${v}" ${String(SET[k])===String(v)?'selected':''}>${l}</option>`).join('')}</select>`;
 const chk=(k,l)=>`<label class="set-row"><span>${l}</span><input type="checkbox" ${SET[k]?'checked':''} onchange="setSetting('${k}',this.checked)"></label>`;
 app.innerHTML=`<h2 class="section">הגדרות</h2><p class="sub">ההתאמה האישית נשמרת בדפדפן הזה</p>
 <div class="settings">
  <label class="set-row"><span>גודל גופן <b>${SET.fs}</b></span>
   <input type="range" min="16" max="25" step="1" value="${SET.fs}" onchange="setSetting('fs',+this.value)"></label>
  <label class="set-row"><span>גופן קריאה</span>${sel('font',[['serif','סריף (Frank Ruhl)'],['sans','סנס (Heebo)']])}</label>
  <label class="set-row"><span>מצב תצוגה</span>${sel('theme',[['auto','אוטומטי'],['light','בהיר'],['dark','כהה']])}</label>
  <label class="set-row"><span>רוחב קריאה</span>${sel('width',[['680','צר'],['820','רגיל'],['980','רחב']])}</label>
  <label class="set-row"><span>ריווח שורות</span>${sel('lh',[['1.6','צפוף'],['1.85','רגיל'],['2.1','מרווח']])}</label>
  ${chk('showSummary','הצגת תקצירים בכרטיסים')}
  ${chk('showCover','הצגת תמונת חזית בכרטיסים')}
  <label class="set-row"><span>מיון ברירת מחדל</span>${sel('sort',[['new','מהחדש לישן'],['old','מהישן לחדש'],...(remote?[['likes','הכי אהובים']]:[])])}</label>
  <button class="btn ghost" onclick="resetSettings()">איפוס הגדרות</button>
 </div>`;
}

const scrollByHash={};let lastHash=null;
if('scrollRestoration' in history)history.scrollRestoration='manual';
function render(preserve){
 const h=location.hash||'#/';
 if(lastHash!==null)scrollByHash[lastHash]=scrollY;
 const sameRoute=preserve||h===lastHash;
 const keepY=sameRoute?scrollY:(scrollByHash[h]||0);
 const draftName=$('#cname')?.value,draftBody=$('#cbody')?.value;
 if(h.startsWith('#/issue/'))reader(h.slice(8));
 else if(h==='#/all')all();
 else if(h==='#/stories')stories();
 else if(h==='#/pitgamim')pitgamim();
 else if(h==='#/timeline')timeline();
 else if(h==='#/favorites')favorites();
 else if(h==='#/settings')settingsPage();
 else home();
 observeCovers();
 if(draftBody!==undefined&&$('#cbody')){$('#cbody').value=draftBody;if($('#cname'))$('#cname').value=draftName||''}
 window.scrollTo(0,h.startsWith('#/issue/')&&!sameRoute?0:keepY);
 lastHash=h;updateProgress();markBottomNav();if(!h.startsWith('#/issue/'))setClean(false);
}
window.addEventListener('hashchange',render);
$('#themeBtn').onclick=()=>{SET.theme=document.body.classList.contains('dark')?'light':'dark';applySettings()};
$('#fontBtn').onclick=()=>{SET.fs=SET.fs>=24?16:SET.fs+2;applySettings()};
applySettings();
function updateProgress(){
 const bar=$('#progress'),top=$('#toTop');if(!bar)return;
 const reader=location.hash.startsWith('#/issue/');
 const h=document.documentElement,max=h.scrollHeight-innerHeight;
 bar.style.width=(reader&&max>0?Math.min(100,scrollY/max*100):0)+'%';
 if(top)top.style.display=scrollY>600?'block':'none';
}
addEventListener('scroll',updateProgress,{passive:true});
// ---- mobile: menu, bottom bar, clean reading, swipe, pinch ----
function setClean(on){
 document.body.classList.toggle('clean',on);
 const b=$('#exitClean');if(b)b.hidden=!on;
}
$('#exitClean').onclick=()=>setClean(false);
addEventListener('keydown',e=>{if(e.key==='Escape')setClean(false)});
function bumpFont(d){SET.fs=Math.min(28,Math.max(15,SET.fs+d));applySettings()}
const menuBtn=$('#menuBtn'),mainNav=$('#mainNav');
menuBtn.onclick=()=>{
 const open=mainNav.classList.toggle('open');
 menuBtn.setAttribute('aria-expanded',open);
};
mainNav.addEventListener('click',e=>{if(e.target.tagName==='A'){mainNav.classList.remove('open');menuBtn.setAttribute('aria-expanded','false')}});
function markBottomNav(){
 const h=location.hash||'#/';
 const key=h==='#/'||h===''?'home':h==='#/all'?'search':h==='#/favorites'?'favorites':h==='#/settings'?'settings':'';
 document.querySelectorAll('#bottomBar a').forEach(a=>a.classList.toggle('on',a.dataset.nav===key));
}
document.querySelector('#bottomBar [data-nav="search"]').addEventListener('click',()=>{
 setTimeout(()=>{const i=$('#searchInput');if(i){i.focus();i.scrollIntoView({block:'center'})}},60);
});
// swipe between issues (reader only): horizontal, decisive, not while selecting text
let touchStart=null,pinchDist=0;
addEventListener('touchstart',e=>{
 if(e.touches.length===2){
  pinchDist=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  touchStart=null;return;
 }
 const t=e.touches[0];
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
 const id=location.hash.slice(8),idx=DATA.findIndex(x=>x.id===id);
 // RTL: swipe left (dx<0) = next issue, swipe right = previous
 const target=dx<0?DATA[idx+1]:DATA[idx-1];
 if(target)location.hash='#/issue/'+target.id;
},{passive:true});
(async()=>{try{DATA=await(await fetch('data.json?v=20261231b')).json();await loadSocial();render()}
catch(e){app.innerHTML='<div class="empty">לא הצלחנו לטעון את נתוני העלונים.</div>'}})();
