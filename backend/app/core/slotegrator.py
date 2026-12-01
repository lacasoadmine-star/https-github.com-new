"""Server-side Slotegrator demo catalog. Real-money play is deliberately unavailable.

The catalog and artwork live on a persistent local volume; browser responses never
contain the aggregator's artwork URLs or merchant authorization material.
"""

from __future__ import annotations

import fcntl
import hashlib
import hmac
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import socket
import tempfile
import threading
import time
from datetime import datetime, timezone
from urllib.parse import quote_plus, urlsplit

import httpx
from fastapi import HTTPException

TARGET = 2000
CONFIG_NAMES = ("SLOTEGRATOR_BASE_URL", "SLOTEGRATOR_MERCHANT_ID", "SLOTEGRATOR_MERCHANT_KEY")
IMAGE_PREFIX = "/api/v1/slotegrator/images/"
MAX_IMAGE_BYTES = 2 * 1024 * 1024


def form_encode(params: dict) -> str:
    """Match PHP http_build_query's RFC1738 encoding for these scalar fields."""
    def encode(value):
        return quote_plus(str(value), safe="").replace("~", "%7E")

    return "&".join(f"{encode(key)}={encode(value)}" for key, value in sorted(params.items()) if value is not None)


def sign(params: dict, headers: dict, key: str) -> str:
    return hmac.new(key.encode(), form_encode({**params, **headers}).encode(), hashlib.sha1).hexdigest()


def _https_url(value: str, *, allow_fragment: bool = False) -> bool:
    try:
        url = urlsplit(value)
        _port = url.port  # Validate malformed/out-of-range ports before httpx uses them.
        return url.scheme == "https" and bool(url.hostname) and not url.username and not url.password and (allow_fragment or not url.fragment) and not any(ord(char) < 32 for char in value)
    except ValueError:
        return False


def _public_image_url(value: str) -> bool:
    if not _https_url(value):
        return False
    try:
        parts = urlsplit(value)
        addresses = socket.getaddrinfo(parts.hostname, parts.port or 443, type=socket.SOCK_STREAM)
        return bool(addresses) and all(ipaddress.ip_address(item[4][0]).is_global for item in addresses)
    except (ValueError, OSError):
        return False


def _image_extension(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "webp"
    return None


class ProviderError(Exception):
    """Only sanitized, operator-facing messages may be placed in this exception."""


class SlotegratorService:
    def cache_dir(self) -> Path:
        default = Path(__file__).resolve().parents[3] / "work" / "slotegrator-cache"
        root = Path(os.getenv("SLOTEGRATOR_CACHE_DIR", "").strip() or str(default))
        root.mkdir(parents=True, exist_ok=True)
        return root

    def _read(self, name: str, default):
        try:
            return json.loads((self.cache_dir() / name).read_text())
        except (OSError, ValueError):
            return default

    def _write(self, name: str, value) -> None:
        root = self.cache_dir()
        fd, temporary = tempfile.mkstemp(prefix=".pending-", dir=root)
        try:
            with os.fdopen(fd, "w") as handle:
                json.dump(value, handle, ensure_ascii=False)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, root / name)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def _lock(self, name: str, *, blocking: bool = False):
        handle = (self.cache_dir() / name).open("a+")
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
        except BlockingIOError:
            handle.close()
            return None
        return handle

    def _catalog(self) -> dict:
        catalog = self._read("catalog.json", {"items": [], "synced_at": None})
        return catalog if isinstance(catalog, dict) and isinstance(catalog.get("items"), list) else {"items": [], "synced_at": None}

    def _missing_config(self) -> list[str]:
        missing = [name for name in CONFIG_NAMES if not os.getenv(name, "").strip()]
        if "SLOTEGRATOR_BASE_URL" not in missing:
            base_url = os.getenv("SLOTEGRATOR_BASE_URL", "")
            if not _https_url(base_url) or urlsplit(base_url).query:
                missing.append("SLOTEGRATOR_BASE_URL")
        return missing

    def status(self) -> dict:
        lease = self._lock("sync.lock")
        syncing = lease is None
        if lease:
            lease.close()
        catalog = self._catalog()
        state = self._read("state.json", {})
        missing = self._missing_config()
        return {
            "configured": not missing,
            "syncing": syncing,
            "target": TARGET,
            "imported": len(catalog["items"]),
            "last_synced": catalog.get("synced_at"),
            "last_error": state.get("last_error"),
            "etb_enabled": False,
            "missing_config": missing,
        }

    def games(self, page: int = 1, per_page: int = 24, q: str = "", provider: str = "") -> dict:
        all_items = self._catalog()["items"]
        demo_status = self._read("demos.json", {})
        items = [dict(row, demo_status=demo_status.get(row["uuid"], "unknown")) for row in all_items
                 if (not q or q.casefold() in (row["name"] + " " + row["provider"]).casefold())
                 and (not provider or row["provider"] == provider)]
        return {
            "items": items[(page - 1) * per_page:page * per_page],
            "total": len(items), "page": page, "per_page": per_page,
            "page_count": (len(items) + per_page - 1) // per_page,
            "providers": sorted({row["provider"] for row in all_items}),
            "status": self.status(),
        }

    def _request(self, client: httpx.Client, method: str, endpoint: str, params: dict):
        if self._missing_config():
            raise ProviderError("API_PENDING: Slotegrator configuration is incomplete.")
        headers = {
            "X-Merchant-Id": os.environ["SLOTEGRATOR_MERCHANT_ID"],
            "X-Timestamp": str(int(time.time())),
            "X-Nonce": secrets.token_hex(16),
        }
        headers["X-Sign"] = sign(params, headers, os.environ["SLOTEGRATOR_MERCHANT_KEY"])
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        url = os.environ["SLOTEGRATOR_BASE_URL"].rstrip("/") + endpoint
        try:
            # Pass our exact form encoding, including signed pagination fields.
            if method == "GET":
                response = client.request(method, url + "?" + form_encode(params), headers=headers)
            else:
                response = client.request(method, url, content=form_encode(params), headers=headers)
        except httpx.HTTPError as exc:
            raise ProviderError("Slotegrator could not be reached. Check connectivity and the production IP whitelist.") from exc
        if response.status_code >= 400:
            if response.status_code == 429:
                raise ProviderError("Slotegrator rate limit reached; retry synchronization later.")
            if response.status_code in (401, 403):
                raise ProviderError("Slotegrator access denied. Check merchant configuration and the production IP whitelist.")
            if endpoint == "/games/init-demo" and response.status_code in (400, 404, 422):
                raise ProviderError("Demo mode is unavailable for this game or launch parameters. Try another game.")
            raise ProviderError(f"Slotegrator request failed (HTTP {response.status_code}).")
        try:
            return response.json(), response.headers
        except ValueError as exc:
            raise ProviderError("Slotegrator returned an invalid response.") from exc

    def _cache_image(self, client: httpx.Client, source: str) -> str | None:
        if not isinstance(source, str) or not _public_image_url(source):
            return None
        digest = hashlib.sha256(source.encode()).hexdigest()
        root = self.cache_dir() / "images"
        root.mkdir(exist_ok=True)
        for extension in ("png", "jpg", "gif", "webp"):
            if (root / f"{digest}.{extension}").is_file():
                return IMAGE_PREFIX + f"{digest}.{extension}"
        try:
            # Artwork requests never receive merchant authentication headers.
            with client.stream("GET", source, follow_redirects=False, timeout=10.0) as response:
                if response.status_code != 200:
                    return None
                chunks = bytearray()
                for part in response.iter_bytes():
                    chunks.extend(part)
                    if len(chunks) > MAX_IMAGE_BYTES:
                        return None
            data = bytes(chunks)
            extension = _image_extension(data)
            if extension is None:
                return None
            destination = root / f"{digest}.{extension}"
            fd, temporary = tempfile.mkstemp(prefix=".image-", dir=root)
            try:
                with os.fdopen(fd, "wb") as handle:
                    handle.write(data)
                os.replace(temporary, destination)
            finally:
                if os.path.exists(temporary):
                    os.unlink(temporary)
            return IMAGE_PREFIX + destination.name
        except (httpx.HTTPError, OSError):
            return None

    def _fetch_catalog(self) -> list[dict]:
        items = []
        seen = set()
        next_request_at = 0.0
        with httpx.Client(timeout=20.0, follow_redirects=False) as client:
            for page in range(1, 201):
                delay = next_request_at - time.monotonic()
                if delay > 0:
                    time.sleep(delay)
                next_request_at = time.monotonic() + 1.05
                body, headers = self._request(client, "GET", "/games", {"page": page, "per-page": 50, "expand": "images,restricted_countries"})
                rows = body.get("items") if isinstance(body, dict) else body
                if not isinstance(rows, list):
                    raise ProviderError("Slotegrator returned an invalid game catalog.")
                for row in rows:
                    if not isinstance(row, dict):
                        raise ProviderError("Slotegrator returned an invalid game item.")
                    uuid = row.get("uuid")
                    if not isinstance(uuid, str) or not uuid or len(uuid) > 200:
                        raise ProviderError("Slotegrator returned an invalid game identifier; the previous catalog was preserved.")
                    if uuid in seen:
                        continue
                    seen.add(uuid)
                    items.append({
                        "uuid": uuid, "name": str(row.get("name", uuid))[:240],
                        "provider": str(row.get("provider", ""))[:120],
                        "type": str(row.get("type", ""))[:80],
                        "image": self._cache_image(client, row.get("image", "")),
                        "is_mobile": str(row.get("is_mobile", 0)).lower() in ("1", "true"),
                        # Retain restrictions without publishing upstream nested objects/URLs.
                        "restricted_countries": [code for code in row.get("restricted_countries", []) if isinstance(code, str) and re.fullmatch(r"[A-Z]{2}", code)],
                    })
                    if len(items) >= TARGET:
                        return items
                meta = body.get("_meta", {}) if isinstance(body, dict) else {}
                try:
                    page_count = int(meta.get("pageCount", headers.get("X-Pagination-Page-Count", 0)))
                except (ValueError, TypeError):
                    page_count = 0
                try:
                    total_count = int(meta.get("totalCount", headers.get("X-Pagination-Total-Count", 0)))
                except (ValueError, TypeError):
                    total_count = 0
                if not rows or (page_count and page >= page_count) or (not page_count and len(rows) < 50):
                    if (not rows and page_count > page) or total_count > len(seen):
                        raise ProviderError("Slotegrator returned an incomplete catalog; the previous catalog was preserved.")
                    return items
        raise ProviderError("Slotegrator pagination did not complete; the previous catalog was preserved.")

    def _run_sync(self, lease) -> None:
        try:
            items = self._fetch_catalog()
            self._write("catalog.json", {"items": items, "synced_at": datetime.now(timezone.utc).isoformat()})
            self._write("state.json", {"last_error": None})
        except ProviderError as exc:
            self._write("state.json", {"last_error": str(exc)})
        except Exception:
            # Do not persist exception reprs: transport exceptions can contain secrets.
            self._write("state.json", {"last_error": "Catalog synchronization failed. The previous catalog was preserved."})
        finally:
            lease.close()

    def sync(self) -> bool:
        """Synchronous entry point for maintenance/tests; HTTP uses start_sync."""
        if self._missing_config():
            raise HTTPException(status_code=503, detail="API_PENDING: Slotegrator configuration is incomplete.")
        lease = self._lock("sync.lock")
        if lease is None:
            return False
        self._run_sync(lease)
        return True

    def start_sync(self) -> bool:
        if self._missing_config():
            raise HTTPException(status_code=503, detail="API_PENDING: Slotegrator configuration is incomplete.")
        lease = self._lock("sync.lock")
        if lease is None:
            return False
        try:
            threading.Thread(target=self._run_sync, args=(lease,), daemon=True, name="slotegrator-catalog").start()
        except Exception:
            lease.close()
            raise
        return True

    def _record_demo_status(self, uuid: str, value: str) -> None:
        with self._lock("demos.lock", blocking=True):
            statuses = self._read("demos.json", {})
            statuses[uuid] = value
            self._write("demos.json", statuses)

    def launch_demo(self, game_uuid: str, device: str = "desktop", language: str = "en") -> dict:
        if not any(row["uuid"] == game_uuid for row in self._catalog()["items"]):
            raise HTTPException(status_code=404, detail="Game not found in the synchronized catalog.")
        if self._missing_config():
            raise HTTPException(status_code=503, detail="API_PENDING: Slotegrator configuration is incomplete.")
        params = {"game_uuid": game_uuid, "device": device, "language": language}
        return_url = os.getenv("SLOTEGRATOR_RETURN_URL", "").strip()
        if return_url and _https_url(return_url, allow_fragment=True):
            params["return_url"] = return_url
        try:
            with httpx.Client(timeout=20.0, follow_redirects=False) as client:
                data, _headers = self._request(client, "POST", "/games/init-demo", params)
        except ProviderError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        url = data.get("url") if isinstance(data, dict) else None
        if not isinstance(url, str) or not _https_url(url, allow_fragment=True):
            raise HTTPException(status_code=502, detail="Demo mode is unavailable for this game. Try another game.")
        self._record_demo_status(game_uuid, "available")
        return {"url": url}


service = SlotegratorService()
