import asyncio
import json
from typing import Optional

from app.core.config import GROQ_API_KEY
from app.core.http_client import get_http_client
from app.data.tomato_kb import DISEASE_KB, NUTRIENT_KB, PEST_KB

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_TEXT_MODEL = "openai/gpt-oss-20b"

LANGUAGE_PROMPTS = {
    "en": "Respond in clear, simple English.",
    "hi": "Respond in clear, simple Hindi (Devanagari script) keeping chemical/fertilizer product names readable.",
    "mr": "Respond in clear, simple Marathi (Devanagari script) keeping chemical/fertilizer product names readable.",
    "hinglish": "Respond in Hinglish (conversational Hindi written in English/Latin letters with clear English farming terms, e.g., 'Aapke tomato plant me...').",
    "mr-hi-en": "Respond in natural mixed Marathi + Hindi + English (regional Maharashtra farmer style in Latin or Devanagari+English terms, easy for farmers to understand, keeping exact product/fertilizer names in English).",
    "gu": "ગુજરાતીમાં સરળ અને ટૂંકા શબ્દોમાં જવાબ આપો. ખેડૂતોને સમજાય તેવી ભાષા વાપરો.",
    "bn": "সহজ, ছোট বাক্যে বাংলায় উত্তর দিন, যেন কৃষক সহজে বুঝতে পারেন।",
}

HEALTHY_HEAD_TEXT = {
    "en": {
        "disease": "No fungal, bacterial, or viral disease spots detected on this leaf.",
        "pest": "No insect holes, mines, webbing, or sap-sucking pest damage detected.",
        "nutrient": "Leaf colour looks balanced with no clear nutrient deficiency or excess.",
    },
    "hi": {
        "disease": "इस पत्ते पर कोई रोग या धब्बा नहीं दिखा है। पौधा रोग से सुरक्षित है।",
        "pest": "पत्ते पर कीट, छेद या मकड़ी के जाले जैसा नुकसान नहीं दिखा है।",
        "nutrient": "पत्ते का रंग ठीक दिख रहा है, पोषक तत्व की साफ कमी नहीं है।",
    },
    "mr": {
        "disease": "या पानावर कोणताही रोग किंवा डाग दिसलेला नाही. पीक रोगापासून सुरक्षित दिसते.",
        "pest": "पानावर कीड, छिद्रे किंवा जाळी असे नुकसान दिसलेले नाही.",
        "nutrient": "पानाचा रंग संतुलित दिसत आहे, अन्नद्रव्यांची स्पष्ट कमतरता नाही.",
    },
    "hinglish": {
        "disease": "Is patte par koi bimari ya daag nahi dikha hai. Plant disease se safe lag raha hai.",
        "pest": "Patte par keede, ched ya jaale jaisa koi nuksaan nahi dikha hai.",
        "nutrient": "Patte ka rang balanced hai, khaad ki koi saaf kami nahi dikh rahi.",
    },
    "mr-hi-en": {
        "disease": "Ya panavar kontahi rog kiwa daag disat nahi. Plant disease se safe aahe.",
        "pest": "Panavar keede, ched ya damage nahi dikh raha hai.",
        "nutrient": "Panacha rang balanced aahe, nutrient kami clearly disat nahi.",
    },
    "gu": {
        "disease": "આ પાન પર કોઈ રોગ કે ડાઘ દેખાયા નથી.",
        "pest": "પાન પર જીવાત કે કાણાં જેવું નુકસાન દેખાયું નથી.",
        "nutrient": "પાનનો રંગ સંતુલિત દેખાય છે, પોષક તત્વોની ખાસ અછત નથી.",
    },
    "bn": {
        "disease": "এই পাতায় কোনো রোগ বা দাগ দেখা যায়নি।",
        "pest": "পাতায় পোকা বা ছিদ্রের কোনো ক্ষতি দেখা যায়নি।",
        "nutrient": "পাতার রং ঠিক আছে, সারের বড় কোনো ঘাটতি দেখা যাচ্ছে না।",
    },
}


def _dedupe(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        clean = item.strip()
        if clean and clean not in seen:
            seen.add(clean)
            out.append(clean)
    return out


def retrieve_plant_kb(disease: str, pest: str, nutrient: str) -> dict:
    d_info = DISEASE_KB.get(disease, DISEASE_KB["Leaf Blight (Unspecified)"])
    p_info = PEST_KB.get(pest, PEST_KB["Healthy"])
    n_info = NUTRIENT_KB.get(nutrient, NUTRIENT_KB["Healthy"])

    causes: list[str] = []
    symptoms: list[str] = []
    treatment: list[str] = []
    prevention: list[str] = []
    irrigation: list[str] = []
    fertilizers: list[str] = []

    active_heads = []
    if disease != "Healthy":
        active_heads.append(d_info)
    if pest != "Healthy":
        active_heads.append(p_info)
    if nutrient != "Healthy":
        active_heads.append(n_info)

    if not active_heads:
        active_heads = [d_info]

    for info in active_heads:
        if info.get("cause"):
            causes.append(info["cause"])
        symptoms.extend(info.get("symptoms", []))
        treatment.extend(info.get("treatment", []))
        prevention.extend(info.get("prevention", []))
        irrigation.extend(info.get("irrigation", []))
        fertilizers.extend(info.get("fertilizers", []))

    # Only compact fertilizer names (avoiding over-detailed fertilizer descriptions).
    if not fertilizers:
        fertilizers = list(d_info.get("fertilizers", []))

    return {
        "disease_facts": d_info,
        "pest_facts": p_info,
        "nutrient_facts": n_info,
        "display_disease": d_info.get("display_name", disease),
        "display_pest": p_info.get("display_name", pest),
        "display_nutrient": n_info.get("display_name", nutrient),
        "cause": causes[0] if causes else d_info.get("cause", ""),
        "causes": _dedupe(causes),
        "symptoms": _dedupe(symptoms),
        "treatment": _dedupe(treatment),
        "prevention": _dedupe(prevention),
        "irrigation": _dedupe(irrigation or list(d_info.get("irrigation", []))),
        "fertilizers": _dedupe(fertilizers),
    }


def _fallback_summary(crop: str, kb: dict, heuristics: dict, context: dict, primary_head: str) -> str:
    weather = context.get("weather") or {}
    soil = context.get("soil") or {}
    photo = context.get("image_focus") or {}
    weather_line = (
        f"Weather here is {weather.get('condition') or 'not recorded'} at {weather.get('temp')}°C"
        + (f", with {weather['humidity']}% humidity." if weather.get("humidity") is not None else ".")
        if weather else "Weather details were not available for this scan."
    )
    soil_moisture = f"{soil['moisture']}%" if soil.get("moisture") is not None else "unknown"
    soil_line = (
        f"Soil details: {soil.get('soil_type') or 'type unknown'}, pH {soil.get('ph') if soil.get('ph') is not None else 'unknown'}, moisture {soil_moisture}."
        + (" These are regional estimates." if soil.get("source") == "regional estimate" else " These are the field details provided.")
        if soil else "Soil details were not available, so no soil condition was assumed."
    )
    signs = ", ".join(kb.get("symptoms", [])[:2]) or "No clear warning sign was found."
    primary_name = kb.get(f"display_{primary_head}", "a possible plant issue")
    first_action = (kb.get("treatment") or ["Check the plant again in good daylight."])[0]
    prevention = (kb.get("prevention") or ["Keep checking the plant regularly."])[0]
    irrigation = (kb.get("irrigation") or ["Water the soil steadily; avoid waterlogging."])[0]
    fertilizer = ", ".join(kb.get("fertilizers", [])[:2]) or "Do not add fertilizer until a need is confirmed."
    lines = [
        f"The photo mainly shows {photo.get('major_part') or 'a tomato plant part'}; the {crop} scan's main finding is {primary_name}.",
        f"Look for these signs: {signs}",
        "A photo can be mistaken; compare these signs on the plant before using any treatment.",
        weather_line,
        soil_line,
        f"First, {first_action}",
        f"To help prevent more damage, {prevention}",
        f"For water, {irrigation}",
        f"Use fertilizer only if needed for this finding: {fertilizer}",
    ]
    if heuristics.get("risk_notes"):
        lines.insert(5, f"For this weather and soil, {heuristics['risk_notes'][0]}")
        lines = lines[:10]
    return "\n".join(lines)


async def _ask_groq_json(prompt: str, max_tokens: int = 240, timeout: float = 5.5) -> Optional[dict]:
    if not GROQ_API_KEY:
        return None
    try:
        client = get_http_client()
        resp = await client.post(
            GROQ_URL,
            timeout=timeout,
            headers={"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"},
            json={
                "model": GROQ_TEXT_MODEL,
                "messages": [
                    {
                        "role": "system",
                        "content": "You are PhytoSense, a practical Indian agronomist. Explain plainly to a farmer. Never invent chemicals or dosages outside the provided JSON.",
                    },
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.2,
                "max_completion_tokens": max_tokens,
                "response_format": {"type": "json_object"},
            },
        )
        if resp.status_code != 200:
            return None
        parsed = json.loads(resp.json()["choices"][0]["message"]["content"])
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


async def _explain_single_head(head_name: str, label: str, confidence: float, facts: dict, lang_key: str, fallback_text: str) -> str:
    payload = {
        "category": head_name,
        "detected": label,
        "why_it_happens": facts.get("cause", ""),
        "signs": facts.get("symptoms", [])[:3],
        "actions": facts.get("treatment", [])[:3],
        "fertilizers": facts.get("fertilizers", [])[:3],
    }
    prompt = (
        f"{LANGUAGE_PROMPTS[lang_key]}\n"
        'Return strict JSON {"explanation": "..."}. '
        "In 2-3 short, very simple sentences for a farmer (no heavy scientific words, no dosage numbers), "
        "explain what this problem is, why it happens, and what to do first using ONLY the JSON below.\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )
    res = await _ask_groq_json(prompt, max_tokens=220, timeout=5.5)
    text = str((res or {}).get("explanation") or "").strip()
    return text or fallback_text


async def _explain_overall_summary(
    crop: str,
    disease: str,
    disease_conf: float,
    pest: str,
    pest_conf: float,
    nutrient: str,
    nutrient_conf: float,
    kb: dict,
    heuristics: dict,
    lang_key: str,
    fallback_summary: str,
    primary_head: str,
    context: dict,
) -> str:
    payload = {
        "crop": crop,
        "primary_head": primary_head,
        "disease": {"label": kb["display_disease"], "active": disease != "Healthy"},
        "pest": {"label": kb["display_pest"], "active": pest != "Healthy"},
        "nutrient": {"label": kb["display_nutrient"], "active": nutrient != "Healthy"},
        "top_actions": kb["treatment"][:3],
        "fertilizers_names_only": kb["fertilizers"][:3],
        "context_risks": heuristics.get("risk_notes", [])[:2],
        "irrigation": kb["irrigation"][:2],
        "current_weather": context.get("weather"),
        "soil_details_and_source": context.get("soil"),
        "photo_focus": context.get("image_focus"),
    }
    prompt = (
        f"{LANGUAGE_PROMPTS[lang_key]}\n"
        'Return strict JSON {"summary": "..."}. '
        "Write 8 to 10 short lines, separated by newline characters. Speak respectfully to an adult farmer using very basic words, like explaining to a small child. "
        "Use the requested language. Start with the detected photo focus and primary_head finding, explain visible signs in everyday words, what may cause them, the first safe action, prevention, and watering. "
        "Use weather and soil values only when present. Say clearly when soil values are regional estimates or unavailable; never call estimates measured facts. "
        "Do not use heavy technical words, invent pesticide doses, or compare separate model scores. Mention fertilizer only from the provided names and say to confirm need before applying. "
        "Use ONLY the facts below and keep product names exact.\n"
        f"{json.dumps(payload, ensure_ascii=False)}"
    )
    res = await _ask_groq_json(prompt, max_tokens=480, timeout=9.0)
    text = str((res or {}).get("summary") or "").strip()
    line_count = len([line for line in text.splitlines() if line.strip()])
    return text if 8 <= line_count <= 10 else fallback_summary


async def generate_explainable_advisory(
    crop: str,
    disease: str,
    disease_conf: float,
    pest: str,
    pest_conf: float,
    nutrient: str,
    nutrient_conf: float,
    kb: dict,
    heuristics: dict,
    language: str = "en",
    primary_head: str = "disease",
    context: Optional[dict] = None,
) -> dict:
    context = context or {}
    lang_key = language if language in LANGUAGE_PROMPTS else "en"
    healthy_texts = HEALTHY_HEAD_TEXT.get(lang_key, HEALTHY_HEAD_TEXT["en"])
    fallback_by_language = {
        "en": {
            "summary": _fallback_summary(crop, kb, heuristics, context, primary_head),
            "disease": healthy_texts["disease"] if disease == "Healthy" else f"{kb['display_disease']}: {kb['disease_facts'].get('cause', '')}. Follow safe field removal and suggested steps.",
            "pest": healthy_texts["pest"] if pest == "Healthy" else f"{kb['display_pest']}: {kb['pest_facts'].get('cause', '')}. Check leaf undersides and apply traps/control.",
            "nutrient": healthy_texts["nutrient"] if nutrient == "Healthy" else f"{kb['display_nutrient']}: {kb['nutrient_facts'].get('cause', '')}. Confirm soil moisture/pH before fertilizing.",
        },
        "hi": {
            "summary": f"टमाटर जांच: रोग={kb['display_disease']}, कीट={kb['display_pest']}, पोषण={kb['display_nutrient']}। नीचे दिए आसान कदम अपनाएँ।",
            "disease": healthy_texts["disease"] if disease == "Healthy" else "पत्तियों पर दिख रहे निशानों को देखें। यह नमी, बारिश या संक्रमित पत्तियों से फैल सकता है। बीमार पत्तियाँ हटाएँ और जड़ों में पानी दें।",
            "pest": healthy_texts["pest"] if pest == "Healthy" else "पत्तियों के नीचे और फलों पर कीड़े या नुकसान देखें। कीड़ा दिखने पर नीम अर्क या सही उपाय अपनाएँ।",
            "nutrient": healthy_texts["nutrient"] if nutrient == "Healthy" else "पत्तों के रंग और मिट्टी की नमी की जाँच करें तथा बताई गई खाद हल्की मात्रा में दें।",
        },
        "mr": {
            "summary": f"टोमॅटो तपासणी: रोग={kb['display_disease']}, कीड={kb['display_pest']}, पोषण={kb['display_nutrient']}. खालील सोपे उपाय करा.",
            "disease": healthy_texts["disease"] if disease == "Healthy" else "पानांवरील डाग तपासा. ओलावा, पाऊस किंवा रोगट पानांमुळे रोग पसरू शकतो. रोगट पाने काढा आणि मुळांशी पाणी द्या.",
            "pest": healthy_texts["pest"] if pest == "Healthy" else "पानांच्या खालच्या बाजूला आणि फळांवर कीड तपासा. कीड दिसल्यास निंबोळी अर्क किंवा योग्य उपाय करा.",
            "nutrient": healthy_texts["nutrient"] if nutrient == "Healthy" else "पानांचा रंग व मातीची तपासणी करून सुचवलेले खत योग्य प्रमाणात द्या.",
        },
        "hinglish": {
            "summary": f"Tomato scan: Disease={kb['display_disease']}, Pest={kb['display_pest']}, Nutrient={kb['display_nutrient']}. Neeche diye aasaan steps follow karein.",
            "disease": healthy_texts["disease"] if disease == "Healthy" else "Patton ke daag dekhein. Zyada nami ya baarish se rog fail sakta hai. Beemar patte hataayein aur paani jad ke paas dein.",
            "pest": healthy_texts["pest"] if pest == "Healthy" else "Patton ke neeche aur phal par keede check karein. Keeda dikhne par neem spray ya sahi ilaaj karein.",
            "nutrient": healthy_texts["nutrient"] if nutrient == "Healthy" else "Patte ka rang aur mitti check karke batayi gayi khaad balance me dein.",
        },
        "mr-hi-en": {
            "summary": f"Tomato scan: Disease={kb['display_disease']}, Pest={kb['display_pest']}, Nutrient={kb['display_nutrient']}. Khali dilele simple steps follow kara.",
            "disease": healthy_texts["disease"] if disease == "Healthy" else "Patton ke daag check kara. Jasta olava ya paus mule rog pasaru shakto. Kharab pane kadha ani paani jadashi dya.",
            "pest": healthy_texts["pest"] if pest == "Healthy" else "Patton ke neeche aur phalavar keede check kara. Keeda dislyavar neem spray kiwa suitable upay kara.",
            "nutrient": healthy_texts["nutrient"] if nutrient == "Healthy" else "Pattyancha rang ani mati check karun sugavleli khate balance madhe dya.",
        },
        "gu": {
            "summary": f"ટામેટા તપાસ: રોગ={kb['display_disease']}, જીવાત={kb['display_pest']}, પોષણ={kb['display_nutrient']}. નીચેના સરળ પગલાં લો.",
            "disease": healthy_texts["disease"] if disease == "Healthy" else "પાન પરના ડાઘ તપાસો. વધારે ભેજ કે વરસાદથી રોગ ફેલાઈ શકે છે. રોગવાળા પાન દૂર કરો.",
            "pest": healthy_texts["pest"] if pest == "Healthy" else "પાનની નીચે અને ફળ પર જીવાત તપાસો. જીવાત દેખાય ત્યારે યોગ્ય ઉપાય કરો.",
            "nutrient": healthy_texts["nutrient"] if nutrient == "Healthy" else "જમીનની તપાસ કરીને સૂચવેલ ખાતર યોગ્ય માત્રામાં આપો.",
        },
        "bn": {
            "summary": f"টমেটো পরীক্ষা: রোগ={kb['display_disease']}, পোকা={kb['display_pest']}, পুষ্টি={kb['display_nutrient']}। নিচের সহজ পদক্ষেপ নিন।",
            "disease": healthy_texts["disease"] if disease == "Healthy" else "পাতার দাগ দেখুন। বেশি ভেজা ভাব বা বৃষ্টি থেকে রোগ ছড়াতে পারে। অসুস্থ পাতা সরান।",
            "pest": healthy_texts["pest"] if pest == "Healthy" else "পাতার নিচে ও ফলে পোকা দেখুন। পোকা দেখা গেলে নিম স্প্রে বা সঠিক ব্যবস্থা নিন।",
            "nutrient": healthy_texts["nutrient"] if nutrient == "Healthy" else "মাটি ও পাতার রং দেখে সুষম সার প্রয়োগ করুন।",
        },
    }
    fallback = fallback_by_language.get(lang_key, fallback_by_language["en"])
    fallback["summary"] = _fallback_summary(crop, kb, heuristics, context, primary_head)
    if not GROQ_API_KEY:
        fallback["summary_native"] = False
        return fallback

    # Fan out all active LLM queries concurrently (skip LLM calls for Healthy heads).
    summary_task = _explain_overall_summary(
        crop, disease, disease_conf, pest, pest_conf, nutrient, nutrient_conf, kb, heuristics, lang_key, fallback["summary"], primary_head, context
    )
    disease_task = (
        _explain_single_head("Disease", kb["display_disease"], disease_conf, kb["disease_facts"], lang_key, fallback["disease"])
        if disease != "Healthy"
        else asyncio.sleep(0, result=healthy_texts["disease"])
    )
    pest_task = (
        _explain_single_head("Pest", kb["display_pest"], pest_conf, kb["pest_facts"], lang_key, fallback["pest"])
        if pest != "Healthy"
        else asyncio.sleep(0, result=healthy_texts["pest"])
    )
    nutrient_task = (
        _explain_single_head("Nutrient", kb["display_nutrient"], nutrient_conf, kb["nutrient_facts"], lang_key, fallback["nutrient"])
        if nutrient != "Healthy"
        else asyncio.sleep(0, result=healthy_texts["nutrient"])
    )

    summary_res, disease_res, pest_res, nutrient_res = await asyncio.gather(
        summary_task, disease_task, pest_task, nutrient_task
    )
    return {
        "summary": summary_res,
        "summary_native": summary_res != fallback["summary"],
        "disease": disease_res,
        "pest": pest_res,
        "nutrient": nutrient_res,
    }
