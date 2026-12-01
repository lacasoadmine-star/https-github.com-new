"""Read-only discovery from authorised, locally saved provider HTML.
No wallet, API keys, game launches, remote fetches or database writes.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

SOURCES = {
    "smartsoft": ("SmartSoft Gaming", "https://www.smartsoftgaming.com/games", "/games/"),
    "pragmaticplay": ("Pragmatic Play", "https://www.pragmaticplay.com/en/games/", "/en/games/"),
    "galaxsys": ("Galaxsys", "https://galaxsys.co/games/", "/games/"),
    "tada": ("TaDa Gaming", "https://tadagaming.com/games", "/games/"),
}
GENERIC = {"discover", "play demo", "play now", "game info", "learn more", "games", "all games", "load more games", "game", "demo"}
CATEGORIES = {"slots": "slots", "slot games": "slots", "crash games": "crash", "instant games": "instant", "mine games": "mine", "table games": "table"}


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
    parser.add_argument("--snapshot", action="append", required=True, metavar="PROVIDER=FILE")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    games = {}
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
    result = {"schema_version": 1, "kind": "public_provider_discovery", "total": len(games), "games": list(games.values())}
    # Never overwrite an existing file or a deployed catalogue silently.
    with args.output.open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"{len(games)} pending records; 0 verified launches")


if __name__ == "__main__":
    main()
