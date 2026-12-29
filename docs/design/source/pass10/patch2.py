from pathlib import Path
css = Path('app.css').read_text()
css = css.replace('''  top:-22px;width:332px;height:calc(100% + 40px);''', '''  top:10px;width:318px;height:calc(100% - 20px);''')
css = css.replace('''  border-radius:170px 170px 42px 42px;''', '''  border-radius:160px 160px 36px 36px;''')
css = css.replace('''.desk .stage::before{top:-28px;width:430px;height:calc(100% + 52px);border-radius:220px 220px 52px 52px}''',
'''.desk .stage::before{top:12px;width:410px;height:calc(100% - 24px);border-radius:200px 200px 44px 44px}''')
css += '''
.sample{display:none}
.sampletag{display:block;margin-top:6px;font-size:12px;font-weight:550;color:#6a3040}
.look b{margin-top:2px}
.layout b{margin-top:2px}
'''
Path('app.css').write_text(css)
p = Path('pages.py').read_text()
p = p.replace("""return '<div class="mini">' + html + '<span class="sample">Sample</span></div>'""",
              """return '<div class="mini">' + html + '</div><small class="sampletag">Sample</small>'""")
Path('pages.py').write_text(p)
print('ok')
