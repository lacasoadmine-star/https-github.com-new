"""Authenticated cached demo browsing and operator-managed synchronization."""

from typing import Literal
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field

from app.core.models import User
from app.core.security import current_user, require_permission
from app.core.slotegrator import service

router = APIRouter(prefix="/api/v1/slotegrator", tags=["slotegrator-demo"])
DEMO_PERMISSION = require_permission("player.casino")


def catalog_user(user: User = Depends(current_user)) -> User:
    if user.role not in {"player", "admin"}:
        raise HTTPException(status_code=403, detail="Player or admin access required.")
    return user


def sync_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin" or user.tier != "superadmin":
        raise HTTPException(status_code=403, detail="Superadmin access required.")
    return user


def demo_player(user: User = Depends(DEMO_PERMISSION)) -> User:
    if user.role != "player":
        raise HTTPException(status_code=403, detail="Player access required.")
    return user


class DemoLaunchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    game_uuid: str = Field(min_length=1, max_length=200)
    device: Literal["desktop", "mobile"] = "desktop"
    language: str = Field(default="en", pattern=r"^[a-z]{2}$")


@router.get("/status")
def status(_user: User = Depends(catalog_user)):
    return service.status()


@router.get("/games")
def games(page: int = Query(1, ge=1), per_page: int = Query(24, ge=1, le=100),
          q: str = Query("", max_length=120), provider: str = Query("", max_length=120),
          _user: User = Depends(catalog_user)):
    return service.games(page, per_page, q, provider)


@router.get("/images/{filename}")
def image(filename: str):
    if not re.fullmatch(r"[a-f0-9]{64}\.(png|jpg|gif|webp)", filename):
        raise HTTPException(status_code=404, detail="Image not found.")
    path = service.cache_dir() / "images" / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Image not found.")
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff"})


@router.post("/sync", status_code=202)
def synchronize(_user: User = Depends(sync_admin)):
    service.start_sync()
    return service.status()


@router.post("/launch-demo")
def launch_demo(payload: DemoLaunchIn, _user: User = Depends(demo_player)):
    return service.launch_demo(payload.game_uuid, payload.device, payload.language)


@router.post("/launch-etb")
def launch_etb(_user: User = Depends(demo_player)):
    raise HTTPException(status_code=503, detail="API_PENDING: Play ETB wuxuu sugayaa API-ga. Real-money play is not enabled.")
