"""Read-only discovery from authorised provider catalogue pages or saved HTML.
No wallet, API keys, game launches or database writes.
"""
import argparse
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import httpx

from bs4 import BeautifulSoup

SOURCES = {
    "smartsoft": ("SmartSoft Gaming", "https://www.smartsoftgaming.com/games", "/games/"),
    "pragmaticplay": ("Pragmatic Play", "https://www.pragmaticplay.com/en/games/", "/en/games/"),
    "galaxsys": ("Galaxsys", "https://galaxsys.co/games/", "/games/"),
    "tada": ("TaDa Gaming", "https://tadagaming.com/games", "/games/"),
}
GENERIC = {"discover", "play demo", "play now", "game info", "learn more", "games", "all games", "load more games", "game", "demo"}
CATEGORIES = {"slots": "slots", "slot games": "slots", "crash games": "crash", "instant games": "instant", "mine games": "mine", "table games": "table"}


USER_AGENT = "SuperwinCatalogueAudit/1.0"


def read_public(client, url, max_bytes):
    with client.stream("GET", url, follow_redirects=False) as response:
        response.raise_for_status()
        if response.status_code != 200:
            raise ValueError("Expected HTTP 200; redirects are not followed.")
        raw = bytearray()
        for chunk in response.iter_bytes():
            raw.extend(chunk)
            if len(raw) > max_bytes:
                raise ValueError("Response exceeds configured size limit.")
        return bytes(raw).decode("utf-8", errors="replace")


def fetch_public(provider, client):
    # URLs are fixed in SOURCES; untrusted input never supplies a remote target.
    _, page, _ = SOURCES[provider]
    parts = urlsplit(page)
    robots_url = f"{parts.scheme}://{parts.netloc}/robots.txt"
    robots_text = read_public(client, robots_url, 256 * 1024)
    robots = RobotFileParser()
    robots.parse(robots_text.splitlines())
    if not robots.can_fetch(USER_AGENT, page):
        raise ValueError("Provider robots.txt does not permit this catalogue request.")
    delay = robots.crawl_delay(USER_AGENT) or 1
    rate = robots.request_rate(USER_AGENT)
    if rate and rate.requests > 0:
        delay = max(delay, rate.seconds / rate.requests)
    if delay > 15:
        raise ValueError("Provider crawl delay exceeds this one-shot worker limit.")
    time.sleep(delay)
    return read_public(client, page, 8 * 1024 * 1024)


def collect(provider, html):
    name, base, prefix = SOURCES[provider]
    host = urlsplit(base).hostname
    games = {}
    for link in BeautifulSoup(html, "html.parser").select("a[href]"):
        try:
            u = urlsplit(urljoin(base, link["href"]))
            if u.scheme != "https" or u.hostname != host or u.username or u.password or u.port not in (None, 443):
                continue
        except ValueError:
            continue
        if not u.path.startswith(prefix) or not u.path[len(prefix):].strip("/"):
            continue
        source = u._replace(query="", fragment="").geturl()
        text = " ".join(link.stripped_strings).strip()
        img = link.find("img", alt=True)
        title = (img.get("alt", "").strip() if img else "") or text
        category = "other"
        for label, key in CATEGORIES.items():
            if title.casefold().startswith(label + " "):
                title, category = title[len(label):].strip(), key
                break
        if not 2 <= len(title) <= 160 or title.casefold() in GENERIC:
            continue
        if not re.search(r"\w", title) or title.casefold() in {"all", "new", "slots", "live casino"}:
            continue
        # Record identity is derived from the detail page, not an invented provider ID.
        local_id = "local:" + provider + ":" + hashlib.sha256(source.encode()).hexdigest()[:24]
        games.setdefault(local_id, {"game_id": local_id, "id_kind": "local_discovery", "name": title,
            "studio": provider, "studio_name": name, "category": category, "source_url": source,
            "status": "pending_review", "demo": False, "images": {}})
    return list(games.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", action="append", default=[], metavar="PROVIDER=FILE")
    parser.add_argument("--fetch-public", action="append", choices=sorted(SOURCES), default=[],
                        help="Opt in only where provider terms and local rules permit catalogue discovery.")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not (args.snapshot or args.fetch_public):
        parser.error("Supply at least one --snapshot or --fetch-public source.")
    games = {}
    failures = []
    for spec in args.snapshot:
        provider, sep, filename = spec.partition("=")
        if not sep or provider not in SOURCES:
            parser.error("Use a supported provider and a saved HTML file.")
        path = Path(filename)
        if not path.is_file() or path.stat().st_size > 25 * 1024 * 1024:
            parser.error("Snapshot missing or larger than 25 MB.")
        records = collect(provider, path.read_text(encoding="utf-8"))
        games.update((g["game_id"], g) for g in records)
        print(f"{provider}: {len(records)} pending metadata records")
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=15.0, trust_env=False) as client:
        for provider in dict.fromkeys(args.fetch_public):
            try:
                records = collect(provider, fetch_public(provider, client))
                games.update((g["game_id"], g) for g in records)
                print(f"{provider}: {len(records)} pending metadata records")
            except (httpx.HTTPError, ValueError) as exc:
                failures.append({"provider": provider, "error": type(exc).__name__})
                print(f"{provider}: skipped ({type(exc).__name__})")
    result = {"schema_version": 1, "kind": "public_provider_discovery", "total": len(games), "failures": failures, "games": list(games.values())}
    # Never overwrite an existing file or a deployed catalogue silently.
    with args.output.open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"{len(games)} pending records; 0 verified launches")


if __name__ == "__main__":
    main()
