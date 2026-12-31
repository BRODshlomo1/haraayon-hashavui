const $=s=>document.querySelector(s), app=$('#app');
let DATA=[], likes={}, comments={}, favs=new Set(JSON.parse(localStorage.getItem('haraayon-favs')||'[]'));
const cfg=window.HARAAYON_CONFIG||{}, remote=!!(cfg.supabaseUrl&&cfg.supabaseAnonKey);
const clientId=localStorage.getItem('haraayon-client')||(()=>{const id=Math.random().toString(36).slice(2);localStorage.setItem('haraayon-client',id);return id})();
const esc=s=>(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
 if(remote){try{
   if(liked(id))await sb(`likes?issue_id=eq.${id}&client_id=eq.${clientId}`,{method:'DELETE'});
   else await sb('likes',{method:'POST',body:JSON.stringify({issue_id:id,client_id:clientId})});
 }catch(e){alert('לא הצלחנו לשמור את הלייק, נסו שוב');return}}
 likes[id]=likes[id]||[];
 likes[id]=liked(id)?likes[id].filter(x=>x!==clientId):[...likes[id],clientId];
 if(!remote)saveLocal(); render();
}
function toggleFav(id){favs.has(id)?favs.delete(id):favs.add(id);saveLocal();render()}
async function downloadPdf(id){
 const it=DATA.find(x=>x.id===id);
 const win=window.open('','_blank');
 try{
  const r=await fetch('pdfs-b64/'+id+'.txt');
  if(!r.ok)throw new Error(r.status);
  const b64=(await r.text()).trim();
  const bin=atob(b64),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  if(win)win.location=url;
  else{const a=document.createElement('a');a.href=url;a.download='haraayon-'+(it?it.issue:id)+'.pdf';a.click()}
  setTimeout(()=>URL.revokeObjectURL(url),60000);
 }catch(e){
  console.warn('pdf decode failed, falling back to direct file',e);
  if(win&&it)win.location=it.pdf;
  else if(it)location.href=it.pdf;
 }
}
function card(it,i=0){
 const snippet=it.summary||(it.article?.[0]?.paragraphs?.[0]||it.subtitle||'').slice(0,180);
 return `<article class="card" style="animation-delay:${Math.min(i*40,400)}ms">
  <div class="card-top"><span class="issue">גיליון ${it.issue??''}</span>
   <div class="parsha">${esc(it.parsha?('פרשת '+it.parsha):(it.holidays[0]||'הרעיון השבועי'))}</div>
   <div class="heb">${esc(it.hebrewDate)} · ${esc(it.year)}</div></div>
  <div class="card-body"><h3>${esc(it.title||'הרעיון השבועי')}</h3><p>${esc(snippet)}</p>${it.summary?'<div class="ai-note">התקציר נוצר ב־AI</div>':''}
   <div class="tags">${it.tags.slice(0,4).map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div></div>
  <div class="card-actions"><a class="btn burg" href="#/issue/${it.id}">לקריאה</a>
   <button class="btn ghost" onclick="downloadPdf('${it.id}')">PDF להדפסה</button>
   <button class="iconbtn ${favs.has(it.id)?'on':''}" title="מועדפים" onclick="toggleFav('${it.id}')">★</button>
   <button class="iconbtn ${liked(it.id)?'on':''}" title="לייק" onclick="toggleLike('${it.id}')">♥</button></div></article>`;
}
const uniq=k=>[...new Set(DATA.flatMap(x=>Array.isArray(x[k])?x[k]:[x[k]]).filter(Boolean))];
let filters={q:'',year:'',chumash:'',parsha:'',tag:'',holiday:'',sort:'new'};
function filtered(){
 let r=DATA.filter(it=>{
  if(filters.year&&it.year!==filters.year)return false;
  if(filters.chumash&&it.chumash!==filters.chumash)return false;
  if(filters.parsha&&it.parsha!==filters.parsha)return false;
  if(filters.tag&&!it.tags.includes(filters.tag))return false;
  if(filters.holiday&&!it.holidays.includes(filters.holiday))return false;
  if(filters.q){const q=filters.q.trim();
   if(/^\d+$/.test(q))return String(it.issue)===q;
   const hay=(it.title+' '+it.subtitle+' '+(it.summary||'')+' '+it.parsha+' '+it.tags.join(' ')+' '+it.text);
   return q.split(/\s+/).every(w=>hay.includes(w));}
  return true});
 if(filters.sort==='new')r=[...r].reverse();
 if(filters.sort==='old')r=[...r];
 if(filters.sort==='likes')r=[...r].sort((a,b)=>likeCount(b.id)-likeCount(a.id));
 return r;
}
function searchBar(){
 const sel=(k,label,vals)=>`<select onchange="filters.${k}=this.value;renderList()"><option value="">${label}: הכול</option>${vals.map(v=>`<option ${filters[k]===v?'selected':''} value="${esc(v)}">${esc(v)}</option>`).join('')}</select>`;
 return `<div class="searchbar">
  <input type="search" placeholder="חיפוש חופשי בטקסט, נושא, או מספר גיליון…" value="${esc(filters.q)}" oninput="filters.q=this.value;renderList()">
  ${sel('year','שנה',uniq('year'))}${sel('chumash','חומש',['בראשית','שמות','ויקרא','במדבר','דברים'].filter(c=>uniq('chumash').includes(c)))}
  ${sel('parsha','פרשה',uniq('parsha'))}${sel('tag','נושא',uniq('tags'))}${sel('holiday','מועד',uniq('holidays'))}
  <select onchange="filters.sort=this.value;renderList()">
   <option value="new" ${filters.sort==='new'?'selected':''}>מהחדש לישן</option>
   <option value="old" ${filters.sort==='old'?'selected':''}>מהישן לחדש</option>
   <option value="likes" ${filters.sort==='likes'?'selected':''}>הכי אהובים</option></select></div>
  <div class="chips">${uniq('tags').map(t=>`<button class="chip ${filters.tag===t?'on':''}" onclick="filters.tag=filters.tag==='${t}'?'':'${t}';render()">${esc(t)}</button>`).join('')}</div>`;
}
function renderList(){
 const r=filtered(),el=$('#list');if(!el)return;
 el.innerHTML=r.length?`<p class="sub">נמצאו ${r.length} עלונים</p><div class="grid">${r.map(card).join('')}</div>`
  :'<div class="empty">לא נמצאו עלונים לפי החיפוש הזה.<br><button class="btn" onclick="filters={q:\'\',year:\'\',chumash:\'\',parsha:\'\',tag:\'\',holiday:\'\',sort:\'new\'};render()">ניקוי החיפוש</button></div>';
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
 <h2 class="section">האחרונים שיצאו</h2><p class="sub">מהגיליונות החדשים ביותר בארכיון</p>
 <div class="grid">${[...DATA].reverse().slice(0,6).map(card).join('')}</div>`;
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
  <button class="btn ghost" onclick="shareIssue('${it.id}')">שיתוף</button>
  <button class="btn ghost" onclick="toggleFav('${it.id}')">${favs.has(it.id)?'★ במועדפים':'☆ הוספה למועדפים'}</button>
  <button class="btn" onclick="toggleLike('${it.id}')">${liked(it.id)?'♥':'♡'} ${likeCount(it.id)} לייקים</button></div>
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
 <section class="comments"><h2>תגובות</h2>
  <div id="clist">${(comments[it.id]||[]).map(c=>`<div class="comment"><b>${esc(c.name||'אורח')}</b> <time>${new Date(c.created_at).toLocaleDateString('he-IL')}</time><div>${esc(c.body)}</div></div>`).join('')||'<p class="sub">עדיין אין תגובות. היו הראשונים.</p>'}</div>
  <input id="cname" placeholder="השם שלכם (לא חובה)">
  <textarea id="cbody" rows="3" placeholder="כתבו תגובה על העלון…"></textarea>
  <button class="btn burg" onclick="addComment('${it.id}')">שליחת תגובה</button>
  ${remote?'':'<p class="sub">הערה: עד לחיבור שירות התגובות, תגובות ולייקים נשמרים בדפדפן הזה בלבד.</p>'}
 </section></article>`;
 window.scrollTo(0,0);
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
function stories(){
 const r=DATA.filter(x=>x.story.length);
 app.innerHTML=`<h2 class="section">אינדקס הסיפורים</h2><p class="sub">${r.length} סיפורים שבועיים</p>
 <div class="grid">${r.map((it,i)=>`<article class="card" style="animation-delay:${Math.min(i*30,400)}ms">
  <div class="card-top"><span class="issue">גיליון ${it.issue}</span><div class="parsha">פרשת ${esc(it.parsha||'')}</div><div class="heb">${esc(it.year)}</div></div>
  <div class="card-body"><h3>${esc(it.story[0].heading||it.title)}</h3><p>${esc((it.story[0].paragraphs[0]||'').slice(0,220))}</p></div>
  <div class="card-actions"><a class="btn burg" href="#/issue/${it.id}">לקריאת העלון</a></div></article>`).join('')}</div>`;
}
function pitgamim(){
 const r=DATA.filter(x=>x.pitgam.length);
 app.innerHTML=`<h2 class="section">פתגמי המלך</h2><p class="sub">${r.length} פתגמים מהרבי, גיליון אחר גיליון</p>
 <div class="grid">${r.map((it,i)=>`<article class="card" style="animation-delay:${Math.min(i*30,400)}ms">
  <div class="card-top"><span class="issue">גיליון ${it.issue}</span><div class="parsha">פרשת ${esc(it.parsha||'')}</div><div class="heb">${esc(it.year)}</div></div>
  <div class="card-body"><h3>${esc(it.pitgam[0].heading||'פתגם המלך')}</h3><p>${esc((it.pitgam[0].paragraphs.join(' ')||'').slice(0,300))}</p></div>
  <div class="card-actions"><a class="btn burg" href="#/issue/${it.id}">לקריאת העלון</a></div></article>`).join('')}</div>`;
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
function render(){
 const h=location.hash||'#/';
 if(h.startsWith('#/issue/'))reader(h.slice(8));
 else if(h==='#/all')all();
 else if(h==='#/stories')stories();
 else if(h==='#/pitgamim')pitgamim();
 else if(h==='#/timeline')timeline();
 else if(h==='#/favorites')favorites();
 else home();
}
window.addEventListener('hashchange',render);
$('#themeBtn').onclick=()=>{document.body.classList.toggle('dark');localStorage.setItem('haraayon-theme',document.body.classList.contains('dark')?'dark':'light')};
if(localStorage.getItem('haraayon-theme')==='dark')document.body.classList.add('dark');
let fs=parseInt(localStorage.getItem('haraayon-fs')||'19');
const applyFs=()=>{document.documentElement.style.setProperty('--fs',fs+'px');localStorage.setItem('haraayon-fs',fs)};
$('#fontBtn').onclick=()=>{fs=fs>=24?16:fs+2;applyFs()};applyFs();
(async()=>{try{DATA=await(await fetch('data.json')).json();await loadSocial();render()}
catch(e){app.innerHTML='<div class="empty">לא הצלחנו לטעון את נתוני העלונים.</div>'}})();
