from scripts.discover_demo_catalogue import collect

def test_title_and_category():
    rows = collect('smartsoft', '<a href="/games/jetx">Crash Games JetX</a>')
    assert len(rows) == 1
    assert rows[0]['name'] == 'JetX' and rows[0]['category'] == 'crash'
    assert rows[0]['status'] == 'pending_review' and not rows[0]['demo']
    assert rows[0]['game_id'].startswith('local:smartsoft:')

def test_generic_and_external_rejected():
    html = '<a href="/games/x">Discover</a><a href="https://example.com/games/x">Fake</a><a href="http://www.smartsoftgaming.com/games/x">Fake</a><a href="/contact">Contact</a>'
    assert collect('smartsoft', html) == []

def test_same_page_deduplicated():
    html = '<a href="/games/multi-hot-5?x=1">Slots Multi Hot 5</a><a href="/games/multi-hot-5#details">Slots Multi Hot 5</a>'
    rows = collect('smartsoft', html)
    assert len(rows) == 1 and rows[0]['source_url'].endswith('/multi-hot-5')

def test_image_alt_without_remote_fetch():
    rows = collect('smartsoft', '<a href="/games/jetx"><img alt="JetX" src="https://example.com/image.png"></a>')
    assert rows[0]['name'] == 'JetX' and rows[0]['images'] == {}
