"""Check the Games-only stylesheet against representative DOM states."""
import re
import sys
from pathlib import Path
import tinycss2 as css
import cssselect2 as match
from lxml import html
src=(Path(sys.argv[1])/'games-viewport.mjs').read_text().split(chr(96))[1]
def rules(rows,active=True):
 for row in rows:
  if row.type in ['comment','whitespace']:continue
  assert row.type in ('at-rule','qualified-rule'),str(row)
  if row.type=='at-rule':
   assert row.at_keyword in ['media','layer']
   condition=css.serialize(row.prelude)
   allow=all((w<=int(n) if key=='max-width' else h>=int(n)) for key,n in re.findall(r'(max-width|min-height):(\d+)px',condition))
   yield from rules(css.parse_rule_list(row.content),active and allow)
  else:
   decl=css.parse_declaration_list(row.content,skip_comments=True,skip_whitespace=True)
   assert all(x.type=='declaration' for x in decl)
   for sel in match.compile_selector_list(row.prelude):
    if active:yield sel,{d.name:css.serialize(d.value) for d in decl}
n=0
for w,h in [(320,630),(360,780),(375,700),(390,720),(412,780),(430,795),(760,740),(900,430),(1024,800),(1440,900)]:
 styles=list(rules(css.parse_stylesheet(src)))
 for view,role,payment in [('games','player',False),('games','player',True),('games','agent',False),('games','owner',False),('home','player',False),('account','player',False)]:
  for pending in [True,False]:
   doc=html.document_fromstring(f"""<html data-sw-dashboard><body data-portal-view="{view}"><div id="root"><div class="app {role}"><div class="sw-notice" id="notice"></div><header class="player-header signed-in-header" id="hdr"><button class="balance-chip">1.00 ETB</button></header><div class="sw-local-time" id="date"></div><main class="{'payment-page' if payment else ''}"><section id="zplay-live-catalog"><input></section></main></div></div>
   <dialog open data-catalog-release id="zplay-game-detail-sheet"><button id="close"></button><div class="restored-sheet-content"><div class="restored-sheet-art" id="art"></div><div id="pref" class="restored-sheet-preferences"></div><p id="warning"></p><div class="restored-sheet-actions"><form class="sw-launch-form" {'data-sw-submitting' if pending else ''}><button class="restored-sheet-play" id="play"></button><div id="progress"></div></form></div></div></dialog></body></html>""")
   results={}
   for node in match.ElementWrapper.from_html_root(doc).iter_subtree():
    if node.id:results[node.id]={k:x for rule,b in sorted(styles,key=lambda t:t[0].specificity) if rule.test(node) for k,x in b.items()}
   eligible=view=='games' and role=='player' and not payment and w<=999 and h>=560
   for k in ['notice','hdr','date']:
    assert (results[k].get('position')=='sticky')==(eligible and (k!='date' or w>375)),[w,h,view,role,k,results[k]]
   for k in ['art','pref','play','close','warning','progress']:
    assert (results[k].get('display')=='none')==(pending and k in ['art','pref','play'])
   n+=1
print('PASS',n,'selector states. Rendering not simulated.')
