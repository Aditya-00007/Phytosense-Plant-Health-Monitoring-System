import json
from typing import Optional
import httpx

from app.core.config import GROQ_API_KEY
from app.data.tomato_kb import DISEASE_KB, NUTRIENT_KB, PEST_KB

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_TEXT_MODEL = "openai/gpt-oss-120b"

LANGUAGE_PROMPTS = {
    "en": "Respond in clear, simple English.",
    "hi": "Respond in clear, simple Hindi (Devanagari script) keeping chemical/fertilizer product names readable.",
    "mr": "Respond in clear, simple Marathi (Devanagari script) keeping chemical/fertilizer product names readable.",
    "hinglish": "Respond in Hinglish (conversational Hindi written in English/Latin letters with clear English farming terms, e.g., 'Aapke tomato plant me...').",
    "mr-hi-en": "Respond in natural mixed Marathi + Hindi + English (regional Maharashtra farmer style in Latin or Devanagari+English terms, easy for farmers to understand, keeping exact product/fertilizer names in English).",
    "gu": "ગુજરાતીમાં સરળ અને ટૂંકા શબ્દોમાં જવાબ આપો. ખેડૂતોને સમજાય તેવી ભાષા વાપરો.",
    "bn": "সহজ, ছোট বাক্যে বাংলায় উত্তর দিন, যেন কৃষক সহজে বুঝতে পারেন।",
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

    symptoms = list(d_info.get("symptoms", []))
    if pest != "Healthy":
        symptoms.extend(p_info.get("symptoms", []))
    if nutrient != "Healthy":
        symptoms.extend(n_info.get("symptoms", []))

    treatment = list(d_info.get("treatment", []))
    if pest != "Healthy":
        treatment.extend(p_info.get("treatment", []))
    if nutrient != "Healthy":
        treatment.extend(n_info.get("treatment", []))

    prevention = list(d_info.get("prevention", []))
    if pest != "Healthy":
        prevention.extend(p_info.get("prevention", []))
    if nutrient != "Healthy":
        prevention.extend(n_info.get("prevention", []))

    # Only compact fertilizer names (avoiding over-detailed fertilizer descriptions).
    fertilizers = list(d_info.get("fertilizers", []))
    if pest != "Healthy":
        fertilizers.extend(p_info.get("fertilizers", []))
    if nutrient != "Healthy":
        fertilizers.extend(n_info.get("fertilizers", []))

    return {
        "disease_facts": d_info,
        "pest_facts": p_info,
        "nutrient_facts": n_info,
        "display_disease": d_info.get("display_name", disease),
        "display_pest": p_info.get("display_name", pest),
        "display_nutrient": n_info.get("display_name", nutrient),
        "cause": d_info.get("cause", ""),
        "symptoms": _dedupe(symptoms),
        "treatment": _dedupe(treatment),
        "prevention": _dedupe(prevention),
        "irrigation": _dedupe(list(d_info.get("irrigation", []))),
        "fertilizers": _dedupe(fertilizers),
    }


def _fallback_summary(crop: str, disease: str, pest: str, nutrient: str, kb: dict, heuristics: dict, lang: str) -> str:
    parts = [f"{crop} scan: {kb['display_disease']}."]
    if pest != "Healthy":
        parts.append(f"Pest detected: {kb['display_pest']}.")
    if nutrient != "Healthy":
        parts.append(f"Nutrient issue: {kb['display_nutrient']}.")
    if heuristics.get("risk_notes"):
        parts.append(heuristics["risk_notes"][0])
    if kb["fertilizers"]:
        parts.append(f"Suggested fertilizers: {', '.join(kb['fertilizers'][:3])}.")
    if lang == "hinglish":
        return f"{crop} leaf scan me {kb['display_disease']} detect hua hai. " + (
            f"Suggested fertilizers: {', '.join(kb['fertilizers'][:3])}." if kb["fertilizers"] else ""
        )
    return " ".join(parts)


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
) -> dict:
    lang_key = language if language in LANGUAGE_PROMPTS else "en"
    fallback_by_language = {
        "en": {
            "summary": _fallback_summary(crop, disease, pest, nutrient, kb, heuristics, lang_key),
            "disease": "Retake the photo if the leaf is unclear. Compare the signs and follow the suggested steps.",
            "pest": "Check the leaves and fruit for visible insects or damage before taking action.",
            "nutrient": "Leaf colour alone cannot confirm a nutrient problem. Check the soil or ask a local agriculture worker.",
        },
        "hi": {
            "summary": f"टमाटर की पत्ती में {kb['display_disease']} के निशान दिखे हैं। मौसम और मिट्टी की स्थिति भी देखें। नीचे दिए आसान कदम अपनाएँ।",
            "disease": "पत्तियों पर दिख रहे निशानों को देखें। यह बीमारी नमी, बारिश या संक्रमित पत्तियों से फैल सकती है। बीमार पत्तियाँ हटाएँ और पौधे की जड़ों में पानी दें।",
            "pest": "पत्तियों के नीचे और फलों पर कीड़े या नुकसान देखें। कीड़ा साफ दिखे तभी उसके लिए सही उपाय करें।",
            "nutrient": "सिर्फ पत्ती के रंग से खाद की कमी पक्की नहीं होती। मिट्टी की जाँच करें या कृषि सहायक से सलाह लें।",
        },
        "mr": {
            "summary": f"टोमॅटोच्या पानांवर {kb['display_disease']} ची चिन्हे दिसली आहेत. हवामान आणि मातीची स्थितीही तपासा. खालील सोपे उपाय करा.",
            "disease": "पानांवरील डाग आणि बदल तपासा. ओलावा, पाऊस किंवा रोगट पानांमुळे रोग पसरू शकतो. रोगट पाने काढा आणि मुळांशी पाणी द्या.",
            "pest": "पानांच्या खालच्या बाजूला आणि फळांवर कीड किंवा नुकसान तपासा. कीड स्पष्ट दिसल्यावरच योग्य उपाय करा.",
            "nutrient": "फक्त पानांच्या रंगावरून खताची कमतरता ठरत नाही. मातीची तपासणी करा किंवा कृषी सहाय्यकाचा सल्ला घ्या.",
        },
        "hinglish": {
            "summary": f"Tomato ke patton me {kb['display_disease']} ke nishaan dikh rahe hain. Mausam aur mitti bhi check karein, phir neeche diye aasaan steps apnayein.",
            "disease": "Patton ke daag dekhein. Zyada nami, baarish ya beemar patton se rog fail sakta hai. Beemar patte hataayein aur paani jad ke paas dein.",
            "pest": "Patton ke neeche aur phal par keede ya nuksaan dekhein. Keeda saaf dikhe tabhi uska sahi ilaaj karein.",
            "nutrient": "Sirf patte ka rang dekhkar khaad ki kami pakki nahi hoti. Mitti test karein ya krishi sahayak se poochhein.",
        },
        "mr-hi-en": {
            "summary": f"Tomato ke patton par {kb['display_disease']} ke signs dikh rahe hain. Havaman aur mati check karke diye gaye simple steps follow karein.",
            "disease": "Patton ke daag check karein. Jasta olava, paus ya rog-grast pane mule rog pasaru shakto. Rog-grast pane kadha ani paani jadashi dya.",
            "pest": "Patton ke neeche aur phalavar keede ya damage check karein. Keeda clearly dikhe tabhi uska suitable upay karein.",
            "nutrient": "Fakt pattyancha rang baghun nutrient kami aahe he pakka hot nahi. Mati test kara kiwa krushi sahayyakacha salla ghya.",
        },
        "gu": {
            "summary": f"ટામેટાના પાનમાં {kb['display_disease']} ના નિશાન દેખાય છે. હવામાન અને જમીન પણ તપાસો અને નીચેના સરળ પગલાં લો.",
            "disease": "પાન પરના ડાઘ તપાસો. વધારે ભેજ, વરસાદ કે રોગવાળા પાનથી રોગ ફેલાઈ શકે છે. રોગવાળા પાન દૂર કરો અને મૂળ પાસે પાણી આપો.",
            "pest": "પાનની નીચે અને ફળ પર જીવાત કે નુકસાન તપાસો. જીવાત દેખાય ત્યારે જ યોગ્ય ઉપાય કરો.",
            "nutrient": "માત્ર પાનના રંગથી ખાતરની અછત નક્કી થતી નથી. જમીનની તપાસ કરો અથવા કૃષિ સહાયકને પૂછો.",
        },
        "bn": {
            "summary": f"টমেটো পাতায় {kb['display_disease']} এর লক্ষণ দেখা যাচ্ছে। আবহাওয়া ও মাটিও দেখুন, তারপর সহজ পদক্ষেপ নিন।",
            "disease": "পাতার দাগ দেখুন। বেশি ভেজা ভাব, বৃষ্টি বা অসুস্থ পাতা থেকে রোগ ছড়াতে পারে। অসুস্থ পাতা সরান এবং গাছের গোড়ায় জল দিন।",
            "pest": "পাতার নিচে ও ফলে পোকা বা ক্ষতি দেখুন। পোকা স্পষ্ট দেখা গেলে তবেই উপযুক্ত ব্যবস্থা নিন।",
            "nutrient": "শুধু পাতার রং দেখে সারের ঘাটতি নিশ্চিত হয় না। মাটি পরীক্ষা করুন বা কৃষি সহায়কের পরামর্শ নিন।",
        },
    }
    fallback = fallback_by_language.get(lang_key, fallback_by_language["en"])
    if not GROQ_API_KEY:
        return fallback

    payload = {
        "crop": crop,
        "predictions": {
            "disease": {"label": kb["display_disease"], "confidence": disease_conf},
            "pest": {"label": kb["display_pest"], "confidence": pest_conf},
            "nutrient": {"label": kb["display_nutrient"], "confidence": nutrient_conf},
        },
        "db_facts": {
            "cause": kb["cause"],
            "symptoms": kb["symptoms"][:4],
            "treatments": kb["treatment"][:4],
            "fertilizers_names_only": kb["fertilizers"][:4],
            "irrigation": kb["irrigation"][:2],
        },
        "context_heuristics": heuristics,
        "section_facts": {
            "disease": {"result": kb["display_disease"], "cause": kb["disease_facts"].get("cause", ""), "signs": kb["disease_facts"].get("symptoms", [])[:3], "actions": kb["disease_facts"].get("treatment", [])[:3]},
            "pest": {"result": kb["display_pest"], "cause": kb["pest_facts"].get("cause", ""), "signs": kb["pest_facts"].get("symptoms", [])[:3], "actions": kb["pest_facts"].get("treatment", [])[:3]},
            "nutrient": {"result": kb["display_nutrient"], "cause": kb["nutrient_facts"].get("cause", ""), "signs": kb["nutrient_facts"].get("symptoms", [])[:3], "actions": kb["nutrient_facts"].get("treatment", [])[:3]},
        },
    }

    prompt = (
        f"{LANGUAGE_PROMPTS[lang_key]}\n"
        "Based ONLY on the verified JSON data below, return strict JSON with keys summary, disease, pest, nutrient. "
        "Each value must be plain text, concise, practical and easy for a farmer to understand. Explain what was seen, why it may happen, and a safe next step. "
        "Use short familiar words, no jargon, no invented facts or chemicals, no dosage instructions. The three section values should explain their own result.\n"
        f"Data:\n{json.dumps(payload, ensure_ascii=False)}"
    )

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"},
                json={
                    "model": GROQ_TEXT_MODEL,
                    "messages": [
                        {"role": "system", "content": "You are PhytoSense, a practical agronomist. Never invent chemicals outside the provided data."},
                        {"role": "user", "content": prompt},
                    ],
                    "max_completion_tokens": 1200,
                    "response_format": {"type": "json_object"},
                },
            )
            resp.raise_for_status()
            result = json.loads(resp.json()["choices"][0]["message"]["content"])
            if not isinstance(result, dict) or not result.get("summary"):
                return fallback
            return {key: str(result.get(key) or fallback[key]).strip() for key in fallback}
    except Exception:
        return fallback
