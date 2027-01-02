"""Check the actual game stylesheet against active and ended session DOMs."""
from pathlib import Path
import sys
import tinycss2 as css
import cssselect2
from lxml import html

src = Path(sys.argv[1]) if sys.argv[1:] else Path(__file__).with_name("studio-viewport.css")
rules = []
for row in css.parse_stylesheet(src.read_text(), skip_comments=True, skip_whitespace=True):
    assert row.type == "qualified-rule"
    declarations = css.parse_declaration_list(row.content, skip_comments=True, skip_whitespace=True)
    assert all(d.type == "declaration" for d in declarations)
    for selector in cssselect2.compile_selector_list(row.prelude):
        assert not selector.pseudo_element
        rules.append((selector, {d.name: css.serialize(d.value).strip() for d in declarations}))

for active in [True, False]:
    for offer in [True, False]:
        frame = '<iframe id="game" allowfullscreen></iframe>' if active else ''
        hide = '' if offer else 'hidden'
        tree = html.document_fromstring(f"""<html><body id="body">
          <header id="host"><a id="exit"></a><span>Title</span>
          <p id="connection" {hide}></p><button id="retry-play" {hide}></button></header>
          <main id="area">{frame}</main></body></html>""")
        styles = {}
        for node in cssselect2.ElementWrapper.from_html_root(tree).iter_subtree():
            styles[node.id] = {k: value
                for selector, props in sorted(rules, key=lambda row: row[0].specificity)
                if selector.test(node) for k, value in props.items()}
        assert styles["body"]["height"] == "100dvh"
        assert styles["body"]["box-sizing"] == "border-box"
        assert styles["body"]["margin"] == "0"
        assert styles["body"]["padding"].count("safe-area-inset-") == 4
        assert styles["host"]["display"] == ("flex" if offer and not active else "none")
        assert styles["area"]["display"] == ("block" if active else "none")
        if active:
            for key in ["area", "game"]:
                assert styles[key] == {"display": "block", "border": "0", "width": "100%", "height": "100%"}
print("PASS active and disconnected game viewport selectors with and without recovery")
