#!/usr/bin/env python3
"""Build the per-section SEO pages from index.html (EN) and pt.html (PT).

Each section of the one-page site gets a real URL with its own title,
description, canonical and en/pt hreflang pair:
  EN: <view>.html      PT: pt-<view>.html
Edit index.html / pt.html, then run: python3 scripts/build_pages.py
"""
import re, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = 'https://okuforesthouse.com/'
VIEWS = ['stays', 'long-stays', 'retreats', 'gift-cards', 'the-house', 'monchique']
SRC = {'en': 'index.html', 'pt': 'pt.html'}
def name(lang, v): return f'{v}.html' if lang == 'en' else f'pt-{v}.html'

def meta_of(src, v):
    m = re.search(r"const meta=\{(.*?)\n\};", src, re.S).group(1)
    t, d = re.search(r"\n '%s':\['(.*?)','(.*?)'\]" % re.escape(v), m).groups()
    return t, d

def esc(s): return s.replace('&', '&amp;').replace('"', '&quot;')

for lang, sf in SRC.items():
    src = (ROOT / sf).read_text(encoding='utf-8')
    for v in VIEWS:
        title, desc = meta_of(src, v)
        en, pt = BASE + name('en', v), BASE + name('pt', v)
        own = en if lang == 'en' else pt
        s = src.replace('<meta charset="utf-8">', '<meta charset="utf-8"><script>if(!location.hash)history.replaceState(null,"","#%s")</script>' % v, 1)
        s = re.sub(r'<meta name="description" content="[^"]*">', lambda _: f'<meta name="description" content="{esc(desc)}">', s, count=1)
        s = re.sub(r'<meta property="og:url" content="[^"]*">', lambda _: f'<meta property="og:url" content="{own}">', s, count=1)
        s = re.sub(r'<meta property="og:title" content="[^"]*">', lambda _: f'<meta property="og:title" content="{esc(title)}">', s, count=1)
        s = re.sub(r'<meta property="og:description" content="[^"]*"', lambda _: f'<meta property="og:description" content="{esc(desc)}"', s, count=1)
        s = re.sub(r'<link rel="canonical" href="[^"]*">', lambda _: f'<link rel="canonical" href="{own}">', s, count=1)
        s = re.sub(r'<link rel="alternate" hreflang="en" href="[^"]*">', lambda _: f'<link rel="alternate" hreflang="en" href="{en}">', s, count=1)
        s = re.sub(r'<link rel="alternate" hreflang="pt-PT" href="[^"]*">', lambda _: f'<link rel="alternate" hreflang="pt-PT" href="{pt}">', s, count=1)
        s = re.sub(r'<link rel="alternate" hreflang="x-default" href="[^"]*">', lambda _: f'<link rel="alternate" hreflang="x-default" href="{en}">', s, count=1)
        s = re.sub(r'<title>[^<]*</title>', lambda _: f'<title>{title}</title>', s, count=1)
        other = name('pt' if lang == 'en' else 'en', v)
        s = re.sub(r'(<a class="lang" href=")[^"]*(")', lambda m: m.group(1) + other + m.group(2), s, count=1)
        (ROOT / name(lang, v)).write_text(s, encoding='utf-8')
        print('built', name(lang, v))

# sitemap with hreflang pairs
urls = [('', 'pt.html')] + [(name('en', v), name('pt', v)) for v in VIEWS]
# stand-alone pages (own design, own folder)
urls += [('she-xcape/', 'she-xcape/pt.html'), ('she-xcape/booking.html', 'she-xcape/pt-booking.html')]
# blog, Diaries of a Guest House
import build_blog
build_blog.build()
urls += build_blog.urls()
import datetime
today = datetime.date.today().isoformat()
out = ['<?xml version="1.0" encoding="UTF-8"?>',
       '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
for e, p in urls:
    for loc in (e, p):
        out.append(f'  <url><loc>{BASE}{loc}</loc><lastmod>{today}</lastmod>'
                   f'<xhtml:link rel="alternate" hreflang="en" href="{BASE}{e}"/>'
                   f'<xhtml:link rel="alternate" hreflang="pt-PT" href="{BASE}{p}"/>'
                   f'<xhtml:link rel="alternate" hreflang="x-default" href="{BASE}{e}"/></url>')
out.append('</urlset>')
(ROOT / 'sitemap.xml').write_text('\n'.join(out) + '\n', encoding='utf-8')
print('sitemap', len(urls) * 2, 'urls')
