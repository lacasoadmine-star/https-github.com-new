"""Non-browser CSS and layout checks. Use with the assembled desktop build."""
import math,sys,json,tinycss2,hashlib
from pathlib import Path
base=Path(sys.argv[1])
css=Path(__file__).with_name('desktop.css').read_text()
source=(base/'worker.mjs').read_text()
assert json.dumps(css) in source
assert 'width=1024,viewport-fit=cover' in (base/'play-shell.mjs').read_text()
m=json.loads((base/'manifest.json').read_text())
assert {k for k in m['after'] if m['before'][k]!=m['after'][k]}=={'worker.mjs','etb-session.mjs','play-shell.mjs'}
for k,v in m['after'].items():
 assert hashlib.sha256((base/k).read_bytes()).hexdigest()==v
def check(rules):
 for r in rules:
  if r.type=='at-rule':
   assert r.at_keyword in ('container','supports')
   check(tinycss2.parse_rule_list(r.content,skip_whitespace=True,skip_comments=True))
  else:
   assert r.type=='qualified-rule'
   assert tinycss2.serialize(r.prelude).strip() in ('main','main > iframe:not(:fullscreen)')
   declarations=tinycss2.parse_declaration_list(r.content,skip_whitespace=True,skip_comments=True)
   assert all(d.type=='declaration' for d in declarations)
check(tinycss2.parse_stylesheet(css,skip_comments=True,skip_whitespace=True))
assert 'clamp(576px, calc(1024px * tan(atan2(100cqh, 100cqw))), 768px)' in css
assert 'scale(min(1, tan(atan2(100cqw, 1024px)), tan(atan2(100cqh, 576px))))' in css
n=0
for x,y in [(320,568),(360,780),(375,812),(390,844),(412,915),(430,932),(768,1024),(820,1180),(1024,576),(1280,720),(1440,900),(1920,1080),(2560,1080)]:
 for rawW,rawH in ((x,y),(y,x)):
  for factor in (1,max(1,1024/rawW)):
   for left,top in ((0,0),(44,34)):
    w,h=(rawW-left)*factor,(rawH-top)*factor
    if w<1024 or h<576:
     width=1024
     height=min(768,max(576,1024*math.tan(math.atan2(h,w))))
     scale=min(1,math.tan(math.atan2(w,1024)),math.tan(math.atan2(h,576)))
    else:
     width=w
     height=min(.75*w,h)
     scale=1
    assert width>=1024 and height>=576 and width>=height
    assert 0<width*scale<=w+.01 and 0<height*scale<=h+.01
    assert abs(width*scale-w)<.01 or abs(height*scale-h)<.01
    n+=1
print('Desktop layout math, CSS structure and module hashes passed',n)
