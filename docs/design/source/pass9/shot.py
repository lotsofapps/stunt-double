import subprocess, sys, os
from PIL import Image
src, out, w, minh = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
tmp = '/tmp/sd-pass6-' + os.path.basename(out)
if os.path.exists(tmp):
    os.remove(tmp)
cmd = ['google-chrome','--headless=new','--disable-gpu','--hide-scrollbars','--force-device-scale-factor=2',f'--window-size={w},7000','--virtual-time-budget=4000',f'--screenshot={tmp}','file://'+src]
r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
if not os.path.exists(tmp):
    sys.stderr.write(r.stderr.decode()[-500:])
    raise SystemExit('no screenshot for '+src)
im = Image.open(tmp).convert('RGB')
px = im.load()
def is_mark(y):
    return sum(1 for x in range(0, im.width, 2) if (lambda p: p[1] > 170 and p[1] > p[0] + 100 and p[1] > p[2] + 100)(px[x, y])) > 20
last = 0
for y in range(im.height-1, -1, -1):
    if is_mark(y):
        last = y
        break
if last == 0:
    raise SystemExit('endmark not found in ' + src)
top = last
while top > 0 and is_mark(top-1):
    top -= 1
for y in range(top, last+1):
    for x in range(im.width):
        px[x, y] = px[x, top-8]
h = min(im.height, max(minh*2, top + 64))
im.crop((0,0,im.width,h)).save(out)
print(os.path.basename(out), im.width, h)
