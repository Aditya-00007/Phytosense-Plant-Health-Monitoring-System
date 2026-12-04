REGION_SOIL_DEFAULTS = {
    "konkan": {"soil_type": "Lateritic Red", "color_index": 0.45, "sand_percent": 52.0, "moisture": 65.0, "ph": 5.8},
    "marathwada": {"soil_type": "Black Cotton (Regur)", "color_index": 0.12, "sand_percent": 22.0, "moisture": 45.0, "ph": 7.6},
    "vidarbha": {"soil_type": "Black Cotton (Regur)", "color_index": 0.15, "sand_percent": 24.0, "moisture": 46.0, "ph": 7.5},
    "khandesh": {"soil_type": "Medium Black", "color_index": 0.25, "sand_percent": 32.0, "moisture": 48.0, "ph": 7.2},
    "western maharashtra": {"soil_type": "Loamy / Medium Black", "color_index": 0.30, "sand_percent": 38.0, "moisture": 52.0, "ph": 6.8},
}

CITY_TO_REGION = {
    "pune": "western maharashtra", "satara": "western maharashtra",
    "sangli": "western maharashtra", "kolhapur": "western maharashtra",
    "solapur": "western maharashtra", "nashik": "khandesh",
    "jalgaon": "khandesh", "dhule": "khandesh", "mumbai": "konkan",
    "thane": "konkan", "ratnagiri": "konkan", "raigad": "konkan",
    "nagpur": "vidarbha", "amravati": "vidarbha", "akola": "vidarbha",
    "aurangabad": "marathwada", "latur": "marathwada", "nanded": "marathwada",
}


def infer_soil_type(color_index: float, sand_percent: float) -> str:
    if sand_percent >= 65:
        return "Sandy Loam" if color_index >= 0.5 else "Red Sandy"
    if color_index <= 0.22:
        return "Black Cotton (Regur)"
    if color_index <= 0.48:
        return "Red / Lateritic Loam"
    if color_index <= 0.72:
        return "Brown Loamy"
    return "Alluvial / Light Sandy"


def resolve_implicit_soil(location: str = "") -> dict:
    lower = (location or "").lower()
    for city, region in CITY_TO_REGION.items():
        if city in lower:
            return {**REGION_SOIL_DEFAULTS[region], "soil_age_days": 30, "location": location, "is_implicit": True}
    for region, defaults in REGION_SOIL_DEFAULTS.items():
        if region in lower:
            return {**defaults, "soil_age_days": 30, "location": location, "is_implicit": True}
    return {"soil_type": "Loamy", "color_index": 0.35, "sand_percent": 40.0, "moisture": 50.0, "ph": 6.7, "soil_age_days": 30, "location": location, "is_implicit": True}
