"""The Dungeon: drills and their runs (services/dungeon.py)."""

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from backend.db.base import get_session
from backend.services import dungeon

router = APIRouter(prefix="/dungeon", tags=["dungeon"])


async def _do(call):
    try:
        return await call
    except dungeon.NotFound as e:
        raise HTTPException(404, str(e)) from None
    except dungeon.InvalidDungeon as e:
        raise HTTPException(422, str(e)) from None


@router.get("")
async def get_dungeon(session: AsyncSession = Depends(get_session)):
    return await dungeon.read(session)


@router.post("/drills")
async def create_drill(fields: dict[str, Any]):
    return await _do(dungeon.create_drill(fields))


@router.patch("/drills/{drill_id}")
async def update_drill(drill_id: uuid.UUID, changes: dict[str, Any]):
    return await _do(dungeon.update_drill(drill_id, changes))


@router.delete("/drills/{drill_id}")
async def delete_drill(drill_id: uuid.UUID):
    return await _do(dungeon.delete_drill(drill_id))


@router.post("/runs")
async def log_run(fields: dict[str, Any]):
    return await _do(dungeon.log_run(fields))


@router.patch("/runs/{run_id}")
async def update_run(run_id: uuid.UUID, changes: dict[str, Any]):
    return await _do(dungeon.update_run(run_id, changes))


@router.delete("/runs/{run_id}")
async def delete_run(run_id: uuid.UUID):
    return await _do(dungeon.delete_run(run_id))
