#!/usr/bin/env python3
"""כלי תחזוקה לארכיון „הרעיון השבועי”.

הוספת עלון חדש בפקודה אחת:
    python3 add_issue.py path/to/issue.pdf [--dry-run]
    python3 add_issue.py path/to/issue.pdf --issue 701 --parsha וארא --year 'תשפ"ז'

בדיקת הארכיון הקיים בלי לשנות דבר:
    python3 add_issue.py --check

מה הכלי עושה בהוספה:
  * חילוץ טקסט מה־PDF (PyMuPDF אם מותקן, אחרת pdftotext של poppler).
  * זיהוי מספר גיליון / פרשה / תאריך עברי / שנה מהכותרת (עם אפשרות לעקוף בדגלים).
  * בדיקות: כפילות מספר גיליון ומזהה, תאריך עברי תקין מול הלוח העברי
    (כולל אורך חשוון/כסלו ושנה מעוברת, ובדיקת שבת), כותרות־זבל, זמני שבת תקינים.
  * קידוד ה־PDF ל־site/pdfs-b64/<id>.txt, העתק ל־site/pdfs/<id>.pdf,
    רינדור עמוד ראשון לחזית WebP ברוחב ~400px ל־site/covers-b64/<id>.txt,
    ועדכון site/data.json (כתיבה אטומית).

שגיאות (ERROR) עוצרות הוספה; אפשר לעקוף אותן במפורש עם --force.
אזהרות (WARN) אינן עוצרות. --dry-run מדפיס מה היה קורה בלי לכתוב קבצים.
--check רק קורא ומדווח; קוד יציאה 1 אם נמצאו שגיאות.
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

# ---------------------------------------------------------------- קבועים

PARSHIOT = {
    'בראשית': 'בראשית', 'נח': 'בראשית', 'לך לך': 'בראשית', 'וירא': 'בראשית',
    'חיי שרה': 'בראשית', 'תולדות': 'בראשית', 'ויצא': 'בראשית', 'וישלח': 'בראשית',
    'וישב': 'בראשית', 'מקץ': 'בראשית', 'ויגש': 'בראשית', 'ויחי': 'בראשית',
    'שמות': 'שמות', 'וארא': 'שמות', 'בא': 'שמות', 'בשלח': 'שמות', 'יתרו': 'שמות',
    'משפטים': 'שמות', 'תרומה': 'שמות', 'תצווה': 'שמות', 'כי תשא': 'שמות',
    'תשא': 'שמות', 'ויקהל': 'שמות', 'פקודי': 'שמות',
    'ויקרא': 'ויקרא', 'צו': 'ויקרא', 'שמיני': 'ויקרא', 'תזריע': 'ויקרא',
    'מצורע': 'ויקרא', 'אחרי מות': 'ויקרא', 'אחרי': 'ויקרא', 'קדושים': 'ויקרא',
    'אחרי קדושים': 'ויקרא', 'אמור': 'ויקרא', 'בהר': 'ויקרא', 'בחוקותי': 'ויקרא',
    'במדבר': 'במדבר', 'נשא': 'במדבר', 'בהעלותך': 'במדבר', 'שלח': 'במדבר',
    'קורח': 'במדבר', 'קרח': 'במדבר', 'חוקת': 'במדבר', 'בלק': 'במדבר',
    'פנחס': 'במדבר', 'מטות': 'במדבר', 'מסעי': 'במדבר', 'מטות מסעי': 'במדבר',
    'דברים': 'דברים', 'ואתחנן': 'דברים', 'עקב': 'דברים', 'ראה': 'דברים',
    'שופטים': 'דברים', 'כי תצא': 'דברים', 'תצא': 'דברים', 'כי תבוא': 'דברים',
    'תבוא': 'דברים', 'ניצבים': 'דברים', 'נצבים': 'דברים', 'וילך': 'דברים',
    'ניצבים וילך': 'דברים', 'נצבים וילך': 'דברים', 'האזינו': 'דברים',
    'וזאת הברכה': 'דברים',
}
HOLIDAYS = ['ראש השנה', 'יום הכיפורים', 'יום כיפור', 'סוכות', 'שמחת תורה',
            'חנוכה', 'פורים', 'פסח', 'שבועות', 'ל"ג בעומר', 'לג בעומר',
            "ג' תמוז", 'י"ט כסלו', "י' שבט", 'יו"ד שבט', 'שבת שובה',
            'שבת מברכים', 'שבת שירה', 'שבת חנוכה', 'חג הגאולה',
            'תשעה באב', 'שבת חזק']
TOPICS = {'גאולה ומשיח': ['גאולה', 'משיח'], 'שליחות': ['שליחות', 'שלוחים', 'שליח'],
          'אהבת ישראל': ['אהבת ישראל', 'כל יהודי', 'אחדות'], 'תשובה': ['תשובה'],
          'שמחה': ['שמחה', 'בשמחה'], 'אמונה ובטחון': ['אמונה', 'בטחון', 'ביטחון'],
          'תפילה': ['תפילה', 'תפילין'], 'שבת': ['שבת'], 'חינוך': ['חינוך', 'ילדים'],
          'תורה וחסידות': ['פנימיות התורה', 'חסידות', 'תניא'], 'הרבי': ['הרבי'],
          'אדמו"ר הזקן': ['אדמו"ר הזקן', 'רבנו הזקן'],
          'מצוות': ['מצוה', 'מצווה', 'מצוות'], 'צדקה וחסד': ['צדקה', 'חסד'],
          'ארץ ישראל': ['ארץ ישראל'], 'גלות': ['גלות'], 'נשמה': ['נשמה', 'נשמות'],
          'השגחה פרטית': ['השגחה'], 'בית המקדש': ['בית המקדש', 'משכן'],
          'סיפור חסידי': ['הסיפור השבועי']}

MONTH_ALIASES = {
    'תשרי': 'תשרי', 'מרחשון': 'חשוון', 'מר-חשוון': 'חשוון', 'מר חשוון': 'חשוון',
    'מרחשוון': 'חשוון', 'חשוון': 'חשוון', 'חשון': 'חשוון', 'כסלו': 'כסלו',
    'טבת': 'טבת', 'שבט': 'שבט', 'אדר': 'אדר', "אדר א'": "אדר א'",
    "אדר ב'": "אדר ב'", 'אדר א': "אדר א'", 'אדר ב': "אדר ב'",
    'ניסן': 'ניסן', 'אייר': 'אייר', 'סיון': 'סיון', 'תמוז': 'תמוז',
    'מנחם-אב': 'אב', 'מנחם אב': 'אב', 'אב': 'אב', 'אלול': 'אלול',
}
GEMATRIA = {'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8,
            'ט': 9, 'י': 10, 'כ': 20, 'ך': 20, 'ל': 30, 'מ': 40, 'ם': 40,
            'נ': 50, 'ן': 50, 'ס': 60, 'ע': 70, 'פ': 80, 'ף': 80, 'צ': 90,
            'ץ': 90, 'ק': 100, 'ר': 200, 'ש': 300, 'ת': 400}
WEEKDAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']


class Report:
    def __init__(self):
        self.errors, self.warnings, self.infos = [], [], []

    def error(self, msg): self.errors.append(msg)
    def warn(self, msg): self.warnings.append(msg)
    def info(self, msg): self.infos.append(msg)

    def print(self, title=None):
        if title:
            print(title)
        for m in self.errors:
            print(f'  [שגיאה] {m}')
        for m in self.warnings:
            print(f'  [אזהרה] {m}')
        for m in self.infos:
            print(f'  [מידע] {m}')
        print(f'  סיכום: {len(self.errors)} שגיאות, '
              f'{len(self.warnings)} אזהרות, {len(self.infos)} הערות מידע')


# ---------------------------------------------------------------- לוח עברי

def hebrew_leap(year):
    return ((7 * year + 1) % 19) < 7


def _new_year_molad(year):
    """יום ראש השנה לפי המולד + דחיית לא אד"ו ראש (אלגוריתם Dershowitz)."""
    months = (235 * year - 234) // 19
    parts = 12084 + 13753 * months
    day = months * 29 + parts // 25920
    if (3 * (day + 1)) % 7 < 3:
        day += 1
    return day


def rosh_hashanah_day(year):
    ny0, ny1, ny2 = (_new_year_molad(year - 1), _new_year_molad(year),
                     _new_year_molad(year + 1))
    if ny2 - ny1 == 356:      # דחיית גטר"ד
        delay = 2
    elif ny1 - ny0 == 382:    # דחיית בט"ו תקפ"ט
        delay = 1
    else:
        delay = 0
    return ny1 + delay


def hebrew_year_length(year):
    return rosh_hashanah_day(year + 1) - rosh_hashanah_day(year)


def month_lengths(year):
    """אורכי חודשים לפי סדר השנה (מתשרי), כרשימת (שם, ימים)."""
    length = hebrew_year_length(year)
    cheshvan = 30 if length % 10 == 5 else 29
    kislev = 29 if length % 10 == 3 else 30
    months = [('תשרי', 30), ('חשוון', cheshvan), ('כסלו', kislev),
              ('טבת', 29), ('שבט', 30)]
    if hebrew_leap(year):
        months += [("אדר א'", 30), ("אדר ב'", 29)]
    else:
        months += [('אדר', 29)]
    months += [('ניסן', 30), ('אייר', 29), ('סיון', 30), ('תמוז', 29),
               ('אב', 30), ('אלול', 29)]
    return months


def hebrew_date_day_number(year, month, day):
    """מספר יום מוחלט (יחסי) של תאריך עברי, או None אם החודש לא קיים בשנה."""
    total = rosh_hashanah_day(year)
    for name, length in month_lengths(year):
        if name == month:
            return total + day - 1
        total += length
    return None


# עוגן ידוע: כ"ג טבת תשפ"ז היה שבת (גיליון 700). ממנו נגזר יום השבוע.
_ANCHOR = None


def hebrew_weekday(year, month, day):
    """0=ראשון ... 6=שבת, או None אם התאריך לא קיים."""
    global _ANCHOR
    if _ANCHOR is None:
        _ANCHOR = hebrew_date_day_number(5787, 'טבת', 23)
    n = hebrew_date_day_number(year, month, day)
    if n is None:
        return None
    return (6 + (n - _ANCHOR)) % 7


def gematria_value(s):
    return sum(GEMATRIA.get(c, 0) for c in s if c in GEMATRIA)


def parse_hebrew_year(s):
    """'תשפ"ז' -> 5787. מחזיר None אם לא ניתן לפענח."""
    if not s:
        return None
    letters = ''.join(c for c in str(s) if c in GEMATRIA)
    if len(letters) < 3:
        return None
    value = gematria_value(letters)
    if value < 1000:
        value += 5000
    return value if 5600 <= value <= 6000 else None


def parse_hebrew_date(s):
    """מפענח מחרוזת תאריך עברי כמו 'כ"ג טבת', 'י"ט-כ\\' כסלו וימי החנוכה',
    'שבת ר"ח אדר', 'א\\'-ב\\' תשרי'. מחזיר (רשימת ימים, חודש מנורמל) או None."""
    if not s:
        return None
    text = str(s).replace('״', '"').replace('׳', "'").replace('־', '-')
    # חודש: ההתאמה הארוכה ביותר שמופיעה בטקסט
    month = None
    for alias in sorted(MONTH_ALIASES, key=len, reverse=True):
        if alias in text:
            month = MONTH_ALIASES[alias]
            month_pos = text.index(alias)
            break
    if not month:
        return None
    before = text[:month_pos]
    if 'ר"ח' in before or 'ראש חודש' in before:
        return [1], month
    # ימים בגימטריה לפני שם החודש (כולל טווח כמו י"ט-כ' או י"ב-י"ג)
    tokens = re.findall(r"[א-ת]{1,3}[\"'][א-ת]?|[א-ת]['\"]", before)
    days = []
    for tok in tokens:
        letters = ''.join(c for c in tok if c in GEMATRIA)
        if letters in ('יו', 'יה'):      # ט"ו / ט"ז נכתבים כך, לא י"ה/י"ו
            continue
        value = 10 if letters == 'יוד' else gematria_value(letters)  # יו"ד
        if 1 <= value <= 30 and letters not in ('שבת',):
            days.append(value)
    # טווח: אם נמצאו שני ימים סמוכים, זה טווח (למשל י"ט-כ')
    days = sorted(set(days))
    if not days:
        return None
    return days, month


def validate_hebrew_date(hebrew_date, year_str, rep, label, expect_shabbat=True):
    """בודק שהתאריך קיים בלוח של אותה שנה, ו(בדרך כלל) חל בשבת."""
    parsed = parse_hebrew_date(hebrew_date)
    year = parse_hebrew_year(year_str)
    if not hebrew_date:
        rep.warn(f'{label}: חסר תאריך עברי')
        return
    if not parsed:
        rep.warn(f'{label}: לא הצלחתי לפענח תאריך עברי "{hebrew_date}"')
        return
    if not year:
        rep.warn(f'{label}: לא הצלחתי לפענח שנה "{year_str}" — התאריך לא נבדק מול הלוח')
        return
    days, month = parsed
    lengths = dict(month_lengths(year))
    if month not in lengths:
        kind = 'מעוברת' if hebrew_leap(year) else 'פשוטה'
        rep.error(f'{label}: חודש {month} לא קיים בשנת {year_str} ({kind}) '
                  f'— התאריך "{hebrew_date}"')
        return
    for day in days:
        if day > lengths[month]:
            rep.error(f'{label}: אין {day} ב{month} בשנת {year_str} '
                      f'(בחודש {lengths[month]} ימים) — התאריך "{hebrew_date}"')
            return
    if expect_shabbat:
        weekdays = [hebrew_weekday(year, month, d) for d in days]
        if 6 not in weekdays:
            names = '/'.join(WEEKDAYS_HE[w] for w in weekdays)
            rep.warn(f'{label}: התאריך "{hebrew_date}" {year_str} חל ביום {names}, '
                     f'לא בשבת (ייתכן חג/מועד או טעות בתאריך)')


# ---------------------------------------------------------------- בדיקות קטנות

def is_garbage_heading(h):
    """כותרת־זבל: קצרה מדי, סימנים בלבד, שאריות חילוץ וכדומה."""
    if h is None:
        return True
    h = str(h).strip()
    if not h:
        return False          # כותרת ריקה היא מבנה תקין (פתיחה בלי כותרת)
    if len(h) <= 2:
        return True
    if '�' in h or '"]' in h or h.endswith('"]'):
        return True
    letters = [c for c in h if c.isalpha()]
    if not letters:
        return True
    hebrew = [c for c in letters if 'א' <= c <= 'ת']
    if not hebrew and len(h) <= 4:     # למשל "N" או "ב)" כבר נתפסו באורך
        return True
    if len(h) > 120:
        return True
    return False


def validate_shabbat_times(times, rep, label):
    if times is None:
        rep.warn(f'{label}: חסר שדה shabbatTimes')
        return
    if len(times) == 1:
        rep.warn(f'{label}: רק זמן שבת אחד רשום ({times[0]}) — חסר כניסה או צאת')
    if len(times) > 2:
        rep.warn(f'{label}: {len(times)} זמני שבת רשומים ({", ".join(map(str, times))})')
    for t in times:
        m = re.fullmatch(r'(\d{1,2}):(\d{2})', str(t))
        if not m or int(m.group(1)) > 23 or int(m.group(2)) > 59:
            rep.error(f'{label}: זמן שבת לא תקין "{t}" (צריך 00–23:00–59)')


# ---------------------------------------------------------------- חילוץ PDF

def clean_text(t):
    t = ''.join(c for c in t if unicodedata.category(c) != 'Cf')
    return t.replace('\u05f3', "'").replace('\u05f4', '"')


def extract_pdf(path):
    """מחזיר (טקסט, מספר עמודים, שם מנוע). PyMuPDF אם זמין, אחרת pdftotext."""
    try:
        import fitz  # PyMuPDF
        doc = fitz.open(path)
        text = '\f'.join(page.get_text() for page in doc)
        return clean_text(text), len(doc), 'PyMuPDF'
    except ImportError:
        pass
    if not shutil.which('pdftotext'):
        raise RuntimeError('אין PyMuPDF ואין pdftotext (poppler) — '
                           'התקינו אחד מהם: pip install PyMuPDF')
    r = subprocess.run(['pdftotext', str(path), '-'],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f'pdftotext נכשל: {r.stderr.strip()[:200]}')
    pages = None
    if shutil.which('pdfinfo'):
        info = subprocess.run(['pdfinfo', str(path)],
                              capture_output=True, text=True).stdout
        m = re.search(r'Pages:\s*(\d+)', info)
        pages = int(m.group(1)) if m else None
    if pages is None:
        pages = max(1, r.stdout.count('\f'))
    return clean_text(r.stdout), pages, 'pdftotext'


def render_cover_webp(pdf_path, width=400):
    """מרנדר עמוד ראשון ל־WebP ברוחב ~400px ומחזיר bytes."""
    try:
        from PIL import Image
    except ImportError:
        raise RuntimeError('חסרה Pillow לרינדור החזית: pip install Pillow')
    img = None
    try:
        import fitz
        doc = fitz.open(pdf_path)
        page = doc[0]
        zoom = width / page.rect.width
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        img = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    except ImportError:
        if not shutil.which('pdftoppm'):
            raise RuntimeError('אין PyMuPDF ואין pdftoppm (poppler) לרינדור חזית')
        import tempfile
        with tempfile.TemporaryDirectory() as td:
            prefix = os.path.join(td, 'cover')
            r = subprocess.run(['pdftoppm', '-png', '-f', '1', '-l', '1',
                                '-scale-to-x', str(width), '-scale-to-y', '-1',
                                str(pdf_path), prefix],
                               capture_output=True, text=True)
            if r.returncode != 0:
                raise RuntimeError(f'pdftoppm נכשל: {r.stderr.strip()[:200]}')
            png = next(Path(td).glob('cover*.png'), None)
            if png is None:
                raise RuntimeError('pdftoppm לא יצר תמונה')
            img = Image.open(png).convert('RGB')
            img.load()
    if img.width != width:
        img = img.resize((width, round(img.height * width / img.width)))
    buf = io.BytesIO()
    img.save(buf, 'WEBP', quality=80)
    return buf.getvalue()


# ---------------------------------------------------------------- זיהוי מהכותרת

def detect_issue(text, filename):
    head = text[:2500]
    m = re.search(r'(?:גליון|גיליון|עלון)(?:\s+מספר)?\s*(\d{2,4})', head)
    if m:
        return int(m.group(1))
    m = re.search(r'(?:גליון|גיליון|עלון)\s*(\d{2,4})', filename)
    return int(m.group(1)) if m else None


def detect_parsha(header, filename):
    m = re.search(r'פרש(?:ת|ות)\s+([א-ת"\'\- ]+?)(?:\s*\||\s+-\s|\s+,|\s+\d|\s+שנת|\s+הי\')',
                  header)
    candidates = []
    if m:
        candidates.append(m.group(1).strip(' -'))
    candidates += [header, filename]
    for cand in candidates:
        cand = re.sub(r'\s+', ' ', cand.replace('־', ' ').replace('-', ' ')).strip()
        for p in sorted(PARSHIOT, key=len, reverse=True):
            if cand == p or cand.startswith(p + ' ') or (cand in (header, filename) and p in cand):
                return p
    return None


def detect_hebrew_date(header, parsha):
    # קטע בין פרשה/מועד לבין "שנת/הי'" בכותרת, למשל: פרשת שמות | ... | כ"ג טבת הי' תהא...
    m = re.search(r'\|\s*([^|]{2,60}?)\s*(?:שנת|הי\'|התש)', header)
    if m:
        seg = m.group(1).strip(' ,-')
        # אם הקטע כולל גם "שבת מברכים חודש שבט | כ"ג טבת" — קחו את החלק האחרון
        parts = [p.strip() for p in seg.split('|') if p.strip()]
        for part in reversed(parts):
            if parse_hebrew_date(part):
                return part
        if parse_hebrew_date(seg):
            return seg
    # חיפוש ישיר: יום בגימטריה + חודש
    months = '|'.join(sorted((re.escape(a) for a in MONTH_ALIASES),
                             key=len, reverse=True))
    m = re.search(r'([א-ת]{1,3}["\'][א-ת]?)\s+(?:ב)?(' + months + r')', header)
    if m:
        return f'{m.group(1)} {m.group(2)}'
    return ''


def detect_year(header, issue):
    # רק מהכותרת — בגוף העלון מופיעות שנים אחרות (למשל שיחות תשנ"ב)
    head = header
    m = re.search(r'(תש[א-ת]"[א-ת])', head)
    if m:
        return m.group(1)
    # ראשי תיבות של השנה, למשל: הי' תהא שנת פלאות זהותינו = ה'תשפ"ז
    words = re.findall(r"[א-ת][א-ת\"']*", head)
    for i in range(len(words) - 4):
        initials = ''.join(w[0] for w in words[i:i + 5])
        if re.fullmatch(r'התש[א-ת][א-ת]', initials):
            y = initials[1:]
            return f'{y[:3]}"{y[3]}'
    # נפילה לרצף הגיליונות הידוע
    if issue:
        for lo, hi, y in [(560, 612, 'תשפ"ד'), (613, 660, 'תשפ"ה'),
                          (661, 691, 'תשפ"ו'), (692, 720, 'תשפ"ז')]:
            if lo <= issue <= hi:
                return y
    return ''


def detect_shabbat_times(text):
    """זמנים רק מאזור 'זמני השבת' בתחילת העלון; מחזיר (תקינים, לא־תקינים)."""
    head = text[:3000]
    idx = head.find('זמני השבת')
    zone = head[idx:idx + 400] if idx >= 0 else head[:600]
    found = re.findall(r'\b\d{1,2}:\d{2}\b', zone)
    valid, invalid = [], []
    for t in found:
        h, mnt = map(int, t.split(':'))
        (valid if h <= 23 and mnt <= 59 else invalid).append(t)
    return valid[:2], invalid


# ---------------------------------------------------------------- פירוק למדורים

def split_sections(text, rep, label):
    """מפרק טקסט ל־title/subtitle/article/pitgam/story/dedications,
    באותו מבנה כמו data.json הקיים. כותרות־זבל מושמטות ומדווחות."""
    lines = [l.strip() for l in text.replace('\f', '\n\f\n').split('\n')]
    out = []
    for i, l in enumerate(lines):
        if not l:
            out.append('')
            continue
        if i < 3 and ('גליון' in l or 'גיליון' in l):
            continue
        if (l in ('הרעיון השבועי', 'הרעיון השב', 'ועי')
                or 'עלון שבועי בדרכי החסידות' in l
                or l.startswith('הרעיון השב') or 'הרעיֹו' in l
                or 'כניסת השבת יציאת' in l):
            continue
        if 'מהנלמד בכולל' in l or 'רב בית הכנסת ובית המדרש' in l:
            continue
        if l in ('זמני השבת', 'השבת', 'זמני', '(חיפה)', 'כניסת', 'צאת',
                 'השבת:', 'כניסת השבת', 'יציאת השבת:', 'זמני החג') \
                or re.fullmatch(r'\d{1,2}:\d{2}', l):
            continue
        out.append(l)
    blocks, cur = [], []
    for l in out:
        if l == '\f':
            if cur:
                blocks.append(cur); cur = []
            blocks.append(['\f'])
        elif l:
            cur.append(l)
        elif cur:
            blocks.append(cur); cur = []
    if cur:
        blocks.append(cur)

    title, subtitle = '', ''
    if blocks and blocks[0] != ['\f'] and len(blocks[0][0]) < 100:
        first = blocks.pop(0)
        title = first[0]
        if len(first) > 1:
            subtitle = ' '.join(first[1:])
    if not subtitle and blocks and blocks[0] != ['\f'] \
            and len(' '.join(blocks[0])) < 110 and len(blocks[0]) <= 2:
        subtitle = ' '.join(blocks.pop(0))
    if len(subtitle) > 220:      # כנראה גוף טקסט, לא כותרת משנה
        blocks.insert(0, [subtitle])
        subtitle = ''

    pitgam, story, dedications, article = [], [], [], []
    if ['\f'] in blocks:
        br = blocks.index(['\f'])
        label_idx = [i for i, b in enumerate(blocks[:br])
                     if 'פתגם המלך' in ' '.join(b) and len(' '.join(b)) < 60]
        if label_idx and br >= 3:
            tail = blocks[br - 2:br]
            if len(' '.join(tail[0])) <= 90 \
                    and 'כניסת השבת' not in ' '.join(tail[0]) \
                    and 'זמני השבת' not in ' '.join(tail[0]):
                pitgam = [{'heading': ' '.join(tail[0]),
                           'paragraphs': [' '.join(tail[1])]}]
                blocks = blocks[:br - 2] + blocks[br:]
                br = blocks.index(['\f'])
            for i in sorted([i for i, b in enumerate(blocks[:br])
                             if 'פתגם המלך' in ' '.join(b)
                             and len(' '.join(b)) < 60], reverse=True):
                blocks.pop(i)
    mode = 'article'
    for b in blocks:
        if b == ['\f']:
            if mode == 'pitgam':
                mode = 'article'
            continue
        joined = ' '.join(b)
        if 'פתגם המלך' in joined and len(joined) < 220:
            mode = 'pitgam'
            pitgam.append({'heading': joined.replace('פתגם המלך', '').strip(' -|'),
                           'paragraphs': []})
            continue
        if 'הסיפור השבועי' in joined and len(joined) < 140:
            mode = 'story'
            story.append({'heading': joined.replace('הסיפור השבועי', '').strip(' -|'),
                          'paragraphs': []})
            continue
        if re.search(r'לעילוי נשמת|לע"נ|עלון זה מוקדש|מוקדש לעילוי', joined) \
                and len(joined) < 400:
            dedications.append(joined)
            continue
        if mode == 'pitgam' and pitgam and len(pitgam[-1]['paragraphs']) < 3:
            pitgam[-1]['paragraphs'].append(joined)
            continue
        if mode == 'story' and story:
            story[-1]['paragraphs'].append(joined)
            continue
        if len(b) == 1 and len(joined) <= 65 \
                and not joined.endswith(('.', ',', ':', ';')):
            if is_garbage_heading(joined):
                rep.warn(f'{label}: כותרת־זבל הושמטה בפירוק: "{joined}"')
                if not article:
                    article.append({'heading': '', 'paragraphs': []})
                continue
            article.append({'heading': joined, 'paragraphs': []})
        else:
            if not article:
                article.append({'heading': '', 'paragraphs': []})
            article[-1]['paragraphs'].append(joined)
    return title, subtitle, article, pitgam, story, dedications


# ---------------------------------------------------------------- נתוני הארכיון

def site_dir(root):
    return Path(root) / 'site'


def load_data(root):
    path = site_dir(root) / 'data.json'
    if not path.exists():
        raise RuntimeError(f'לא נמצא {path}')
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, list):
        raise RuntimeError('data.json אינו רשימה')
    return data


def check_archive(root):
    """בדיקת הארכיון הקיים בלבד — בלי לשנות שום קובץ."""
    rep = Report()
    site = site_dir(root)
    try:
        data = load_data(root)
    except Exception as e:
        rep.error(f'data.json לא תקין: {e}')
        return rep, []
    rep.info(f'נמצאו {len(data)} עלונים ב־data.json')

    ids = Counter(x.get('id') for x in data)
    for id_, n in ids.items():
        if n > 1:
            rep.error(f'מזהה כפול: {id_} ({n} פעמים)')
    issues = Counter(x.get('issue') for x in data if x.get('issue') is not None)
    for issue, n in sorted(issues.items()):
        if n > 1:
            who = ', '.join(f"{x.get('id')} ({x.get('parsha')})"
                            for x in data if x.get('issue') == issue)
            rep.error(f'מספר גיליון כפול: {issue} — {who}')
    if issues:
        missing = [i for i in range(min(issues), max(issues) + 1)
                   if i not in issues]
        if missing:
            rep.info(f'גיליונות חסרים ברצף {min(issues)}–{max(issues)} '
                     f'({len(missing)}): {", ".join(map(str, missing))}')

    known_files = {'pdfs': set(), 'pdfs-b64': set(), 'covers-b64': set()}
    for x in data:
        label = f"גיליון {x.get('issue')} ({x.get('id')})"
        for field in ('id', 'issue', 'parsha', 'hebrewDate', 'year', 'title',
                      'article', 'pdf', 'cover'):
            if x.get(field) in (None, ''):
                # פרשה ריקה מותרת במועדים (ראש השנה/יום הכיפורים)
                if field == 'parsha' and x.get('holidays'):
                    rep.warn(f'{label}: אין פרשה (מועד: {", ".join(x["holidays"])})')
                else:
                    rep.warn(f'{label}: שדה חסר/ריק: {field}')
        if x.get('issuePrinted') not in (None, x.get('issue')):
            rep.warn(f"{label}: המספר המודפס בעלון הוא {x.get('issuePrinted')}, "
                     f"המספר בארכיון {x.get('issue')}")
        validate_hebrew_date(x.get('hebrewDate', ''), x.get('year', ''), rep,
                             label, expect_shabbat=bool(x.get('parsha')))
        validate_shabbat_times(x.get('shabbatTimes'), rep, label)
        if is_garbage_heading(x.get('title', '')) and x.get('title'):
            rep.warn(f'{label}: כותרת חשודה כזבל: "{x.get("title")}"')
        if len(x.get('subtitle', '')) > 220:
            rep.warn(f"{label}: כותרת משנה ארוכה מדי ({len(x['subtitle'])} תווים) "
                     f'— כנראה גוף טקסט')
        for section in ('article', 'pitgam', 'story'):
            for sec in x.get(section, []) or []:
                h = sec.get('heading', '')
                if h and is_garbage_heading(h):
                    rep.warn(f'{label}: כותרת־זבל ב{section}: "{h}"')
        if not x.get('summary'):
            rep.warn(f'{label}: חסר תקציר')
        if x.get('incomplete'):
            rep.warn(f'{label}: מסומן כלא־שלם (incomplete)')

        # קבצים
        pdf_rel = x.get('pdf') or f"pdfs/{x.get('id')}.pdf"
        pdf_path = site / pdf_rel
        known_files['pdfs'].add(Path(pdf_rel).name)
        pdf_bytes = None
        if not pdf_path.exists():
            rep.error(f'{label}: חסר קובץ PDF: site/{pdf_rel}')
        else:
            pdf_bytes = pdf_path.read_bytes()
            if not pdf_bytes.startswith(b'%PDF'):
                rep.error(f'{label}: site/{pdf_rel} אינו PDF תקין')
        for sub, kind in (('pdfs-b64', 'PDF'), ('covers-b64', 'חזית')):
            name = f"{x.get('id')}.txt"
            known_files[sub].add(name)
            p = site / sub / name
            if not p.exists():
                rep.error(f'{label}: חסר קובץ {kind}: site/{sub}/{name}')
                continue
            try:
                raw = base64.b64decode(p.read_text(encoding='ascii').strip(),
                                       validate=True)
            except Exception:
                rep.error(f'{label}: site/{sub}/{name} אינו base64 תקין')
                continue
            if sub == 'pdfs-b64':
                if not raw.startswith(b'%PDF'):
                    rep.error(f'{label}: site/{sub}/{name} לא מתפענח ל־PDF')
                elif pdf_bytes is not None and raw != pdf_bytes:
                    rep.error(f'{label}: site/{sub}/{name} שונה מה־PDF ב־site/{pdf_rel}')
            else:
                if not (raw[:4] == b'RIFF' and raw[8:12] == b'WEBP'):
                    rep.error(f'{label}: site/{sub}/{name} לא מתפענח ל־WebP')
                else:
                    try:
                        from PIL import Image
                        with Image.open(io.BytesIO(raw)) as im:
                            if not 300 <= im.width <= 800:
                                rep.warn(f'{label}: רוחב חזית {im.width}px '
                                         f'(מצופה ~400–600)')
                    except ImportError:
                        pass
                    except Exception:
                        rep.error(f'{label}: חזית WebP פגומה ב־site/{sub}/{name}')
    for sub, known in known_files.items():
        d = site / sub
        if d.is_dir():
            orphans = sorted(f.name for f in d.iterdir()
                             if f.is_file() and f.name not in known)
            for name in orphans:
                rep.warn(f'קובץ יתום (אין עלון שמצביע עליו): site/{sub}/{name}')
    return rep, data


# ---------------------------------------------------------------- הוספת עלון

def build_item(pdf_path, data, args, rep):
    pdf_bytes = Path(pdf_path).read_bytes()
    if not pdf_bytes.startswith(b'%PDF'):
        rep.error(f'{pdf_path} אינו קובץ PDF')
        return None
    text, pages, engine = extract_pdf(pdf_path)
    rep.info(f'חולץ טקסט ב־{engine}: {pages} עמודים, {len(text.strip())} תווים')
    if len(text.strip()) < 500:
        rep.error('מעט מאוד טקסט חולץ — ייתכן PDF סרוק בלי שכבת טקסט')
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    header = ' '.join(lines[:3])
    filename = Path(pdf_path).name

    issue = args.issue or detect_issue(text, filename)
    parsha = args.parsha or detect_parsha(header, filename)
    hebrew_date = args.hebrew_date or detect_hebrew_date(header, parsha)
    year = args.year or detect_year(header, issue)
    label = f'גיליון {issue}' if issue else 'עלון חדש'

    if not issue:
        rep.error('לא זוהה מספר גיליון מהכותרת — ציינו --issue')
    if not parsha:
        rep.warn('לא זוהתה פרשה מהכותרת — ציינו --parsha אם זו לא שבת מועד')
    if not hebrew_date:
        rep.warn('לא זוהה תאריך עברי מהכותרת — ציינו --hebrew-date')
    if not year:
        rep.warn('לא זוהתה שנה מהכותרת — ציינו --year')
    rep.info(f'זוהה: גיליון={issue} פרשה={parsha} תאריך={hebrew_date} שנה={year}')

    # כפילויות
    if issue and any(x.get('issue') == issue for x in data):
        who = ', '.join(f"{x.get('id')} ({x.get('parsha')}, {x.get('hebrewDate')})"
                        for x in data if x.get('issue') == issue)
        rep.error(f'מספר גיליון {issue} כבר קיים בארכיון: {who}')
    sha = hashlib.sha256(pdf_bytes).hexdigest()
    item_id = f'{issue or "x"}-{sha[:8]}'
    if any(x.get('id') == item_id for x in data):
        rep.error(f'מזהה {item_id} כבר קיים — אותו קובץ כבר בארכיון')

    validate_hebrew_date(hebrew_date, year, rep, label,
                         expect_shabbat=bool(parsha))
    times, invalid_times = detect_shabbat_times(text)
    for t in invalid_times:
        rep.error(f'{label}: זמן שבת לא תקין בעלון: "{t}" '
                  f'(לא יישמר; בדקו את המקור)')
    validate_shabbat_times(times, rep, label)

    title, subtitle, article, pitgam, story, dedications = \
        split_sections(text, rep, label)
    if args.title:
        title = args.title
    if not title or is_garbage_heading(title):
        rep.warn(f'כותרת לא זוהתה/חשודה ("{title}") — '
                 f'נופל ל"פרשת {parsha}"; אפשר --title')
        title = f'פרשת {parsha}' if parsha else 'הרעיון השבועי'
    summary = args.summary or ''
    if not summary:
        first_para = next((p for sec in article for p in sec['paragraphs']), '')
        summary = re.sub(r'\s+', ' ', first_para)[:240].strip()
        rep.warn('תקציר נוצר אוטומטית מפתיחת המאמר — מומלץ לערוך אותו '
                 'ב־data.json או להעביר --summary')
    rep.warn('פירוק המדורים אוטומטי לפי סדר החילוץ — בעלון דו־טורי ייתכן '
             'ערבוב בין מאמר/פתגם/סיפור; עברו על הרשומה החדשה ב־data.json לפני העלאה')
    tags = [tag for tag, words in TOPICS.items()
            if sum(text.count(w) for w in words) >= 3]
    holidays = [h for h in HOLIDAYS if h in header or h in filename]
    now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
    item = {
        'id': item_id, 'issue': issue, 'issuePrinted': issue,
        'parsha': parsha, 'chumash': PARSHIOT.get(parsha, '') if parsha else '',
        'hebrewDate': hebrew_date, 'year': year, 'header': header,
        'title': title, 'subtitle': subtitle, 'article': article,
        'pitgam': pitgam, 'story': story, 'dedications': dedications,
        'tags': tags, 'holidays': holidays, 'shabbatTimes': times,
        'pdf': f'pdfs/{item_id}.pdf', 'pdfFilename': filename,
        'source': ['manual'], 'sourceDate': now,
        'versions': [{'source': 'manual', 'date': now, 'filename': filename,
                      'sha256': sha[:12], 'size': len(pdf_bytes)}],
        'pages': pages, 'chars': len(text.strip()),
        'text': re.sub(r'\s+', ' ', text)[:20000],
        'incomplete': pages == 1 and len(text.strip()) < 4000,
        'summary': summary, 'cover': f'covers-b64/{item_id}.txt',
    }
    return item, pdf_bytes


def add_issue(root, pdf_path, args):
    rep = Report()
    data = load_data(root)
    built = build_item(pdf_path, data, args, rep)
    if built is None:
        rep.print('בדיקות הוספה:')
        return 1
    item, pdf_bytes = built
    rep.print('בדיקות הוספה:')
    if rep.errors and not args.force:
        print('ההוספה נעצרה בגלל שגיאות. תקנו, או הריצו עם --force לעקיפה מודעת.')
        return 1
    site = site_dir(root)
    targets = [site / 'pdfs' / f"{item['id']}.pdf",
               site / 'pdfs-b64' / f"{item['id']}.txt",
               site / 'covers-b64' / f"{item['id']}.txt",
               site / 'data.json']
    if args.dry_run:
        print(f"[dry-run] היה נוסף: גיליון {item['issue']} ({item['id']}) "
              f"פרשת {item['parsha']}, {item['hebrewDate']} {item['year']}, "
              f"כותרת: {item['title']}")
        print('[dry-run] קבצים שהיו נכתבים:')
        for t in targets:
            print(f'  {t}')
        print('[dry-run] לא נכתב שום קובץ.')
        return 0
    cover = render_cover_webp(pdf_path, width=400)
    for sub in ('pdfs', 'pdfs-b64', 'covers-b64'):
        (site / sub).mkdir(parents=True, exist_ok=True)
    (site / 'pdfs' / f"{item['id']}.pdf").write_bytes(pdf_bytes)
    (site / 'pdfs-b64' / f"{item['id']}.txt").write_text(
        base64.b64encode(pdf_bytes).decode('ascii'), encoding='ascii')
    (site / 'covers-b64' / f"{item['id']}.txt").write_text(
        base64.b64encode(cover).decode('ascii'), encoding='ascii')
    data.append(item)
    data.sort(key=lambda x: (x.get('issue') or 0, x.get('sourceDate') or ''))
    tmp = site / 'data.json.tmp'
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
    os.replace(tmp, site / 'data.json')
    print(f"נוסף גיליון {item['issue']} ({item['id']}): פרשת {item['parsha']}, "
          f"{item['hebrewDate']} {item['year']}")
    print('נכתבו: ' + ', '.join(str(t) for t in targets))
    print('מומלץ עכשיו: python3 add_issue.py --check, ואז העלאה ל־GitHub '
          '(ראו README — קבצי b64 קודם, data.json אחרון).')
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(
        description='הוספת עלון לארכיון „הרעיון השבועי” / בדיקת הארכיון')
    ap.add_argument('pdf', nargs='?', help='קובץ PDF של העלון החדש')
    ap.add_argument('--check', action='store_true',
                    help='בדיקת הארכיון הקיים בלבד, בלי שינוי')
    ap.add_argument('--dry-run', action='store_true',
                    help='בדיקה והדפסה בלי לכתוב קבצים')
    ap.add_argument('--force', action='store_true',
                    help='הוספה גם אם יש שגיאות בדיקה (עקיפה מודעת)')
    ap.add_argument('--issue', type=int, help='מספר גיליון (עוקף זיהוי)')
    ap.add_argument('--parsha', help='פרשה (עוקף זיהוי)')
    ap.add_argument('--hebrew-date', help='תאריך עברי, למשל \'א\' שבט\'')
    ap.add_argument('--year', help='שנה, למשל \'תשפ"ז\'')
    ap.add_argument('--title', help='כותרת (עוקף זיהוי)')
    ap.add_argument('--summary', help='תקציר ערוך (אחרת נוצר אוטומטית)')
    ap.add_argument('--root', default=str(Path(__file__).resolve().parent),
                    help='שורש הפרויקט (ברירת מחדל: תיקיית הסקריפט)')
    args = ap.parse_args(argv)
    if args.check:
        rep, _ = check_archive(args.root)
        rep.print('בדיקת ארכיון (בלי שינוי):')
        return 1 if rep.errors else 0
    if not args.pdf:
        ap.error('צריך קובץ PDF, או --check לבדיקת הארכיון')
    if not Path(args.pdf).exists():
        print(f'לא נמצא קובץ: {args.pdf}', file=sys.stderr)
        return 2
    try:
        return add_issue(args.root, args.pdf, args)
    except RuntimeError as e:
        print(f'שגיאה: {e}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
