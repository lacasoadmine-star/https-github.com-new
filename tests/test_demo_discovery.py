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


def test_public_source_respects_robots(monkeypatch):
    import httpx
    from scripts.discover_demo_catalogue import fetch_public
    import pytest
    monkeypatch.setattr('scripts.discover_demo_catalogue.time.sleep', lambda _: None)
    calls = []
    def handler(request):
        calls.append(str(request.url))
        return httpx.Response(200, text='User-agent: *\nDisallow: /games')
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ValueError, match='robots'):
            fetch_public('smartsoft', client)
    assert calls == ['https://www.smartsoftgaming.com/robots.txt']

def test_public_source_fetches_only_configured_page(monkeypatch):
    import httpx
    from scripts.discover_demo_catalogue import fetch_public
    monkeypatch.setattr('scripts.discover_demo_catalogue.time.sleep', lambda _: None)
    calls = []
    def handler(request):
        calls.append(str(request.url))
        if request.url.path == '/robots.txt':
            return httpx.Response(200, text='User-agent: *\nAllow: /')
        return httpx.Response(200, text='<a href="/games/jetx">Crash Games JetX</a>')
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        assert 'JetX' in fetch_public('smartsoft', client)
    assert calls == ['https://www.smartsoftgaming.com/robots.txt', 'https://www.smartsoftgaming.com/games']

def test_public_source_does_not_follow_redirects():
    import httpx
    import pytest
    from scripts.discover_demo_catalogue import fetch_public
    def handler(request):
        return httpx.Response(302, headers={'Location': 'http://127.0.0.1/'})
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(httpx.HTTPStatusError):
            fetch_public('smartsoft', client)
