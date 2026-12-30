import base64, json, os, shutil, subprocess, sys, tempfile, time, urllib.request
from PIL import Image
import websocket

HERE = os.path.dirname(os.path.abspath(__file__))
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')

src, out, w, minh = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
src = os.path.abspath(src)
out = os.path.abspath(out)

# Headless Chrome on macOS clamps --window-size to a 500 px minimum width, so
# drive it over the DevTools protocol to get an exact 390 / 1280 px viewport.
profile = tempfile.mkdtemp(prefix='sd-pass10-chrome-')
proc = subprocess.Popen(
    [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars',
     '--remote-debugging-port=0', '--remote-allow-origins=*',
     '--user-data-dir=' + profile, 'about:blank'],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    portfile = os.path.join(profile, 'DevToolsActivePort')
    for _ in range(150):
        if os.path.exists(portfile) and open(portfile).read().strip():
            break
        time.sleep(0.1)
    port = int(open(portfile).read().split()[0])
    req = urllib.request.Request('http://127.0.0.1:%d/json/new?about:blank' % port, method='PUT')
    info = json.load(urllib.request.urlopen(req))
    ws = websocket.create_connection(info['webSocketDebuggerUrl'], timeout=60)
    msg_id = 0
    def send(method, params=None):
        global msg_id
        msg_id += 1
        mine = msg_id
        ws.send(json.dumps({'id': mine, 'method': method, 'params': params or {}}))
        while True:
            r = json.loads(ws.recv())
            if r.get('id') == mine:
                return r
    send('Emulation.setDeviceMetricsOverride',
         {'width': w, 'height': 7000, 'deviceScaleFactor': 2, 'mobile': False})
    send('Page.enable')
    send('Page.navigate', {'url': 'file://' + src})
    deadline = time.time() + 30
    loaded = False
    while time.time() < deadline and not loaded:
        r = json.loads(ws.recv())
        if r.get('method') == 'Page.loadEventFired':
            loaded = True
    time.sleep(0.5)
    r = send('Page.captureScreenshot', {'format': 'png'})
    png = base64.b64decode(r['result']['data'])
    ws.close()
finally:
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except Exception:
        proc.kill()
    shutil.rmtree(profile, ignore_errors=True)

tmp = '/tmp/sd-pass10-' + os.path.basename(out)
open(tmp, 'wb').write(png)
im = Image.open(tmp).convert('RGB')
px = im.load()
def is_mark(y):
    return sum(1 for x in range(0, im.width, 2) if (lambda p: p[1] > 170 and p[1] > p[0] + 100 and p[1] > p[2] + 100)(px[x, y])) > 20
last = 0
for y in range(im.height - 1, -1, -1):
    if is_mark(y):
        last = y
        break
if last == 0:
    raise SystemExit('endmark not found in ' + src)
top = last
while top > 0 and is_mark(top - 1):
    top -= 1
for y in range(top, last + 1):
    for x in range(im.width):
        px[x, y] = px[x, top - 8]
h = min(im.height, max(minh * 2, top + 64))
im.crop((0, 0, im.width, h)).save(out)
print(os.path.basename(out), im.width, h)
