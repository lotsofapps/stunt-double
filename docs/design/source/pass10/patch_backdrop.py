from pathlib import Path
css = Path('app.css').read_text()
start = css.index('/* warm set behind the cover')
end = css.index('.top{')
css = css[:start] + '''/* warm set behind the cover only: an arch that follows the cover */
.stage{isolation:isolate}
.stage::before{
  content:"";
  position:absolute;left:50%;transform:translateX(-50%);
  top:-22px;width:332px;height:calc(100% + 40px);
  background:#ff9d86;
  border-radius:170px 170px 42px 42px;
  z-index:-1;
}
.desk .stage::before{top:-28px;width:430px;height:calc(100% + 52px);border-radius:220px 220px 52px 52px}

''' + css[end:]
css += '''
.mini .starline{display:none}
.sample{left:auto;right:7px;top:7px;bottom:auto}
'''
Path('app.css').write_text(css)
p = Path('pages.py').read_text()
p = p.replace("bg = '<div class=\"set\"></div>' if backdrop else ''", "bg = ''")
p = p.replace("    html = html.replace('Starring you', 'Sample look')\n", "")
Path('pages.py').write_text(p)
print('patched')
