#!/usr/bin/env python3
"""Generate SEO landing pages, robots.txt, sitemap.xml and feed.xml (RSS)
for the "הרעיון השבועי" archive site, from site/data.json.

Usage:
    python3 make_seo.py [--base-url https://example.com/path/]

Re-run after data.json changes to refresh everything. Stale issue pages
(whose id is no longer in data.json) are removed.
"""
import argparse
import html
import json
import re
import sys
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"
DATA = SITE / "data.json"
DEFAULT_BASE = "https://brodshlomo1.github.io/haraayon-hashavui/"
SITE_NAME = "הרעיון השבועי — ארכיון העלונים"
SITE_DESC = ("ארכיון עלוני הרעיון השבועי בדרכי החסידות מאת הרב דוד טייכטל: "
             "קריאה, חיפוש והדפסה.")
FEED_ITEMS = 20


def esc(text):
    return html.escape(str(text or ""), quote=True)


def clean(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()


def truncate(text, limit=160):
    text = clean(text)
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:־-")
    return cut + "…"


def parse_date(value):
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def issue_num(item):
    try:
        return int(item.get("issue"))
    except (TypeError, ValueError):
        return 0


def display_title(item):
    """Title + parsha + issue, e.g. for <title> / og:title / RSS."""
    parts = [clean(item.get("title")) or SITE_NAME]
    parsha = clean(item.get("parsha"))
    if parsha and parsha not in parts[0]:
        parts.append(f"פרשת {parsha}")
    if item.get("issue"):
        parts.append(f"גיליון {item['issue']}")
    return " | ".join(parts)


CSS = """
*{box-sizing:border-box}
body{margin:0;font-family:"Segoe UI",Arial,"Noto Sans Hebrew",sans-serif;
 background:#fdf6ec;color:#3a0d16;line-height:1.7}
header{background:linear-gradient(135deg,#5b1220,#7a1a2c);color:#fff;
 padding:1.2rem 1rem;text-align:center;border-bottom:4px solid #e8913a}
header a{color:#ffd98a;text-decoration:none;font-weight:700;font-size:1.35rem}
main{max-width:760px;margin:0 auto;padding:1.5rem 1.1rem 2.5rem}
.meta{color:#7a1a2c;font-weight:600;margin:.2rem 0 1rem}
h1{color:#5b1220;font-size:1.8rem;line-height:1.35;margin:.4rem 0 .2rem}
.summary{background:#fffdf8;border:1px solid #ecdcc8;border-inline-start:5px solid #e8913a;
 border-radius:10px;padding:1rem 1.2rem;font-size:1.08rem}
.tags{margin:1rem 0}
.tag{display:inline-block;background:#f3e2d3;color:#7a1a2c;border-radius:999px;
 padding:.1rem .7rem;margin:.15rem;font-size:.9rem}
.read{display:block;text-align:center;background:#7a1a2c;color:#fff;text-decoration:none;
 font-size:1.2rem;font-weight:700;border-radius:10px;padding:.9rem 1rem;margin:1.6rem 0 .8rem}
.read:hover{background:#5b1220}
.back{display:block;text-align:center;color:#a34a24;font-weight:600}
footer{text-align:center;color:#7a6560;font-size:.9rem;padding:1rem}
""".strip()


def issue_page(item, base):
    iid = item["id"]
    url = f"{base}issue/{iid}.html"
    full_title = display_title(item)
    title = clean(item.get("title")) or full_title
    summary = clean(item.get("summary"))
    desc = truncate(summary) or SITE_DESC
    meta_bits = []
    if clean(item.get("parsha")):
        meta_bits.append(f"פרשת {clean(item['parsha'])}")
    if item.get("issue"):
        meta_bits.append(f"גיליון {item['issue']}")
    date_bits = " ".join(b for b in [clean(item.get("hebrewDate")),
                                     clean(item.get("year"))] if b)
    if date_bits:
        meta_bits.append(date_bits)
    tags = item.get("tags") or []
    tags_html = ""
    if tags:
        chips = "".join(f'<span class="tag">{esc(t)}</span>' for t in tags)
        tags_html = f'<p class="tags">{chips}</p>'
    return f"""<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(full_title)} — הרעיון השבועי</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{esc(url)}">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<meta property="og:type" content="article">
<meta property="og:site_name" content="{esc(SITE_NAME)}">
<meta property="og:locale" content="he_IL">
<meta property="og:title" content="{esc(full_title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{esc(url)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="{esc(full_title)}">
<meta name="twitter:description" content="{esc(desc)}">
<style>{CSS}</style>
<script>(function(){{var sec=new URLSearchParams(location.search).get('sec');location.replace('../#/issue/{esc(iid)}'+((sec==='story'||sec==='pitgam')?'?sec='+sec:''));}})();</script>
</head>
<body>
<header><a href="../">הרעיון השבועי</a></header>
<main>
<h1>{esc(title)}</h1>
<p class="meta">{esc(" · ".join(meta_bits))}</p>
<div class="summary"><p>{esc(summary)}</p></div>
{tags_html}
<a class="read" href="../#/issue/{esc(iid)}">לקריאת העלון באתר</a>
<a class="back" href="../">חזרה לארכיון העלונים</a>
</main>
<footer>{esc(SITE_NAME)}</footer>
</body>
</html>
"""


def build_robots(base):
    return f"User-agent: *\nAllow: /\n\nSitemap: {base}sitemap.xml\n"


def build_sitemap(items, base):
    dates = [parse_date(i.get("sourceDate")) for i in items]
    dates = [d for d in dates if d]
    home_lastmod = max(dates).date().isoformat() if dates else None
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
             "  <url>",
             f"    <loc>{xml_escape(base)}</loc>"]
    if home_lastmod:
        lines.append(f"    <lastmod>{home_lastmod}</lastmod>")
    lines += ["    <changefreq>weekly</changefreq>",
              "    <priority>1.0</priority>",
              "  </url>"]
    for item in items:
        lines.append("  <url>")
        lines.append(f"    <loc>{xml_escape(base)}issue/{xml_escape(item['id'])}.html</loc>")
        dt = parse_date(item.get("sourceDate"))
        if dt:
            lines.append(f"    <lastmod>{dt.date().isoformat()}</lastmod>")
        lines += ["    <changefreq>monthly</changefreq>",
                  "    <priority>0.8</priority>",
                  "  </url>"]
    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def build_feed(items, base):
    latest = sorted(items, key=lambda i: (issue_num(i),
                                           parse_date(i.get("sourceDate"))
                                           or datetime.min.replace(tzinfo=timezone.utc)),
                    reverse=True)[:FEED_ITEMS]
    build_dates = [parse_date(i.get("sourceDate")) for i in latest]
    build_dates = [d for d in build_dates if d]
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
             "  <channel>",
             f"    <title>{xml_escape(SITE_NAME)}</title>",
             f"    <link>{xml_escape(base)}</link>",
             f"    <description>{xml_escape(SITE_DESC)}</description>",
             "    <language>he</language>",
             f'    <atom:link href="{xml_escape(base)}feed.xml" rel="self" type="application/rss+xml"/>']
    if build_dates:
        lines.append(f"    <lastBuildDate>{format_datetime(max(build_dates))}</lastBuildDate>")
    for item in latest:
        url = f"{base}issue/{item['id']}.html"
        lines.append("    <item>")
        lines.append(f"      <title>{xml_escape(display_title(item))}</title>")
        lines.append(f"      <link>{xml_escape(url)}</link>")
        lines.append(f'      <guid isPermaLink="true">{xml_escape(url)}</guid>')
        lines.append(f"      <description>{xml_escape(clean(item.get('summary')))}</description>")
        for tag in item.get("tags") or []:
            lines.append(f"      <category>{xml_escape(str(tag))}</category>")
        dt = parse_date(item.get("sourceDate"))
        if dt:
            lines.append(f"      <pubDate>{format_datetime(dt)}</pubDate>")
        lines.append("    </item>")
    lines += ["  </channel>", "</rss>"]
    return "\n".join(lines) + "\n", len(latest)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base-url", default=DEFAULT_BASE,
                    help=f"public site URL (default: {DEFAULT_BASE})")
    args = ap.parse_args()
    base = args.base_url if args.base_url.endswith("/") else args.base_url + "/"

    items = json.loads(DATA.read_text(encoding="utf-8"))
    if isinstance(items, dict):  # tolerate {"issues": [...]} shape
        items = items.get("issues") or items.get("items") or []
    items = [i for i in items if i.get("id")]
    if not items:
        sys.exit(f"no items with id in {DATA}")

    issue_dir = SITE / "issue"
    issue_dir.mkdir(exist_ok=True)
    wanted = {f"{i['id']}.html" for i in items}
    removed = 0
    for old in issue_dir.glob("*.html"):
        if old.name not in wanted:
            old.unlink()
            removed += 1
    for item in items:
        (issue_dir / f"{item['id']}.html").write_text(
            issue_page(item, base), encoding="utf-8")

    (SITE / "robots.txt").write_text(build_robots(base), encoding="utf-8")
    (SITE / "sitemap.xml").write_text(build_sitemap(items, base), encoding="utf-8")
    feed, feed_count = build_feed(items, base)
    (SITE / "feed.xml").write_text(feed, encoding="utf-8")

    print(f"issue pages: {len(items)} (stale removed: {removed})")
    print(f"sitemap.xml: {len(items) + 1} urls (home + issues)")
    print(f"feed.xml: {feed_count} items")
    print("robots.txt: written")
    print(f"base: {base}")


if __name__ == "__main__":
    main()
