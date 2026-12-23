#!/usr/bin/env python3
"""Build the blog, "Diary of a Guest House", into blog/.

Each article is a pair of files in scripts/blog/: <name>.en.html and <name>.pt.html
(a few "key: value" lines, then ---, then the text as HTML). To add one, write both
files, put a photo at least 1600 px wide in img/ for "image" (cropped to 16:9),
optionally set "label" (a small caption on the photo), "author" and "order" (higher comes first on the same day), then run:
  python3 scripts/build_pages.py     (also runs this script and rebuilds the sitemap)
Header, footer and cookie banner are copied from index.html / pt.html.
"""
import datetime, html, json, pathlib, re
from PIL import Image, ImageOps
ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = 'https://okuforesthouse.com/'
POSTS = ROOT / 'scripts' / 'blog'
OUT = ROOT / 'blog'
T = {
 'en': dict(src='index.html', home='', host='the-house.html', by=' · by {}, your host at ōku', more='More from the diary', front='', html='en', locale='en_GB', name='Diary of a Guest House',
   seo='Diary of a Guest House | ōku, Monchique, Algarve',
   desc='Stories and local tips from ōku Forest House, a guest house in the Monchique hills: walks, seasons, food and life in the quiet side of the Algarve.',
   intro='Stories and local tips from ōku, our guest house in the Monchique hills: the seasons, the walks, the food, and what happens when you open your home to guests.',
   read='Read the story', cta='Stay with us in the hills',
   ctap='ōku Forest House is a small boutique guest house with a fireplace, sea views, and trails from the door.',
   book='Check dates', stays='stays.html#availability', other='See SHE Xcape, our women-only getaway', otherl='she-xcape/', homel='Home'),
 'pt': dict(src='pt.html', home='pt.html', host='pt-the-house.html', by=' · por {}, anfitriã da ōku', more='Mais páginas do diário', front='pt.html', html='pt-PT', locale='pt_PT', name='Diário de uma Casa de Hóspedes',
   seo='Diário de uma Casa de Hóspedes | ōku, Monchique',
   desc='Histórias e dicas locais da ōku Forest House, uma casa de hóspedes na serra de Monchique: caminhadas, estações, comida e o lado calmo do Algarve.',
   intro='Histórias e dicas locais da ōku, a nossa casa de hóspedes na serra de Monchique: as estações, as caminhadas, a comida e o que acontece quando se abre a casa a quem chega.',
   read='Ler a história', cta='Fique connosco na serra',
   ctap='A ōku Forest House é uma pequena casa de hóspedes boutique com lareira, vista para o mar e trilhos à porta.',
   book='Ver datas', stays='pt-stays.html#availability', other='Conheça a SHE Xcape, a escapadinha só para mulheres', otherl='she-xcape/pt.html', homel='Início'),
}
MONTHS = 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split()
esc = lambda s: html.escape(s, quote=True)

def nice(d, lang):
    d = datetime.date.fromisoformat(d)
    return f'{d.day} {d:%B %Y}' if lang == 'en' else f'{d.day} de {MONTHS[d.month-1]} de {d.year}'

def load():
    posts = []
    for f in POSTS.glob('*.en.html'):
        pair = {}
        for lang in T:
            head, body = f.with_name(f.name.replace('.en.', f'.{lang}.')).read_text(encoding='utf-8').split('\n---\n', 1)
            pair[lang] = dict(l.split(': ', 1) for l in head.strip().split('\n')) | {'body': body.strip()}
        posts.append(pair)
    return sorted(posts, key=lambda p: (p['en']['date'], int(p['en'].get('order', 0))), reverse=True)

def urls():
    """(en, pt) address pairs for the sitemap."""
    return [('blog/', 'blog/pt.html')] + [('blog/' + p['en']['file'], 'blog/' + p['pt']['file']) for p in load()]

def shared(lang, other):
    """Header, footer, cookie banner and menu script from the main page, with paths made relative to blog/."""
    s = (ROOT / T[lang]['src']).read_text(encoding='utf-8')
    head = re.search(r'<header class="nav">.*?</header>', s, re.S).group(0)
    foot = re.search(r'<footer>.*?</footer>', s, re.S).group(0)
    ck = re.search(r'<div id="ckb".*?</script>', s, re.S).group(0).replace("||'home'", "||'blog'")
    def rel(x):
        x = re.sub(r'(href|src)="(?!https?:|#|\.\./)([^"]*)"', r'\1="../\2"', x)
        return re.sub(r'href="#([^"]*)"', lambda m: f'href="../{T[lang]["home"]}' + (f'#{m[1]}"' if m[1] else '"'), x)
    head = rel(head)
    head = re.sub(r'(<a class="lang" href=")[^"]*', lambda m: m[1] + other, head)
    head = re.sub(r'class="ddb"((?:(?!</div>).)*<a href="\.\./blog/[^"]*")', r'class="ddb cur"\1 aria-current="page"', head, flags=re.S)
    return head, rel(foot) + '\n' + ck + '''
<script>(()=>{const n=document.querySelector('.nav'),b=n.querySelector('.oku-burger'),D=[...n.querySelectorAll('.dd')];
b.onclick=()=>{const o=n.classList.toggle('oku-open');b.setAttribute('aria-expanded',o);b.textContent=o?'×':'☰'};
const open=(d,o)=>{d.classList.toggle('open',o);d.firstElementChild.setAttribute('aria-expanded',o)};
D.forEach(d=>d.firstElementChild.onclick=()=>open(d,!d.classList.contains('open')));
document.addEventListener('click',e=>D.forEach(d=>d.contains(e.target)||open(d,false)));
document.addEventListener('keydown',e=>{if(e.key==='Escape')D.forEach(d=>open(d,false))})})()</script>'''

def page(lang, title, desc, en, pt, image, alt, kind, ld, main):
    t = T[lang]; own = en if lang == 'en' else pt
    head, foot = shared(lang, (pt if lang == 'en' else en) or './')
    u = BASE + 'blog/'
    (OUT / (own or 'index.html')).write_text(f'''<!DOCTYPE html>
<html lang="{t['html']}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{u}{own}">
<link rel="alternate" hreflang="en" href="{u}{en}">
<link rel="alternate" hreflang="pt-PT" href="{u}{pt}">
<link rel="alternate" hreflang="x-default" href="{u}{en}">
<meta property="og:type" content="{kind}">
<meta property="og:site_name" content="ōku Forest House">
<meta property="og:locale" content="{t['locale']}">
<meta property="og:url" content="{u}{own}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:image" content="{u}img/{image}-share.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../favicon-v3.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="../img/favicon-32-v3.png">
<link rel="apple-touch-icon" href="../img/apple-touch-icon-v3.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Karla:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="blog.css">
<script type="application/ld+json">{json.dumps({'@context': 'https://schema.org', '@graph': ld}, ensure_ascii=False)}</script>
</head>
<body>
{head}
<main>
{main}
</main>
{foot}
</body>
</html>
''', encoding='utf-8')
    print('built blog/' + (own or 'index.html'))

def crumbs(items):
    return {'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': l} for i, (n, l) in enumerate(items)]}

def picture(name, alt, extra, label=''):
    img = (f'<img src="img/{name}.webp" srcset="img/{name}-800.webp 800w, img/{name}.webp 1600w" '
            f'width="1600" height="900" alt="{esc(alt)}" {extra}>')
    return f'<span class="pic">{img}<small>{label}</small></span>' if label else img

def images(posts):
    """Web-sized cover photos and 1200x630 share pictures, made once per photo."""
    (OUT / 'img').mkdir(parents=True, exist_ok=True)
    for name in {p[l]['image'] for p in posts for l in T}:
        if (OUT / 'img' / f'{name}-share.jpg').exists(): continue
        im = Image.open(ROOT / 'img' / f'{name}.jpg').convert('RGB')
        im = ImageOps.fit(im, (1600, 900), Image.LANCZOS)
        im.save(OUT / 'img' / f'{name}.webp', quality=80)
        im.resize((800, 450), Image.LANCZOS).save(OUT / 'img' / f'{name}-800.webp', quality=78)
        im.resize((1200, 675), Image.LANCZOS).crop((0, 22, 1200, 652)).save(OUT / 'img' / f'{name}-share.jpg', quality=84)

def build():
    posts = load(); images(posts)
    for lang, t in T.items():
        org = {'@type': 'Organization', 'name': 'ōku Forest House', 'url': BASE, 'logo': BASE + 'img/logo-olive.png'}
        front = BASE + 'blog/' + t['front']
        cards = ''.join(f'''<a class="post" href="{p[lang]['file']}">{picture(p[lang]['image'], p[lang]['alt'], 'fetchpriority="high" sizes="(max-width:760px) 92vw, 640px"' if i == 0 else 'loading="lazy" sizes="(max-width:760px) 92vw, 640px"', p[lang].get('label', ''))}
<div><time class="date" datetime="{p[lang]['date']}">{nice(p[lang]['date'], lang)}</time><h2>{p[lang]['title']}</h2><p>{p[lang]['teaser']}</p><b>{t['read']}</b></div></a>
''' for i, p in enumerate(posts))
        first = posts[0][lang]
        page(lang, t['seo'], t['desc'], '', 'pt.html', first['image'], first['alt'], 'website',
             [{'@type': 'Blog', 'name': t['name'], 'description': t['desc'], 'url': front, 'inLanguage': t['html'], 'publisher': org},
              crumbs([(t['homel'], BASE + t['home']), (t['name'], front)])],
             f'<div class="top"><h1>{t["name"]}</h1><p>{t["intro"]}</p></div>\n<div class="posts">\n{cards}</div>')
        for p in posts:
            rest = [q[lang] for q in posts if q is not p][:3]
            more = f'<nav class="more" aria-label="{t["more"]}"><h2>{t["more"]}</h2>' + ''.join(
                f'<a href="{q["file"]}"><img src="img/{q["image"]}-800.webp" width="800" height="450" loading="lazy" alt=""><span>{q["title"]}</span></a>' for q in rest) + '</nav>\n' if rest else ''
            a = p[lang]; own = BASE + 'blog/' + a['file']
            page(lang, a['seo'], a['desc'], p['en']['file'], p['pt']['file'], a['image'], a['alt'], 'article',
                 [{'@type': 'BlogPosting', 'headline': a['title'], 'description': a['desc'], 'url': own, 'mainEntityOfPage': own,
                   'image': f"{BASE}blog/img/{a['image']}-share.jpg", 'datePublished': a['date'], 'dateModified': a.get('updated', a['date']),
                   'inLanguage': t['html'], 'author': {'@type': 'Person', 'name': a['author'], 'url': BASE + t['host'], 'worksFor': org} if 'author' in a else org, 'publisher': org},
                  crumbs([(t['homel'], BASE + t['home']), (t['name'], front), (a['title'], own)])],
                 f'''<p class="crumb"><a href="{t['front'] or './'}">{t['name']}</a></p>
<article>
<h1>{a['title']}</h1>
<p class="date"><time datetime="{a['date']}">{nice(a['date'], lang)}</time>{t['by'].format(a['author']) if 'author' in a else ''}</p>
{picture(a['image'], a['alt'], 'class="cover" fetchpriority="high" sizes="(max-width:760px) 92vw, 728px"', a.get('label', ''))}
{a['body']}
<aside class="stay"><h2>{t['cta']}</h2><p>{t['ctap']}</p><p class="row"><a class="btn" href="../{t['stays']}">{t['book']}</a><a class="btn ghost" href="../{t['otherl']}">{t['other']}</a></p></aside>
{more}</article>''')

if __name__ == '__main__':
    build()
