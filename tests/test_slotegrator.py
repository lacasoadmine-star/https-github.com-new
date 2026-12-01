"""Offline Slotegrator demo integration checks; no provider or live wallet calls."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs

import httpx
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.core.slotegrator import SlotegratorService, form_encode, sign

_REAL_CLIENT = httpx.Client
_PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=")
_CONFIG = {
    "SLOTEGRATOR_BASE_URL": "https://provider.example/api/v1",
    "SLOTEGRATOR_MERCHANT_ID": "test-merchant",
    "SLOTEGRATOR_MERCHANT_KEY": "test-secret",
}


def game(number=1, **extras):
    return {
        "uuid": f"game-{number}", "name": f"Game {number}",
        "provider": "Studio A", "type": "Slots", "technology": "HTML5",
        "is_mobile": 0, **extras,
    }


class DemoServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="superwin-slotegrator-test-")
        self.addCleanup(self.temp.cleanup)
        self.cache = Path(self.temp.name)
        self.env = patch.dict(os.environ, {**_CONFIG, "SLOTEGRATOR_CACHE_DIR": self.temp.name})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.service = SlotegratorService()

    def cached(self, items):
        (self.cache / "catalog.json").write_text(json.dumps({
            "items": items, "synced_at": "2026-12-01T00:00:00+00:00",
        }))

    def transport(self, handler):
        def make_client(*args, **kwargs):
            kwargs["transport"] = httpx.MockTransport(handler)
            return _REAL_CLIENT(*args, **kwargs)
        return patch("app.core.slotegrator.httpx.Client", side_effect=make_client)

    def test_php_signing_fixture_and_form_encoding(self):
        headers = {
            "X-Merchant-Id": "ff955b5759b3885f08cf125d4454ceb4",
            "X-Timestamp": "1471857411",
            "X-Nonce": "e115cf0f66a645aca08225c9c1b20b80",
        }
        params = {
            "game_uuid": "abcd12345", "currency": "USD",
            "return_url": "https://someclient.com/somegamepage",
        }
        self.assertEqual(sign(params, headers, "38f874f531b9475df59ef5ad8d5436206c3eef2a"),
                         "b41458071467ded86b230b37b1a78169bbfa49f0")
        encoded = form_encode({"value": "a b~*+", "filter[provider]": "Studio A"})
        parts = set(encoded.split("&"))
        self.assertEqual(parts, {"value=a+b%7E%2A%2B", "filter%5Bprovider%5D=Studio+A"})

    def test_missing_configuration_reports_names_and_no_invented_games(self):
        with patch.dict(os.environ, {name: "" for name in _CONFIG}):
            state = self.service.status()
            self.assertFalse(state["configured"])
            self.assertCountEqual(state["missing_config"], _CONFIG)
            self.assertEqual(state["target"], 2000)
            self.assertFalse(state["etb_enabled"])
            self.assertEqual(self.service.games()["items"], [])
            self.assertEqual(state["imported"], 0)

    def test_sync_imports_2000_unique_games_with_safe_request_spacing(self):
        requests = []
        now = [0.0]
        def handler(request):
            self.assertEqual(request.url.path, "/api/v1/games")
            page = int(request.url.params["page"])
            requests.append((page, now[0]))
            first = (page - 1) * 50
            return httpx.Response(200, json={
                "items": [game(index + 1) for index in range(first, first + 50)],
                "_meta": {"currentPage": page, "pageCount": 60, "totalCount": 3000, "perPage": 50},
            })
        def sleep(seconds):
            now[0] += seconds
        with self.transport(handler), patch("app.core.slotegrator.time.monotonic", side_effect=lambda: now[0]), patch("app.core.slotegrator.time.sleep", side_effect=sleep):
            self.service.sync()
        state = self.service.status()
        self.assertEqual(state["imported"], 2000)
        self.assertEqual(len(requests), 40)
        self.assertEqual([page for page, _ in requests], list(range(1, 41)))
        self.assertTrue(all(right[1] - left[1] >= 1.0 for left, right in zip(requests, requests[1:])))
        last = self.service.games(page=84, per_page=24)
        self.assertEqual(last["total"], 2000)
        self.assertEqual(last["page_count"], 84)
        self.assertEqual(len(last["items"]), 8)
        self.assertEqual(len({item["uuid"] for item in json.loads((self.cache / "catalog.json").read_text())["items"]}), 2000)

    def test_images_and_nested_metadata_never_expose_provider_urls(self):
        def handler(request):
            if request.url.host == "images.example":
                return httpx.Response(200, content=_PNG, headers={"Content-Type": "image/png"})
            return httpx.Response(200, json={
                "items": [game(image="https://images.example/art.png", images=[{"url": "https://images.example/hidden.png"}], related_games=[{"uuid": "other", "image": "https://images.example/leak.png"}])],
                "_meta": {"currentPage": 1, "pageCount": 1, "totalCount": 1},
            })
        with self.transport(handler), patch("app.core.slotegrator.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("8.8.8.8", 443))]):
            self.service.sync()
        listing = self.service.games()
        self.assertEqual(listing["total"], 1)
        public = json.dumps(listing)
        self.assertNotIn("images.example", public)
        self.assertNotIn("hidden.png", public)
        self.assertNotIn("related_games", public)
        image = listing["items"][0]["image"]
        self.assertTrue(image.startswith("/api/v1/slotegrator/images/"))
        self.assertEqual((self.cache / "images" / image.rsplit("/", 1)[1]).read_bytes(), _PNG)

    def test_incomplete_import_preserves_last_good_catalog_and_redacts_errors(self):
        old = game("old", image=None, demo_status="unknown")
        self.cached([old])
        def handler(request):
            if request.url.params["page"] == "1":
                return httpx.Response(200, json={"items": [game()], "_meta": {"pageCount": 2, "totalCount": 51}})
            return httpx.Response(500, json={"message": "test-secret https://provider.example/private?secret=test-secret"})
        with self.transport(handler), patch("app.core.slotegrator.time.sleep"):
            try:
                self.service.sync()
            except HTTPException:
                pass
        state = self.service.status()
        self.assertEqual(state["imported"], 1)
        self.assertEqual(self.service.games()["items"][0]["uuid"], "game-old")
        self.assertTrue(state["last_error"])
        self.assertNotIn("test-secret", json.dumps(state))
        self.assertNotIn("provider.example", json.dumps(state))

    def test_demo_launch_signs_form_and_cannot_initialize_real_money(self):
        self.cached([game(image=None, demo_status="unknown")])
        seen = []
        def handler(request):
            seen.append(request)
            self.assertEqual(request.url.path, "/api/v1/games/init-demo")
            self.assertEqual(request.method, "POST")
            self.assertTrue(request.headers["Content-Type"].startswith("application/x-www-form-urlencoded"))
            fields = {key: values[0] for key, values in parse_qs(request.content.decode()).items()}
            self.assertEqual(fields["game_uuid"], "game-1")
            self.assertEqual(fields["device"], "mobile")
            self.assertEqual(fields["language"], "en")
            self.assertNotIn("currency", fields)
            self.assertNotIn("player_id", fields)
            self.assertNotIn("session_id", fields)
            auth = {name: request.headers[name] for name in ("X-Merchant-Id", "X-Nonce", "X-Timestamp")}
            query = form_encode(dict(sorted({**fields, **auth}.items())))
            expected = hmac.new(b"test-secret", query.encode(), hashlib.sha1).hexdigest()
            self.assertEqual(request.headers["X-Sign"], expected)
            return httpx.Response(200, json={"url": "https://launch.example/demo"})
        with self.transport(handler):
            self.assertEqual(self.service.launch_demo("game-1", "mobile", "en"), {"url": "https://launch.example/demo"})
            with self.assertRaises(HTTPException) as missing:
                self.service.launch_demo("unknown-game")
        self.assertEqual(missing.exception.status_code, 404)
        self.assertEqual(len(seen), 1)
        self.assertEqual(self.service.games()["items"][0]["demo_status"], "available")

    def test_provider_errors_and_unsafe_launch_urls_are_not_forwarded(self):
        self.cached([game(image=None, demo_status="unknown")])
        for response in [httpx.Response(500, json={"message": "test-secret"}), httpx.Response(200, json={"url": "javascript:alert(1)"})]:
            with self.subTest(response=response), self.transport(lambda request: response):
                with self.assertRaises(HTTPException) as caught:
                    self.service.launch_demo("game-1")
                self.assertNotIn("test-secret", str(caught.exception.detail))
                self.assertNotIn("javascript", str(caught.exception.detail))

    def test_an_overlapping_sync_cannot_replace_or_fetch_the_catalog(self):
        self.cached([game("existing")])
        lease = self.service._lock("sync.lock")
        try:
            with patch.object(self.service, "_fetch_catalog") as fetch:
                self.assertTrue(self.service.status()["syncing"])
                self.assertFalse(self.service.sync())
                self.assertFalse(self.service.start_sync())
                fetch.assert_not_called()
        finally:
            lease.close()
        self.assertFalse(self.service.status()["syncing"])
        self.assertEqual(self.service.status()["imported"], 1)

    def test_header_pagination_and_catalog_search(self):
        def handler(request):
            page = int(request.url.params["page"])
            items = [game(index + 1) for index in range(50)] if page == 1 else [game(51, name="Lucky Search", provider="Studio B")]
            return httpx.Response(200, json=items, headers={"X-Pagination-Page-Count": "2"})
        with self.transport(handler), patch("app.core.slotegrator.time.sleep"):
            self.service.sync()
        filtered = self.service.games(q="lucky", provider="Studio B")
        self.assertEqual(filtered["total"], 1)
        self.assertEqual(filtered["items"][0]["uuid"], "game-51")
        self.assertEqual(filtered["providers"], ["Studio A", "Studio B"])


    def test_blank_cache_directory_uses_project_cache_and_unsafe_base_url_is_unconfigured(self):
        import app.core.slotegrator as module
        with patch.dict(os.environ, {"SLOTEGRATOR_CACHE_DIR": ""}):
            self.assertEqual(self.service.cache_dir(), Path(module.__file__).resolve().parents[3] / "work" / "slotegrator-cache")
        with patch.dict(os.environ, {"SLOTEGRATOR_BASE_URL": "https://provider.example/api/v1?token=test-secret"}):
            self.assertFalse(self.service.status()["configured"])
            self.assertIn("SLOTEGRATOR_BASE_URL", self.service.status()["missing_config"])

    def test_premature_empty_provider_page_preserves_previous_catalog(self):
        self.cached([game("previous")])
        def handler(request):
            rows = [game(index + 1) for index in range(50)] if request.url.params["page"] == "1" else []
            return httpx.Response(200, json={"items": rows, "_meta": {"pageCount": 2, "totalCount": 100}})
        with self.transport(handler), patch("app.core.slotegrator.time.sleep"):
            self.service.sync()
        self.assertEqual(self.service.games()["items"][0]["uuid"], "game-previous")
        self.assertIn("incomplete", self.service.status()["last_error"])

    def test_missing_credentials_blocks_demo_before_creating_upstream_client(self):
        self.cached([game()])
        with patch.dict(os.environ, {"SLOTEGRATOR_MERCHANT_KEY": ""}), patch("app.core.slotegrator.httpx.Client") as upstream:
            with self.assertRaises(HTTPException) as caught:
                self.service.launch_demo("game-1")
            self.assertEqual(caught.exception.status_code, 503)
            upstream.assert_not_called()


    def test_invalid_provider_uuid_preserves_previous_catalog(self):
        self.cached([game("previous")])
        for uuid in (None, "", 42, "x" * 201):
            with self.subTest(uuid=uuid):
                def handler(request):
                    return httpx.Response(200, json={"items": [game(uuid=uuid)], "_meta": {"pageCount": 1, "totalCount": 1}})
                with self.transport(handler):
                    self.service.sync()
                self.assertEqual(self.service.games()["items"][0]["uuid"], "game-previous")
                self.assertTrue(self.service.status()["last_error"])


class DemoRouteTests(unittest.TestCase):
    """Real FastAPI dependency chains use a separate in-memory permission/wallet DB."""
    def setUp(self):
        from decimal import Decimal
        from types import SimpleNamespace
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool
        from app.api.v1 import slotegrator_routes
        from app.core.models import Base, Permission, Wallet
        from app.core.security import current_user
        from app.db.session import get_db

        self.routes = slotegrator_routes
        self.Wallet = Wallet
        self.current_user = current_user
        self.temp = tempfile.TemporaryDirectory(prefix="superwin-slotegrator-routes-")
        self.addCleanup(self.temp.cleanup)
        env = patch.dict(os.environ, {**_CONFIG, "SLOTEGRATOR_CACHE_DIR": self.temp.name})
        env.start()
        self.addCleanup(env.stop)
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.addCleanup(self.engine.dispose)
        self.db = sessionmaker(bind=self.engine)()
        self.addCleanup(self.db.close)
        for role in ("player", "agent", "admin"):
            self.db.add(Permission(role=role, action="player.casino", allowed=True))
        self.db.add_all([Wallet(user_id=501, balance=Decimal("100.2500"), currency="ETB"), Wallet(user_id=502, balance=Decimal("2500.0000"), currency="ETB")])
        self.db.commit()
        self.user = SimpleNamespace(id=501, role="player", tier="player")
        self.app = FastAPI()
        self.app.include_router(slotegrator_routes.router)
        self.app.dependency_overrides[get_db] = lambda: self.db
        self.app.dependency_overrides[current_user] = lambda: self.user
        self.client = TestClient(self.app)
        self.addCleanup(self.client.close)

    def test_catalog_requires_auth_and_rejects_agent_tokens(self):
        del self.app.dependency_overrides[self.current_user]
        self.assertEqual(self.client.get("/api/v1/slotegrator/status").status_code, 401)
        self.app.dependency_overrides[self.current_user] = lambda: self.user
        self.user.role = "agent"
        self.assertEqual(self.client.get("/api/v1/slotegrator/games").status_code, 403)
        self.user.role = "admin"
        self.assertEqual(self.client.get("/api/v1/slotegrator/status").status_code, 200)

    def test_only_superadmin_can_start_background_import(self):
        with patch.object(self.routes.service, "start_sync", return_value=True) as start:
            self.assertEqual(self.client.post("/api/v1/slotegrator/sync").status_code, 403)
            self.user.role, self.user.tier = "admin", "financial"
            self.assertEqual(self.client.post("/api/v1/slotegrator/sync").status_code, 403)
            start.assert_not_called()
            self.user.tier = "superadmin"
            self.assertEqual(self.client.post("/api/v1/slotegrator/sync").status_code, 202)
            start.assert_called_once()

    def test_etb_and_demo_leave_wallet_balances_unchanged(self):
        before = [(row.user_id, row.currency, row.balance) for row in self.db.query(self.Wallet).order_by(self.Wallet.id)]
        with patch("app.core.slotegrator.httpx.Client") as provider:
            response = self.client.post("/api/v1/slotegrator/launch-etb", json={"game_uuid": "game-1"})
            self.assertEqual(response.status_code, 503)
            self.assertIn("API_PENDING", response.json()["detail"])
            provider.assert_not_called()
        with patch.object(self.routes.service, "launch_demo", return_value={"url": "https://launch.example/demo"}) as launch:
            response = self.client.post("/api/v1/slotegrator/launch-demo", json={"game_uuid": "game-1", "device": "mobile", "language": "en"})
            self.assertEqual(response.status_code, 200)
            launch.assert_called_once_with("game-1", "mobile", "en")
        self.db.expire_all()
        after = [(row.user_id, row.currency, row.balance) for row in self.db.query(self.Wallet).order_by(self.Wallet.id)]
        self.assertEqual(after, before)

    def test_demo_launch_rejects_cross_portal_and_client_financial_parameters(self):
        with patch.object(self.routes.service, "launch_demo") as launch:
            self.user.role, self.user.tier = "admin", "superadmin"
            response = self.client.post("/api/v1/slotegrator/launch-demo", json={"game_uuid": "game-1"})
            self.assertEqual(response.status_code, 403)
            self.user.role, self.user.tier = "player", "player"
            for extra in ({"currency": "ETB"}, {"return_url": "https://attacker.example"}, {"device": "console"}):
                response = self.client.post("/api/v1/slotegrator/launch-demo", json={"game_uuid": "game-1", **extra})
                self.assertEqual(response.status_code, 422)
            launch.assert_not_called()

    def test_player_casino_permission_is_checked_before_demo_launch(self):
        from app.core.models import Permission
        permission = self.db.query(Permission).filter_by(role="player", action="player.casino").one()
        permission.allowed = False
        self.db.commit()
        with patch.object(self.routes.service, "launch_demo") as launch:
            response = self.client.post("/api/v1/slotegrator/launch-demo", json={"game_uuid": "game-1"})
            self.assertEqual(response.status_code, 403)
            launch.assert_not_called()
