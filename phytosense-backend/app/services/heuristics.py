from typing import Optional


def analyze_context(
    disease: str,
    pest: str,
    nutrient: str,
    weather: Optional[dict] = None,
    soil: Optional[dict] = None,
    plant_age: Optional[str] = None,
) -> dict:
    risk_notes: list[str] = []
    irrigation_notes: list[str] = []
    spray_warning: Optional[str] = None

    if weather:
        temp = float(weather.get("temp") or 0)
        humidity = float(weather.get("humidity") or 0)
        rain = float(weather.get("rain_1h") or 0)
        wind = float(weather.get("wind_speed") or 0)
        et0 = float(weather.get("et0") or 0)

        if humidity >= 80 and 18 <= temp <= 30 and disease != "Healthy":
            risk_notes.append(f"High humidity ({humidity:.0f}%) and {temp:.1f}°C accelerate fungal/bacterial spread.")
        if rain >= 2.0 or wind >= 10.0:
            spray_warning = "Delay foliar spraying until rain stops and wind is calm (<10 m/s)."
            risk_notes.append(spray_warning)
        if et0 >= 4.5 or (temp > 32 and humidity < 45):
            irrigation_notes.append(f"High evaporative demand (ET0 {et0:.1f} mm/day): prefer early-morning drip irrigation.")

    if soil:
        moisture = float(soil.get("moisture", 50))
        sand = float(soil.get("sand_percent", 40))
        soil_type = soil.get("soil_type", "Loamy")
        age_days = int(soil.get("soil_age_days", 30))

        if moisture >= 75 and disease in {"Early Blight", "Late Blight", "Gray Mold", "Fusarium Disease (Unspecified)"}:
            risk_notes.append(f"High soil moisture ({moisture:.0f}%) increases root and canopy disease pressure.")
            irrigation_notes.append("Pause irrigation temporarily and ensure bed drainage.")
        elif moisture <= 30:
            risk_notes.append(f"Low soil moisture ({moisture:.0f}%) worsens Blossom End Rot and nutrient uptake.")
            irrigation_notes.append("Increase root-zone drip frequency and apply mulch.")

        if sand >= 60 and nutrient not in {"Healthy", "Nitrogen Toxicity"}:
            risk_notes.append(f"Sandy soil ({sand:.0f}% sand, {soil_type}) leaches nutrients quickly; split fertilizer doses.")
        if age_days >= 90:
            risk_notes.append(f"Soil bed age ({age_days} days) suggests adding organic compost/FYM after harvest.")

        ph_val = soil.get("ph")
        if ph_val is not None:
            ph = float(ph_val)
            if ph < 5.8:
                risk_notes.append(f"Acidic soil (pH {ph:.1f}): increases Blossom End Rot and Fusarium risk; apply lime/dolomite.")
            elif ph > 7.6:
                risk_notes.append(f"Alkaline soil (pH {ph:.1f}): slows micronutrient uptake; apply gypsum/organic matter.")

        compost = str(soil.get("compost_last_used") or "").lower()
        if compost in {"never", "3+ months ago"}:
            risk_notes.append("Organic matter may be low (no recent compost/manure); incorporate FYM or vermicompost.")

    if plant_age:
        if plant_age.lower() == "seedling":
            risk_notes.append("Seedling stage: use gentle doses and protect nursery from whitefly/thrips.")
        elif plant_age.lower() in {"flowering", "fruiting"} and nutrient == "Potassium Deficiency":
            risk_notes.append("Fruiting stage increases potassium demand; prioritize foliar SOP.")

    return {
        "risk_notes": risk_notes,
        "irrigation_notes": irrigation_notes,
        "spray_warning": spray_warning,
    }
