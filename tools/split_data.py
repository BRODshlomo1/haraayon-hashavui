#!/usr/bin/env python3
"""Split site/data.json into catalog.json (light), issues/<id>.json (full),
search.json (precomputed normalized full text). Merges /tmp/enrich.json if present."""
import json, os, re, sys
ROOT = os.path.expanduser('~/workspace/haraayon-archive/site')
data = json.load(open(f'{ROOT}/data.json'))
enrich = {}
if os.path.exists('/tmp/enrich.json'):
    enrich = json.load(open('/tmp/enrich.json')).get('issues', {})
FIN = str.maketrans({'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'})
def norm(s):
    s = re.sub(r'[\u0591-\u05c7]', '', s or '')
    s = s.replace('״','"').replace('”','"').replace('„','"').replace('׳',"'").replace('’',"'").replace('‘',"'").replace('`',"'")
    s = s.translate(FIN).replace('"','').replace("'",'')
    return re.sub(r'\s+', ' ', s).lower()
def opening(sec):
    if not sec: return None
    s = sec[0]
    return {'heading': s.get('heading',''), 'opening': (s['paragraphs'][0][:240] if s.get('paragraphs') else '')}
os.makedirs(f'{ROOT}/issues', exist_ok=True)
catalog, search = [], []
for it in data:
    e = enrich.get(it['id'], {})
    cat = {k: it.get(k) for k in ('id','issue','issuePrinted','parsha','chumash','year','title','subtitle',
           'summary','tags','holidays','cover','incomplete','chars','pages')}
    cat['hebrewDate'] = e.get('hebrewDateUniform') or it.get('hebrewDate','')
    cat['gregorianDate'] = e.get('gregorianDate','')
    cat['shortTitle'] = e.get('shortTitle') or it.get('title','')
    cat['headings'] = [s['heading'] for sec in ('article','pitgam','story') for s in it.get(sec,[]) if s.get('heading')]
    cat['storyCard'] = opening(it.get('story'))
    cat['pitgamCard'] = opening(it.get('pitgam'))
    cat['readingMinutes'] = max(1, round(it.get('chars',0)/900))
    catalog.append(cat)
    full = {k: it.get(k) for k in ('id','issue','parsha','chumash','year','title','subtitle','summary',
            'article','pitgam','story','dedications','shabbatTimes','incomplete','tags','holidays')}
    full['hebrewDate'] = cat['hebrewDate']; full['gregorianDate'] = cat['gregorianDate']
    json.dump(full, open(f"{ROOT}/issues/{it['id']}.json",'w'), ensure_ascii=False, separators=(',',':'))
    search.append({'id': it['id'], 'text': it.get('text',''), 'n': norm(it.get('text',''))})
json.dump(catalog, open(f'{ROOT}/catalog.json','w'), ensure_ascii=False, separators=(',',':'))
json.dump(search, open(f'{ROOT}/search.json','w'), ensure_ascii=False, separators=(',',':'))
for f in ('catalog.json','search.json'):
    print(f, os.path.getsize(f'{ROOT}/{f}'))
print('issues', len(catalog), 'enriched', len(enrich))
