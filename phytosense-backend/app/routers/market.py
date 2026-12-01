import httpx
from fastapi import APIRouter, HTTPException, Query

from app.core.config import MARKET_API_KEY

router = APIRouter(prefix="/market", tags=["market"])
MANDI_URL = "https://mandi-api.onrender.com/v1/prices"


@router.get("/prices")
async def get_market_prices(
    state: str = Query("Maharashtra"),
    commodity: str = Query("Tomato"),
):
    headers = {"x-api-key": MARKET_API_KEY} if MARKET_API_KEY else {}
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            MANDI_URL,
            params={"state": state, "commodity": commodity},
            headers=headers,
        )
    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail=f"Market API error ({resp.status_code})")
    return resp.json()
