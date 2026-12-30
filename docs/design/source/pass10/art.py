"""Flat illustrated figures for pass 3. Not real people."""

def figure(bg, skin, hair, cloth, accent, pose=0, halo=True):
    heads = [
        '<ellipse cx="100" cy="90" rx="32" ry="38" fill="{skin}"/>',
        '<path d="M70 90c0-24 13-40 30-40s30 16 30 38c0 20-10 38-28 40-18-2-32-18-32-38z" fill="{skin}"/>',
        '<path d="M72 62c12-12 38-12 48 4 6 8 4 18 7 24l5 7-7 4c0 14-8 28-23 30-18 0-32-16-32-36 0-12 0-24 2-33z" fill="{skin}"/>',
    ]
    hairs = [
        '<path d="M64 94c-2-42 18-60 38-60s40 18 36 60c-4-18-10-28-20-32-14 10-32 12-46 6-4 8-6 16-8 26z" fill="{hair}"/>',
        '<path d="M66 98c-4-38 14-64 36-64 24 0 38 22 36 58-2 28 4 56-2 78h-14c6-28 2-56-6-74-14 8-32 6-42-4-4 12-6 38-2 78H58c-4-24 4-48 8-72z" fill="{hair}"/>',
        '<path d="M68 90c0-38 16-56 34-56 22 0 34 18 32 42-10-12-22-16-38-12-12 4-20 12-28 26z" fill="{hair}"/>',
    ]
    p = pose % 3
    body = '<path d="M34 250c6-52 28-80 66-80s60 28 66 80z" fill="{cloth}"/>'
    neck = '<rect x="90" y="118" width="20" height="28" rx="6" fill="{skin}"/>'
    s = '<svg viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">'
    s += '<rect width="200" height="250" fill="{bg}"/>'
    if halo:
        s += '<circle cx="100" cy="108" r="68" fill="{accent}" opacity=".45"/>'
    s += neck + body + heads[p] + hairs[p]
    s += '</svg>'
    return s.format(bg=bg, skin=skin, hair=hair, cloth=cloth, accent=accent)

STYLES = {
  'kpop':  dict(bg='#ffd0e4', skin='#f0c2a4', hair='#2a1c38', cloth='#fff8fc', accent='#ff8fbe', name='K-Pop Star for a Day', ink='#3a1830', mast='#ffffff'),
  'hk':    dict(bg='#1c4c48', skin='#e6b48e', hair='#161616', cloth='#c23a32', accent='#e2a63c', name='90s Hong Kong Cinema', ink='#fff6e8', mast='#ffe7b0'),
  'paris': dict(bg='#d5def0', skin='#e8c0a4', hair='#3a2a22', cloth='#1c1e2c', accent='#f8f6ff', name='Paris Fashion Week', ink='#1c2433', mast='#1c2433'),
}

SELFIE = [
  figure('#d9e6f4', '#e6b89a', '#2a211c', '#5c6d8c', '#f7fbff', 0),
  figure('#f3d7e6', '#e6b89a', '#2a211c', '#8a5b72', '#fff4f8', 1),
  figure('#e2dcf4', '#e6b89a', '#2a211c', '#4c476a', '#f7f5ff', 2),
]

def _inner(svg):
    return svg.split('>', 1)[1].rsplit('</svg>', 1)[0]

TWO = (
  '<svg viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">'
  '<rect width="200" height="250" fill="#e7eef6"/>'
  '<g transform="translate(-36 28) scale(.76)">' + _inner(figure('#e7eef6', '#e6b89a', '#2a211c', '#6d5a4e', '#f4f8fc', 1)).replace('<rect width="200" height="250" fill="#e7eef6"/>', '') + '</g>'
  '<g transform="translate(64 34) scale(.72)">' + _inner(figure('#e7eef6', '#dfae8c', '#1c1c1c', '#3e4a5c', '#f4f8fc', 0)).replace('<rect width="200" height="250" fill="#e7eef6"/>', '') + '</g></svg>'
)
