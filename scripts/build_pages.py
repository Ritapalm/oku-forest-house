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
VIEWS = ['stays', 'long-stays', 'retreats', 'she-xcape', 'gift-cards', 'the-house', 'monchique']
SRC = {'en': 'index.html', 'pt': 'pt.html'}
def name(lang, v): return f'{v}.html' if lang == 'en' else f'pt-{v}.html'

def meta_of(src, v):
    m = re.search(r"const meta=\{(.*?)\n\};", src, re.S).group(1)
    t, d = re.search(r"\n '%s':\['(.*?)','(.*?)'\]" % re.escape(v), m).groups()
    return t, d

# Extra SEO for single pages: share image and structured data (schema.org Events)
import json
OG = {'she-xcape': ('img/ret-sunset-friends.jpg', {'en': 'Three women watching the sunset over the Monchique hills at ōku Forest House', 'pt': 'Três mulheres a ver o pôr do sol sobre a serra de Monchique na ōku Forest House'})}
XC = [('Winter', 'Inverno', '2027-01-17', '2027-01-22', '2027-01-03'), ('Spring', 'Primavera', '2027-05-09', '2027-05-14', '2027-04-01'),
      ('Summer', 'Verão', '2027-06-22', '2027-06-27', '2027-04-25'), ('Fall', 'Outono', '2027-10-02', '2027-10-07', '2027-08-01')]
XDESC = {'en': 'A 5-night women-only wellness getaway at ōku Forest House in the Monchique mountains, Algarve: yoga, a mountain hike, an ocean day, a spa afternoon, a cooking workshop, meals and selected drinks.',
         'pt': 'Escapadinha de bem-estar de 5 noites só para mulheres na ōku Forest House, na serra de Monchique, Algarve: yoga, caminhada, um dia no mar, spa, workshop de cozinha, refeições e bebidas selecionadas.'}
def ld(lang, v, own):
    if v != 'she-xcape':
        return ''
    place = {'@type': 'Place', 'name': 'ōku Forest House', 'address': {'@type': 'PostalAddress', 'streetAddress': 'Rincovo 233', 'postalCode': '8550-368', 'addressLocality': 'Monchique', 'addressRegion': 'Faro', 'addressCountry': 'PT'}}
    org = {'@type': 'Organization', 'name': 'ōku Forest House', 'url': 'https://okuforesthouse.com/'}
    ev = []
    for en, pt, a, b, eb in XC:
        ev.append({'@type': 'Event', 'name': 'SHE Xcape · ' + (en if lang == 'en' else pt) + ' 2027', 'description': XDESC[lang],
                   'startDate': a, 'endDate': b, 'eventStatus': 'https://schema.org/EventScheduled',
                   'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode', 'location': place,
                   'image': [BASE + 'img/ret-sunset-friends.jpg', BASE + 'img/ret-stretch.jpg', BASE + 'img/hike-ridge.jpg'],
                   'organizer': org, 'performer': {'@type': 'Person', 'name': 'Rita'}, 'inLanguage': 'en' if lang == 'en' else 'pt-PT',
                   'offers': {'@type': 'AggregateOffer', 'url': own, 'priceCurrency': 'EUR', 'lowPrice': 489, 'highPrice': 1025, 'offerCount': 5,
                              'availability': 'https://schema.org/InStock', 'validFrom': '2026-12-20'}})
    return '<script type="application/ld+json">' + json.dumps({'@context': 'https://schema.org', '@graph': ev}, ensure_ascii=False) + '</script>'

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
        if v in OG:
            img, alt = OG[v]
            s = re.sub(r'<meta property="og:image" content="[^"]*">', lambda _: f'<meta property="og:image" content="{BASE}{img}">', s, count=1)
            s = re.sub(r'<meta property="og:image:alt" content="[^"]*">', lambda _: f'<meta property="og:image:alt" content="{esc(alt[lang])}">', s, count=1)
        s = s.replace('</head>', ld(lang, v, own) + '</head>', 1)
        other = name('pt' if lang == 'en' else 'en', v)
        s = re.sub(r'(<a class="lang" href=")[^"]*(")', lambda m: m.group(1) + other + m.group(2), s, count=1)
        (ROOT / name(lang, v)).write_text(s, encoding='utf-8')
        print('built', name(lang, v))

# sitemap with hreflang pairs
urls = [('', 'pt.html')] + [(name('en', v), name('pt', v)) for v in VIEWS]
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
