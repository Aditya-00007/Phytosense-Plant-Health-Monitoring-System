import math
import logging
import time
from collections import Counter
from datetime import datetime
from typing import Optional

import httpx
from fastapi import HTTPException

from app.core.config import DEFAULT_CITY_ID, WEATHER_API_KEY, WEATHER_CACHE_TTL
from app.core.http_client import get_http_client
from app.schemas.weather import ForecastDay, WeatherAlertItem, WeatherResponse

INDIAN_WEATHER_URL = "https://weather.indianapi.in/india/weather_by_id"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
_CACHE: dict[str, tuple[float, dict]] = {}
logger = logging.getLogger(__name__)

# Verified IMD station IDs + lat/lon fallback for Open-Meteo.
CITY_IDS = {
    "nashik": "42921",
    "nasik": "42921",
    "pune": "43063",
    "mumbai": "43003",
    "nagpur": "42867",
    "aurangabad": "43014",
    "solapur": "43117",
    "kolhapur": "43157",
    "delhi": "42182",
    "bangalore": "43295",
    "bengaluru": "43295",
}

CITY_COORDS = {
    "nashik": (19.9975, 73.7898, "Nashik"),
    "nasik": (19.9975, 73.7898, "Nashik"),
    "pune": (18.5204, 73.8567, "Pune"),
    "mumbai": (19.0760, 72.8777, "Mumbai"),
    "nagpur": (21.1458, 79.0882, "Nagpur"),
    "aurangabad": (19.8762, 75.3433, "Aurangabad"),
    "solapur": (17.6599, 75.9064, "Solapur"),
    "kolhapur": (16.7050, 74.2433, "Kolhapur"),
}


def resolve_city_id(location: Optional[str]) -> str:
    if not location:
        return DEFAULT_CITY_ID
    stripped = location.strip()
    if stripped.isdigit():
        return stripped
    lower = stripped.lower()
    for city, cid in CITY_IDS.items():
        if city in lower:
            return cid
    return DEFAULT_CITY_ID


def resolve_coords(location: Optional[str], lat: Optional[float], lon: Optional[float]) -> tuple[float, float, str]:
    if lat is not None and lon is not None:
        return lat, lon, location or "Local"
    lower = (location or "").lower()
    for city, (clat, clon, cname) in CITY_COORDS.items():
        if city in lower:
            return clat, clon, cname
    return 18.5204, 73.8567, location or "Pune"


def _get_cached(key: str) -> Optional[dict]:
    entry = _CACHE.get(key)
    if entry and (time.time() - entry[0]) < WEATHER_CACHE_TTL:
        return entry[1]
    return None


async def _fetch_open_meteo(lat: float, lon: float, name: str) -> dict:
    key = f"meteo:{lat:.2f},{lon:.2f}"
    cached = _get_cached(key)
    if cached is not None:
        return cached
    started = time.perf_counter()
    client = get_http_client()
    resp = await client.get(
        OPEN_METEO_URL,
        timeout=5.0,
        params={
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,apparent_temperature,rain,cloud_cover,wind_speed_10m,wind_direction_10m",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max",
            "forecast_days": 5,
            "timezone": "auto",
        },
    )
    resp.raise_for_status()
    data = resp.json()
    data["_location_name"] = name
    _CACHE[key] = (time.time(), data)
    logger.info("weather_provider=open_meteo duration_ms=%.0f", (time.perf_counter() - started) * 1000)
    return data


async def _fetch_weather_raw(location: Optional[str], lat: Optional[float], lon: Optional[float], city_id: Optional[str]) -> dict:
    cid = city_id or resolve_city_id(location)
    key = f"indianapi:{cid}"
    cached = _get_cached(key)
    if cached is not None:
        return cached

    if WEATHER_API_KEY:
        started = time.perf_counter()
        try:
            # Don't spend most of a scan waiting on the primary provider before fallback.
            client = get_http_client()
            resp = await client.get(
                INDIAN_WEATHER_URL,
                timeout=3.0,
                params={"city_id": cid},
                headers={"x-api-key": WEATHER_API_KEY},
            )
            if resp.status_code == 200:
                data = resp.json()
                _CACHE[key] = (time.time(), data)
                logger.info("weather_provider=indianapi duration_ms=%.0f", (time.perf_counter() - started) * 1000)
                return data
        except Exception:
            logger.info("weather_provider=indianapi failed duration_ms=%.0f; using fallback", (time.perf_counter() - started) * 1000)

    rlat, rlon, rname = resolve_coords(location, lat, lon)
    try:
        data = await _fetch_open_meteo(rlat, rlon, rname)
        _CACHE[key] = (time.time(), data)
        return data
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Weather service unavailable: {exc}") from exc


def _wind_direction(deg: Optional[float]) -> str:
    if deg is None:
        return "Unknown"
    dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    return dirs[round(deg / 22.5) % 16]


def _estimate_uv(clouds: int, dt_ts: int) -> tuple[int, str]:
    dt = datetime.fromtimestamp(dt_ts) if dt_ts else datetime.now()
    base_map = {1: 3, 2: 4, 3: 6, 4: 8, 5: 9, 6: 10, 7: 9, 8: 8, 9: 6, 10: 4, 11: 3, 12: 2}
    base = base_map.get(dt.month, 5)
    time_factor = max(0.1, 1 - abs(12 - dt.hour) / 12)
    uv = round(max(0, min(12, base * time_factor * (1 - (clouds / 100) * 0.7))))
    risk = "Low" if uv < 3 else "Moderate" if uv < 6 else "High" if uv < 8 else "Very High" if uv < 11 else "Extreme"
    return uv, risk


def _estimate_solar(clouds: int, dt_ts: int) -> int:
    dt = datetime.fromtimestamp(dt_ts) if dt_ts else datetime.now()
    max_map = {1: 500, 2: 600, 3: 700, 4: 800, 5: 900, 6: 1000, 7: 950, 8: 850, 9: 750, 10: 650, 11: 550, 12: 450}
    max_rad = max_map.get(dt.month, 700)
    time_factor = max(0.05, 1 - abs(12 - dt.hour) / 12)
    return round(max(0, min(1200, max_rad * time_factor * (1 - (clouds / 100) * 0.8))))


def _calculate_et0(temp: float, humidity: int, wind_speed: float, solar_rad: int) -> float:
    solar_mj = solar_rad * 0.0864
    es = 0.6108 * math.exp((17.27 * temp) / (temp + 237.3)) if temp > -200 else 1.0
    ea = es * (humidity / 100.0)
    delta = (4098 * es) / ((temp + 237.3) ** 2)
    gamma = 0.665e-3 * 101.3
    num = (0.408 * delta * solar_mj) + (gamma * (900 / (temp + 273)) * wind_speed * (es - ea))
    den = delta + (gamma * (1 + 0.34 * wind_speed))
    return max(0.0, round(num / den, 1)) if den else 0.0


def _num(val, default=0.0) -> float:
    if isinstance(val, dict):
        for k in ("value", "max", "min", "evening", "morning"):
            if k in val and val[k] is not None:
                return _num(val[k], default)
        return float(default)
    try:
        return float(val) if val is not None else float(default)
    except (TypeError, ValueError):
        return float(default)


def build_weather_response(raw: dict) -> WeatherResponse:
    if "current" in raw and "temperature_2m" in raw["current"]:
        cur = raw["current"]
        temp = _num(cur.get("temperature_2m"), 26.0)
        feels_like = _num(cur.get("apparent_temperature"), temp)
        humidity = int(_num(cur.get("relative_humidity_2m"), 55))
        pressure = 1012
        wind_speed = round(_num(cur.get("wind_speed_10m"), 2.0) / 3.6, 1)
        wind_dir = _wind_direction(cur.get("wind_direction_10m"))
        clouds = int(_num(cur.get("cloud_cover"), 20))
        rain_1h = _num(cur.get("rain"), 0.0)
        condition = "Rainy" if rain_1h > 0.5 else "Cloudy" if clouds > 60 else "Partly cloudy" if clouds > 25 else "Clear"
        icon = None
        loc_name = str(raw.get("_location_name", "Local"))
        dt_ts = 0
    elif isinstance(raw.get("weather"), list):
        w0 = raw["weather"][0] if raw["weather"] else {}
        main = raw.get("main", {})
        wind = raw.get("wind", {})
        temp = _num(main.get("temp"), 26.0)
        feels_like = _num(main.get("feels_like"), temp)
        humidity = int(_num(main.get("humidity"), 55))
        pressure = int(_num(main.get("pressure"), 1010))
        wind_speed = _num(wind.get("speed"), 2.0)
        wind_dir = _wind_direction(wind.get("deg"))
        clouds = int(_num(raw.get("clouds", {}).get("all"), 20))
        rain_1h = _num(raw.get("rain", {}).get("1h"), 0.0)
        condition = str(w0.get("description", "Clear")).capitalize()
        icon = w0.get("icon")
        loc_name = str(raw.get("name", ""))
        dt_ts = int(_num(raw.get("dt"), 0))
    else:
        weather_block = raw.get("weather", {})
        cur = weather_block.get("current", raw.get("current", raw))
        temp = _num(cur.get("temperature", cur.get("temp")), 26.0)
        feels_like = _num(cur.get("feels_like"), temp)
        humidity = int(_num(cur.get("humidity", cur.get("relative_humidity")), 55))
        pressure = int(_num(cur.get("pressure"), 1010))
        wind_speed = _num(cur.get("wind_speed"), 2.5)
        wind_dir = str(cur.get("wind_direction", "Unknown"))
        clouds = int(_num(cur.get("cloud_cover"), 20))
        rain_1h = _num(cur.get("rainfall", cur.get("rain")), 0.0)
        condition = str(cur.get("description", cur.get("condition", "Clear" if rain_1h == 0 else "Rain"))).capitalize()
        icon = cur.get("icon")
        loc_name = str(raw.get("city", raw.get("city_name", "Nashik")))
        dt_ts = int(_num(cur.get("dt"), 0))

    uv, uv_risk = _estimate_uv(clouds, dt_ts)
    solar = _estimate_solar(clouds, dt_ts)
    et0 = _calculate_et0(temp, humidity, wind_speed, solar)

    tomato_advice: list[str] = []
    if temp > 30:
        tomato_advice.append(f"Temp {temp:.1f}°C exceeds optimal Tomato range (21-28°C): increase morning/evening drip irrigation and apply mulch.")
    elif temp < 15:
        tomato_advice.append(f"Cool temp ({temp:.1f}°C < 15°C): reduce evening irrigation and protect seedlings.")
    if humidity > 80:
        tomato_advice.append(f"High humidity ({humidity}%): avoid overhead watering and scout for Early/Late Blight.")
    elif humidity < 45:
        tomato_advice.append(f"Low humidity ({humidity}%): keep even drip moisture to prevent Blossom End Rot.")
    if rain_1h > 2:
        tomato_advice.append("Rainfall detected: pause irrigation and delay foliar sprays until leaves dry.")
    if not tomato_advice:
        tomato_advice.append("Today's weather is within optimal Tomato range (21-28°C): continue normal root-zone irrigation.")

    return WeatherResponse(
        temp=round(temp, 1),
        feels_like=round(feels_like, 1),
        condition=condition,
        humidity=humidity,
        pressure=pressure,
        wind_speed=round(wind_speed, 1),
        wind_dir=wind_dir,
        rain_1h=rain_1h,
        clouds=clouds,
        icon=icon,
        location_name=loc_name,
        uv_index=uv,
        uv_risk=uv_risk,
        solar_radiation=solar,
        et0=et0,
        tomato_advice=tomato_advice,
    )


def build_alerts(raw: dict) -> list[WeatherAlertItem]:
    w = build_weather_response(raw)
    alerts: list[WeatherAlertItem] = []

    if w.temp > 38:
        alerts.append(WeatherAlertItem(
            id="heat-extreme",
            title="Extreme Heat Warning",
            message="High temperatures may cause heat stress in crops.",
            severity="danger",
            recommendations=["Increase irrigation frequency", "Provide shade for nurseries", "Avoid midday spraying"],
        ))
    elif w.temp > 32:
        alerts.append(WeatherAlertItem(
            id="heat-high",
            title="High Temperature Alert",
            message="Elevated temperatures increase crop evaporation.",
            severity="warning",
            recommendations=["Adjust irrigation schedule", "Apply mulch to retain soil moisture"],
        ))
    elif w.temp < 5:
        alerts.append(WeatherAlertItem(
            id="cold-alert",
            title="Cold Temperature Alert",
            message="Cold conditions may slow plant growth.",
            severity="warning",
            recommendations=["Protect sensitive seedlings overnight"],
        ))

    if w.humidity is not None:
        if w.humidity > 85:
            alerts.append(WeatherAlertItem(
                id="humidity-high",
                title="High Humidity Alert",
                message="High humidity increases fungal disease risk.",
                severity="warning",
                recommendations=["Scout for blight/mildew", "Avoid overhead irrigation"],
            ))
        elif w.humidity < 30:
            alerts.append(WeatherAlertItem(
                id="humidity-low",
                title="Low Humidity Alert",
                message="Dry air increases water loss through transpiration.",
                severity="warning",
                recommendations=["Increase drip frequency", "Use mulch"],
            ))

    if w.rain_1h > 10:
        alerts.append(WeatherAlertItem(
            id="rain-heavy",
            title="Heavy Rainfall Warning",
            message="Heavy rain may cause waterlogging and nutrient leaching.",
            severity="danger",
            recommendations=["Clear field drainage channels", "Postpone spraying"],
        ))
    elif w.rain_1h > 2:
        alerts.append(WeatherAlertItem(
            id="rain-moderate",
            title="Rainfall Alert",
            message="Rain may wash off foliar sprays.",
            severity="warning",
            recommendations=["Delay foliar spraying until foliage dries"],
        ))

    if w.wind_speed > 10:
        alerts.append(WeatherAlertItem(
            id="wind-high",
            title="Windy Conditions",
            message="Strong winds cause spray drift.",
            severity="warning",
            recommendations=["Avoid spraying pesticides in windy hours"],
        ))

    return alerts


def build_forecast(raw: dict) -> list[ForecastDay]:
    if "daily" in raw and isinstance(raw["daily"].get("time"), list):
        daily = raw["daily"]
        out: list[ForecastDay] = []
        for i, day_str in enumerate(daily["time"][:5]):
            dt = datetime.strptime(day_str, "%Y-%m-%d")
            min_t = _num(daily["temperature_2m_min"][i], 20.0)
            max_t = _num(daily["temperature_2m_max"][i], 30.0)
            rain = _num(daily["precipitation_sum"][i], 0.0)
            wind = round(_num(daily["wind_speed_10m_max"][i], 8.0) / 3.6, 1)
            advice = ["Good conditions for routine Tomato field operations"]
            if max_t > 32:
                advice = ["High heat: increase morning/evening drip irrigation"]
            elif rain > 5:
                advice = ["Rain expected: check drainage and postpone spraying"]
            out.append(ForecastDay(
                day=day_str, day_name=dt.strftime("%A"),
                min_temp=round(min_t, 1), max_temp=round(max_t, 1),
                avg_humidity=55, total_rain=round(rain, 1), avg_wind_speed=wind,
                weather_description="Rainy" if rain > 2 else "Clear", weather_icon=None, advice=advice,
            ))
        return out

    if isinstance(raw.get("list"), list):
        days: dict[str, list[dict]] = {}
        for entry in raw["list"]:
            day_key = datetime.fromtimestamp(entry["dt"]).strftime("%Y-%m-%d")
            days.setdefault(day_key, []).append(entry)
        result: list[ForecastDay] = []
        for day_key, entries in list(days.items())[:5]:
            dt = datetime.strptime(day_key, "%Y-%m-%d")
            descs = [e["weather"][0]["description"] for e in entries if e.get("weather")]
            icons = [e["weather"][0]["icon"] for e in entries if e.get("weather")]
            common_desc = Counter(descs).most_common(1)[0][0] if descs else "Clear"
            common_icon = next((ic for d, ic in zip(descs, icons) if d == common_desc), icons[0] if icons else None)
            min_t = min(e["main"]["temp_min"] for e in entries)
            max_t = max(e["main"]["temp_max"] for e in entries)
            avg_hum = round(sum(e["main"]["humidity"] for e in entries) / len(entries))
            total_rain = round(sum(e.get("rain", {}).get("3h", 0) for e in entries), 1)
            avg_wind = round(sum(e.get("wind", {}).get("speed", 0) for e in entries) / len(entries), 1)
            advice = ["Good conditions for routine field operations"]
            if max_t > 35:
                advice = ["Increase irrigation frequency and avoid midday fieldwork"]
            elif total_rain > 5:
                advice = ["Check drainage channels and postpone spraying"]
            result.append(ForecastDay(
                day=day_key, day_name=dt.strftime("%A"),
                min_temp=round(min_t, 1), max_temp=round(max_t, 1),
                avg_humidity=avg_hum, total_rain=total_rain, avg_wind_speed=avg_wind,
                weather_description=common_desc.capitalize(), weather_icon=common_icon, advice=advice,
            ))
        return result

    forecast_items = raw.get("weather", {}).get("forecast") or raw.get("forecast") or []
    out: list[ForecastDay] = []
    for item in forecast_items[:5]:
        day_str = str(item.get("date", ""))
        min_t = _num(item.get("min_temp"), 20.0)
        max_t = _num(item.get("max_temp"), 30.0)
        desc = str(item.get("description", item.get("condition", "Clear"))).capitalize()
        out.append(ForecastDay(
            day=day_str, day_name=str(item.get("day", day_str)),
            min_temp=round(min_t, 1), max_temp=round(max_t, 1),
            avg_humidity=int(_num(item.get("humidity"), 55)),
            total_rain=_num(item.get("rain"), 0.0), avg_wind_speed=_num(item.get("wind_speed"), 2.5),
            weather_description=desc, weather_icon=None,
            advice=["Good conditions for routine field operations"] if max_t <= 35 else ["Increase irrigation frequency"],
        ))
    return out


async def get_current_weather(location: Optional[str] = None, lat: Optional[float] = None, lon: Optional[float] = None, city_id: Optional[str] = None) -> WeatherResponse:
    raw = await _fetch_weather_raw(location, lat, lon, city_id)
    return build_weather_response(raw)


async def get_weather_alerts(location: Optional[str] = None, lat: Optional[float] = None, lon: Optional[float] = None, city_id: Optional[str] = None) -> list[WeatherAlertItem]:
    raw = await _fetch_weather_raw(location, lat, lon, city_id)
    return build_alerts(raw)


async def get_forecast(location: Optional[str] = None, lat: Optional[float] = None, lon: Optional[float] = None, city_id: Optional[str] = None) -> list[ForecastDay]:
    raw = await _fetch_weather_raw(location, lat, lon, city_id)
    if "daily" not in raw and not isinstance(raw.get("list"), list) and not raw.get("weather", {}).get("forecast"):
        rlat, rlon, rname = resolve_coords(location, lat, lon)
        try:
            raw = await _fetch_open_meteo(rlat, rlon, rname)
        except Exception:
            pass
    return build_forecast(raw)
