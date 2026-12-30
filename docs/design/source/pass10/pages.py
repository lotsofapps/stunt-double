import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from art import *

def css():
    return open(os.path.join(HERE, 'app.css')).read()

def doc(title, body, desk=False, backdrop=True):
    cls = 'desk' if desk else 'phone'
    bg = ''
    return f'''<!doctype html><html><head><meta charset="utf-8"><title>{title}</title>
<style>{css()}</style></head><body><div class="{cls}">{bg}{body}<div class="endmark" id="endmark"></div></div></body></html>'''

def top(now=''):
    right = f'<div class="now">{now}</div>' if now else ''
    return f'<div class="top"><div class="brand">Stunt <span>Double</span></div>{right}</div>'

def styled_figure(style, pose=0):
    c = STYLES[style]
    return figure(c['bg'], c['skin'], c['hair'], c['cloth'], c['accent'], pose)

def cover(style='kpop', layout='gloss', name='', photo=None, empty=False, replace=False):
    """One cover design. Upload, generating, and ready all call this."""
    c = STYLES[style]
    ink = c['ink']
    mast_color = c['mast']
    # K-Pop gloss masthead was white on pale pink (~1.4:1). Use the cover ink.
    if style == 'kpop' and layout != 'zine':
        mast_color = ink
    star = 'Starring ' + name if name else 'Starring you'
    if empty or photo is None:
        well = '<div class="arch empty"><div class="plus">+</div><b>Add your photo</b><span>Your selfie goes here</span></div>'
    else:
        well = '<div class="arch">' + photo + '</div>'
    html = (f'<div class="cover gloss" style="background:{c["bg"]};color:{ink}">'
            f'<div class="mast" style="color:{mast_color}">Stunt <i>Double</i></div>'
            f'{well}'
            f'<div class="starline" style="color:{ink}">{star}</div></div>')
    if layout == 'zine':
        html = (f'<div class="cover zine" style="background:{c["bg"]};color:{ink}">'
                f'<div class="mast" style="color:{ink}">Stunt Double</div>'
                f'{well}<div class="ztitle">star<br>for a day</div>'
                f'<div class="starline">{star}</div>'
                f'<div class="zcap">She steps into the light.</div></div>')
    if replace:
        html = '<div class="coverwrap">' + html + '<span class="replacepill pill">Replace cover photo</span></div>'
    return html

def mini_cover(style, layout, pose=0, selected=False):
    html = cover(style, layout, name='', photo=styled_figure(style, pose), empty=False)
    # samples must not claim to be her issue
    check = '<span class="check" aria-hidden="true">✓</span>' if selected else ''
    return '<div class="mini">' + html + check + '</div>'

def tuck(label, svg=None, add=False, bad=False):
    cls = 'tuck' + (' bad' if bad else '')
    if add:
        pic = '<div class="pic add">+</div>'
    else:
        pic = '<div class="pic">' + svg + '</div>'
    acts = ''
    if bad:
        acts = '<div class="slotacts"><span class="pill">Replace</span><span class="pill">Remove</span></div>'
    return f'<div class="{cls}">{pic}<small>{label}</small>{acts}</div>'

def looks(selected='kpop'):
    items = []
    for key in ('kpop', 'hk', 'paris'):
        sel = ' sel' if key == selected else ''
        items.append(f'<div class="look{sel}">{mini_cover(key, "gloss", selected=(key == selected))}<b>{STYLES[key]["name"]}</b></div>')
    return ('<div class="block"><h2>Pick a look</h2>'
            '<p class="sub">The big cover is your preview.</p>'
            '<div class="looks">' + ''.join(items) + '</div></div>')

def layouts(selected='gloss', style='kpop'):
    gloss = mini_cover(style, 'gloss', 0, selected=(selected == 'gloss'))
    zine = mini_cover(style, 'zine', 1, selected=(selected == 'zine'))
    gsel = ' sel' if selected == 'gloss' else ''
    zsel = ' sel' if selected == 'zine' else ''
    return ('<div class="block"><h2>Pick a layout</h2>'
            '<p class="sub">Your cover shows the one you picked.</p>'
            '<div class="layouts">'
            f'<div class="layout{gsel}">{gloss}<b>High-Fashion Gloss</b><span>Full-bleed cover</span></div>'
            f'<div class="layout{zsel}">{zine}<b>Indie Film Zine</b><span>Wide stills and captions</span></div>'
            '</div></div>')

def story(filled=False):
    if filled:
        name = '<div class="box">Mia</div>'
        nc = '3 of 40'
        storyv = '<div class="box area">My first night performing in the city, neon lights and a sold-out crowd.</div>'
        sc = '72 of 300'
    else:
        name = '<div class="box ph">Add a name</div>'
        nc = '0 of 40'
        storyv = '<div class="box area ph">An occasion or a short story, if you like</div>'
        sc = '0 of 300'
    return (f'<div class="storybox sheet"><div class="storyhead"><h2>Your story</h2><span class="opt">Optional</span></div>'
            f'<p class="storylede">A name or a line of your own, if you want one. Leave both blank and the issue still works.</p>'
            f'<div class="field"><label>Name on the cover <span>{nc}</span></label>{name}</div>'
            f'<div class="field"><label>Storyline or occasion <span>{sc}</span></label>{storyv}</div></div>')

def photo_caption(filled, rejected=False):
    if rejected:
        return '<p class="photocap">Photo 1 · on the cover<span>This photo is fine. Photo 2 needs replacing.</span></p>'
    if filled:
        return '<p class="photocap">Photo 1 · on the cover<span>This is the selfie in your cover.</span></p>'
    return '<p class="photocap">Photo 1 · goes on the cover<span>Tap the cover to add your first selfie.</span></p>'

def extras(filled=False, rejected=False):
    if rejected:
        slots = tuck('Photo 2', TWO, bad=True) + tuck('Photo 3', SELFIE[2])
    elif filled:
        slots = tuck('Photo 2', SELFIE[1]) + tuck('Add photo 3', add=True)
    else:
        slots = tuck('Add photo 2', add=True) + tuck('Add photo 3', add=True)
    return ('<div class="extras dock"><h2>Extra photos <span>· optional</span></h2>'
            f'<div class="tucks">{slots}</div></div>')

BANNER_FACE = ("Photo 2 shows more than one face.",
               "Each photo needs exactly one face: yours. Replace photo 2, or remove it. Your use wasn't spent. Your other photos and choices are still here.")
BANNER_NO_PHOTO = ("Add your cover photo first.",
                   "Photo 1 goes on the cover. Tap the cover to add a selfie, then tap Make my issue.")

def banner_html(title, body):
    return f'<div class="banner"><div class="t">{title}</div><div class="b">{body}</div></div>'

def upload(filled=False, rejected=False, desk=False, style='kpop', layout='gloss', banner=None):
    btn = 'Make my issue'
    if rejected:
        banner = BANNER_FACE
        hero = cover(style, layout, name='Mia', photo=SELFIE[0], replace=True)
        btn = 'Check again'
        filled = True
    elif filled:
        hero = cover(style, layout, name='Mia', photo=SELFIE[0], replace=True)
    else:
        hero = cover(style, layout, name='', photo=None, empty=True)
    notice = banner_html(*banner) if banner else ''
    hint = '<p class="hint">One face per photo, just you. JPEG, PNG or WebP, up to 10 MB each.</p>'
    choices = looks(style) + layouts(layout, style) + story(filled)
    action = f'<a class="go">{btn}</a><p class="fine">We check your photos first. Your use is only held once they pass.</p>'
    head = top('Your cover')
    intro = '<h1>Put yourself <em>on the cover.</em></h1><p class="lede">Add 1–3 selfies. The look and layout you pick show up on this cover.</p>'
    stage = (f'<div class="stage">{hero}</div>' + photo_caption(filled, rejected) + extras(filled, rejected) + hint)
    if desk:
        body = (head + '<div class="split"><div>' + intro + notice + stage + '</div><div class="side">'
                + choices + action + '</div></div>')
    else:
        body = head + intro + notice + stage + choices + action
    return doc('Upload', body, desk)

def steps(active, checking=False):
    labels = [
        ('Photos checked', ''),
        ('In line', ''),
        ('Making your issue', ''),
        ('Ready', ''),
    ]
    if checking:
        labels[0] = ('Checking your photos', '')
    out = ['<ol class="steps">']
    for i, (title, sub) in enumerate(labels, 1):
        if i < active:
            cls, mark = 'done', '✓'
        elif i == active:
            cls, mark = 'now', str(i)
        else:
            cls, mark = '', str(i)
        extra = '<small>Now</small>' if i == active else ''
        out.append(f'<li class="{cls}"><span class="n">{mark}</span><div class="stxt">{title}{extra}</div></li>')
    out.append('</ol>')
    return ''.join(out)

def progress(kind='generating', desk=False):
    hero = cover('kpop', 'gloss', name='Mia', photo=SELFIE[0])
    if kind == 'queued':
        now, head, lede, active = 'In line', 'Your issue is <em>in line.</em>', 'Your photos passed and your use is held. We’ll start making it in a moment.', 2
        note = ''
    elif kind == 'repeat':
        now, head, lede, active = 'Making it', 'We’re making <em>your</em> issue.', 'Your photos, story and pages are coming together. This page updates by itself.', 3
        note = '<div class="note"><b>This is the issue you already started.</b> Opening your link again, refreshing, or sending twice doesn’t start a second issue or use anything extra.</div>'
    else:
        now, head, lede, active = 'Making it', 'We’re making <em>your</em> issue.', 'Your photos, story and pages are coming together. This page updates by itself.', 3
        note = ''
    core = (f'<h1>{head}</h1><p class="lede">{lede}</p>{note}{steps(active)}'
            '<p class="fine">You can close this page. Come back with the same link, or refresh. You’ll see this same issue, not a new one.</p>')
    stage = f'<div class="stage">{hero}</div><p class="photocap">The cover you put together</p>'
    if desk:
        body = top(now) + '<div class="split"><div>' + stage + '</div><div class="side">' + core + '</div></div>'
    else:
        body = top(now) + stage + core
    return doc('Progress', body, desk)

def her(i=0):
    """Her own selfie figures, warmed to the cover's pink palette."""
    svg = SELFIE[i % 3]
    for cool, warm in (('#d9e6f4', '#ffd9ea'), ('#f3d7e6', '#ffd0e4'), ('#e2dcf4', '#ffdcea'),
                       ('#f7fbff', '#fff4f8'), ('#f7f5ff', '#fff2f8')):
        svg = svg.replace(cool, warm)
    return svg

def page_thumb(kind, style='kpop'):
    """Inner pages of her issue: same pink gloss palette, same selfie, Fraunces headlines."""
    ink = '#3a1830'
    if kind == 'contents':
        rows = ''.join(f'<div style="display:flex;justify-content:space-between;border-bottom:1px solid rgba(196,18,90,.16);padding:2px 0"><span>{t}</span><span style="color:#c4125a">{n}</span></div>'
                       for n, t in ((2, 'The night'), (3, 'The feature'), (4, 'Q &amp; A'), (5, 'Stills'), (6, 'A day'), (7, 'Closing')))
        return ('<div class="pageart inner" style="background:#ffd9ea;padding:16px 12px;font-family:Fraunces,serif;color:' + ink + '">'
                '<div style="font-size:22px;font-style:italic">Contents</div>'
                '<div style="margin-top:6px;font-family:Outfit,sans-serif;font-size:12px;line-height:1.35">' + rows + '</div></div>')
    if kind == 'quote':
        return (f'<div class="pageart inner" style="background:#ffd0e4">'
                f'<div style="position:absolute;left:18%;right:18%;top:24%;bottom:0;overflow:hidden">{her(1)}</div>'
                '<div class="ph" style="font-size:15px;left:10px;right:auto;top:10px;bottom:auto;color:#3a1830;line-height:1.0;font-style:italic">One night,<br>all eyes.</div></div>')
    if kind == 'feature':
        return (f'<div class="pageart inner" style="background:#ffd0e4"><div style="height:62%;overflow:hidden">{her(0)}</div>'
                f'<div style="padding:8px 10px 0;font-family:Fraunces,serif;font-size:20px;font-style:italic;color:{ink}">The feature</div>'
                f'<div style="padding:2px 10px;font-size:10px;letter-spacing:.08em;color:#c4125a;font-weight:650">STARRING MIA</div></div>')
    if kind == 'qa':
        lines = ''.join(f'<div style="margin-top:9px"><div style="font-family:Fraunces,serif;font-style:italic;font-size:13px;color:#c4125a">Q{i}</div>'
                        f'<div style="margin-top:3px;height:5px;width:{w}%;background:rgba(196,18,90,.22);border-radius:4px"></div></div>'
                        for i, w in ((1, 88), (2, 74), (3, 82)))
        return ('<div class="pageart inner" style="background:#ffe0ee;padding:14px;color:' + ink + '">'
                '<div style="font-family:Fraunces,serif;font-size:26px">Q <i>&amp;</i> A</div>' + lines + '</div>')
    if kind == 'grid':
        cells = ''.join(f'<div style="overflow:hidden;border-radius:10px">{her(i)}</div>' for i in (0, 1, 2, 1))
        return f'<div class="pageart inner" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:8px;background:#ffd0e4">{cells}</div>'
    if kind == 'day':
        return (f'<div class="pageart inner" style="background:#ffd9ea;color:{ink}"><div style="position:absolute;left:16%;right:16%;top:6%;height:66%;overflow:hidden">{her(2)}</div>'
                '<div style="position:absolute;left:10px;bottom:8px;font-family:Fraunces,serif;font-style:italic;font-size:20px">A day</div></div>')
    return (f'<div class="pageart inner" style="background:#ffd0e4;display:flex;flex-direction:column;align-items:center;justify-content:center;color:{ink}">'
            '<div style="font-family:Fraunces,serif;font-size:28px;color:#fff">Stunt <i>Double</i></div>'
            '<div style="font-family:Fraunces,serif;font-style:italic;margin-top:8px">Starring Mia</div></div>')

def ready(desk=False, timer_text='52 min more', busy=False):
    hero = cover('kpop', 'gloss', name='Mia', photo=SELFIE[0])
    kinds = [('cover','Cover'),('contents','Page 2'),('quote','Page 3'),('feature','Page 4'),('qa','Page 5'),('grid','Page 6'),('day','Page 7'),('end','Page 8')]
    items = []
    for k, label in kinds:
        if k == 'cover':
            art = cover('kpop', 'gloss', name='Mia', photo=SELFIE[0])
        else:
            art = page_thumb(k)
        items.append(f'<div class="saveitem"><div class="pic">{art}</div><div class="cap"><span>{label}</span><a class="pill save">Save</a></div></div>')
    timer = (f'<div class="timer"><div><span style="color:#4c4f5c;font-size:13px">Available for</span><b>{timer_text}</b></div>'
             '<span>Deleted 1 hour after your issue is ready, even if you never download it.</span></div>')
    # Pass 9: saving the 8 phone images leads; the PDF is the secondary keepsake download.
    primary = ('<a class="go" aria-busy="true">Saving 8 images…</a>' if busy
               else '<a class="go">Save all 8 pages</a>')
    pdf = ('<div class="readyacts">' + primary +
           '<a class="go quiet">Download the PDF</a></div>'
           '<p class="fine"><span>All 8 phone images, ready to post.</span> <span>The PDF is the whole issue in one file.</span></p>')
    saves_title = '<div class="block"><h2>Phone images</h2><p class="sub">Each of the 8 images has its own Save.</p>'
    foot = '<p class="fine">Saving doesn’t delete anything. You can come back and download again within the hour.</p>'
    head = '<h1>Your issue <em>is ready.</em></h1>'
    if desk:
        body = (top('Ready') + '<div class="split"><div><div class="stage">' + hero + '</div>' + timer + pdf + '</div>'
                '<div class="side">' + head + saves_title + '<div class="deskgrid">' + ''.join(items) + '</div></div>' + foot + '</div></div>')
    else:
        body = (top('Ready') + head + '<div class="stage readyhero">' + hero + '</div>' + timer + pdf
                + saves_title + '<div class="grid2">' + ''.join(items) + '</div></div>' + foot)
    return doc('Ready', body, desk)

def checking(desk=False):
    hero = cover('kpop', 'gloss', name='Mia', photo=SELFIE[0])
    core = ('<h1>Checking <em>your</em> photos.</h1>'
            '<p class="lede">We’re looking at each photo before your use is held. This only takes a moment.</p>'
            + steps(1, checking=True) +
            '<p class="fine">If a photo can’t be used, you’ll come back to the cover to replace it. Your use is held only after every photo&nbsp;passes.</p>')
    stage = f'<div class="stage">{hero}</div><p class="photocap">The cover you put together</p>'
    if desk:
        body = top('Checking') + '<div class="split"><div>' + stage + '</div><div class="side">' + core + '</div></div>'
    else:
        body = top('Checking') + stage + core
    return doc('Checking', body, desk)

def refused(kind, desk=False):
    if kind == 'missing':
        now = 'Link not recognised'
        head = 'This link is <em>missing</em> its use code.'
        lede = 'Stunt Double opens from the use link you get after paying. Open that link again from your purchase.'
        btn = 'Back to your purchase'
    else:
        now = 'Use unavailable'
        head = 'This use <em>can’t</em> be used.'
        lede = 'We couldn’t reserve your use, so no issue was started and nothing was made.'
        btn = 'Back to your purchase'
    body = top(now) + f'<div class="state"><div class="statesheet"><h1>{head}</h1><p class="lede">{lede}</p><a class="go">{btn}</a></div></div>'
    return doc('Refused', body, desk, backdrop=False)

def failed(desk=False):
    body = (top('Not finished') + '<div class="state"><div class="statesheet"><h1>Your issue <em>couldn’t</em> be finished.</h1>'
            '<p class="lede">Something went wrong while making it. <b>Your use was returned</b>, so you can try again with the same link.</p>'
            '<div class="note"><b>You’ll need to add your photos again.</b> The photos from this try were deleted, so nothing from it is kept.</div>'
            '<a class="go">Try again</a></div></div>')
    return doc('Failed', body, desk, backdrop=False)

def expired(resubmit=False, desk=False, download=False):
    extra = ''
    topbanner = ''
    if resubmit:
        extra = ('<div class="note"><b>Sending your photos again won’t make a new issue.</b> '
                 'This link’s issue was already made, and that use is spent.</div>')
    if download:
        topbanner = ('<div class="banner"><div class="t">The hour ran out.</div>'
                     '<div class="b">This download didn\'t finish because the issue was deleted.</div></div>')
    body = (top('Expired') + '<div class="state"><div class="statesheet">' + topbanner + '<h1>This issue is <em>no longer</em> available.</h1>'
            '<p class="lede">It was deleted 1 hour after it was ready, along with your photos. Nothing from it is kept.</p>'
            + extra + '</div></div>')
    return doc('Expired', body, desk, backdrop=False)

def write(name, html):
    open(os.path.join(HERE, name), 'w').write(html)

def upload_alt(desk=False):
    hero = cover('hk', 'zine', name='Mia', photo=SELFIE[0], replace=True)
    hint = '<p class="hint">One face per photo, just you. JPEG, PNG or WebP, up to 10 MB each.</p>'
    choices = looks('hk') + layouts('zine', 'hk') + story(True)
    action = '<a class="go">Make my issue</a><p class="fine">We check your photos first. Your use is only held once they pass.</p>'
    stage = f'<div class="stage">{hero}</div>' + photo_caption(True) + extras(True) + hint
    head = top('Your cover')
    intro = '<h1>Put yourself <em>on the cover.</em></h1><p class="lede">Add 1–3 selfies. The look and layout you pick show up on this cover.</p>'
    if desk:
        body = head + '<div class="split"><div>' + intro + stage + '</div><div class="side">' + choices + action + '</div></div>'
    else:
        body = head + intro + stage + choices + action
    return doc('Upload', body, desk)

if __name__ == '__main__':
    write('phone-01-missing-link.html', refused('missing'))
    write('phone-01b-use-unavailable.html', refused('unavailable'))
    write('phone-02-upload-empty.html', upload(False))
    write('phone-02-upload-filled.html', upload(True))
    write('phone-02-upload-hk-zine.html', upload_alt())
    write('phone-02b-checking.html', checking())
    write('phone-03-rejected.html', upload(rejected=True))
    write('phone-04-queued.html', progress('queued'))
    write('phone-05-generating.html', progress('generating'))
    write('phone-06-repeat-same-job.html', progress('repeat'))
    write('phone-07-ready.html', ready())
    write('phone-08-failed.html', failed())
    write('phone-09-expired.html', expired(False))
    write('phone-10-expired-resubmit.html', expired(True))
    write('phone-11-download-expired.html', expired(False, download=True))
    write('phone-12-timer-last-minute.html', ready(timer_text='Under 1 min'))
    write('phone-13-save-all-busy.html', ready(busy=True))
    write('phone-14-no-photo.html', upload(False, banner=BANNER_NO_PHOTO))
    write('phone-15-photo-too-large.html', upload(True, banner=(
        'Photo 2 is too large.', 'Each photo can be up to 10 MB. Choose a smaller file for photo 2.')))
    write('phone-16-photo-wrong-type.html', upload(True, banner=(
        "Photo 2 isn't an image.", 'Use a JPEG, PNG or WebP selfie for photo 2.')))
    write('phone-17-photo-unreadable.html', upload(True, banner=(
        "Photo 2 can't be opened.", 'The file looks damaged. Choose another photo for photo 2.')))
    write('phone-18-photo1-no-face.html', upload(True, banner=(
        'Photo 1 shows no face.',
        "Replace photo 1. Your use wasn't spent. Your look, layout and story are still here.")))
    write('desktop-01-missing-link.html', refused('missing', desk=True))
    write('desktop-01b-use-unavailable.html', refused('unavailable', desk=True))
    write('desktop-02-upload.html', upload(True, desk=True))
    write('desktop-02-upload-hk-zine.html', upload_alt(desk=True))
    write('desktop-02-upload-empty.html', upload(False, desk=True))
    write('desktop-02b-checking.html', checking(desk=True))
    write('desktop-03-rejected.html', upload(rejected=True, desk=True))
    write('desktop-04-queued.html', progress('queued', desk=True))
    write('desktop-05-generating.html', progress('generating', desk=True))
    write('desktop-06-repeat-same-job.html', progress('repeat', desk=True))
    write('desktop-07-ready.html', ready(desk=True))
    write('desktop-08-failed.html', failed(desk=True))
    write('desktop-09-expired.html', expired(False, desk=True))
    write('desktop-10-expired-resubmit.html', expired(True, desk=True))
    write('desktop-11-download-expired.html', expired(False, desk=True, download=True))
    write('desktop-12-timer-last-minute.html', ready(desk=True, timer_text='Under 1 min'))
    write('desktop-14-no-photo.html', upload(False, desk=True, banner=BANNER_NO_PHOTO))
    print('wrote html')
