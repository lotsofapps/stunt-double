from PIL import Image, ImageDraw, ImageFont
import os, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGN = os.path.normpath(os.path.join(HERE, '..', '..'))
PHONE = os.path.join(DESIGN, 'phone')
OUT = os.path.join(DESIGN, 'contact-sheet-phone.png')

def font(name, size):
    p = subprocess.run(['fc-match', '-f', '%{file}', name], capture_output=True, text=True).stdout
    return ImageFont.truetype(p, size)

phones = [
 ('phone-01-missing-link.png', '01  Missing use code'),
 ('phone-01b-use-unavailable.png', '02  Use can\'t be used'),
 ('phone-02-upload-empty.png', '03  Upload, empty'),
 ('phone-02-upload-filled.png', '04  Upload, filled in'),
 ('phone-02-upload-hk-zine.png', '05  Upload, another look and layout'),
 ('phone-02b-checking.png', '06  Checking photos'),
 ('phone-03-rejected.png', '07  Photo rejected'),
 ('phone-04-queued.png', '08  Queued'),
 ('phone-05-generating.png', '09  Generating'),
 ('phone-06-repeat-same-job.png', '10  Repeat: same job'),
 ('phone-07-ready.png', '11  Ready: downloads'),
 ('phone-08-failed.png', '12  Failed: retry'),
 ('phone-09-expired.png', '13  Expired'),
 ('phone-10-expired-resubmit.png', '14  Resubmit after expiry'),
 ('phone-11-download-expired.png', '15  Download expired'),
 ('phone-12-timer-last-minute.png', '16  Ready: last minute'),
 ('phone-13-save-all-busy.png', '17  Ready: saving 8 images'),
 ('phone-14-no-photo.png', '18  Upload, no photo'),
 ('phone-15-photo-too-large.png', '19  Photo too large'),
 ('phone-16-photo-wrong-type.png', '20  Photo wrong type'),
 ('phone-17-photo-unreadable.png', '21  Photo unreadable'),
 ('phone-18-photo1-no-face.png', '22  Photo 1 shows no face'),
]
cols, cell_w, gap, label_h, top = 4, 330, 28, 46, 130
ims = []
for f, lab in phones:
    im = Image.open(os.path.join(PHONE, f)).convert('RGB')
    ims.append((im.resize((cell_w, round(im.height * cell_w / im.width)), Image.LANCZOS), lab))
rows = (len(ims) + cols - 1) // cols
row_h = [max(im.height for im, _ in ims[r*cols:(r+1)*cols]) + label_h for r in range(rows)]
W = gap + cols * (cell_w + gap)
H = top + sum(row_h) + gap * rows
bg = (222, 225, 233)
canvas = Image.new('RGB', (W, H), bg)
d = ImageDraw.Draw(canvas)
d.text((gap, 30), 'Stunt Double · buyer screens · phone', font=font('Fraunces', 46), fill=(24, 24, 31))
d.text((gap, 92), 'Pass 10 · Ready: save all 8 pages first, PDF secondary · pearl-mist studio, cover-first', font=font('Outfit', 20), fill=(76, 79, 92))
y = top
for r in range(rows):
    for c in range(cols):
        i = r*cols + c
        if i >= len(ims):
            break
        im, lab = ims[i]
        x = gap + c * (cell_w + gap)
        d.text((x, y + 8), lab, font=font('Outfit', 20), fill=(24, 24, 31))
        canvas.paste(im, (x, y + label_h))
        d.rectangle([x-1, y+label_h-1, x+cell_w, y+label_h+im.height], outline=(190, 196, 210))
    y += row_h[r] + gap
canvas.save(OUT)
print(canvas.size)
