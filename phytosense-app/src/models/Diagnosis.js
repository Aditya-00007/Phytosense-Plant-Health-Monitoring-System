const list = (v) => (Array.isArray(v) ? v : v ? [String(v)] : []);

export const Diagnosis = {
  fromApi(raw = {}, imageUri = null) {
    let confidence = Number(raw.confidence ?? raw.score ?? 0);
    if (confidence > 1) confidence /= 100;
    return {
      disease: raw.disease ?? raw.prediction ?? raw.label ?? 'Unknown',
      crop: raw.crop ?? 'Tomato',
      imageType: raw.image_type ?? 'unclear',
      majorPart: raw.major_part ?? 'Photo focus unclear',
      primaryHead: raw.primary_head ?? 'disease',
      weatherContext: raw.weather_context ?? {},
      soilContext: raw.soil_context ?? {},
      confidence,
      overallStatus: raw.overall_status ?? raw.overallStatus ?? 'Attention Required',
      advisorSummary: raw.advisor_summary ?? raw.explanation ?? raw.description ?? '',
      summaryNative: Boolean(raw.summary_native),
      language: raw.language ?? 'en',
      explanation: raw.explanation ?? raw.advisor_summary ?? raw.description ?? '',
      diseaseResult: raw.disease_result ?? null,
      pestResult: raw.pest_result ?? null,
      nutrientResult: raw.nutrient_result ?? null,
      reviewRequired: Boolean(raw.review_required),
      reviewReason: raw.review_reason ?? '',
      explanations: raw.explanations ?? {},
      symptoms: list(raw.symptoms),
      causes: list(raw.causes),
      treatment: list(raw.treatment),
      prevention: list(raw.prevention),
      irrigation: list(raw.irrigation),
      fertilizers: list(raw.fertilizers),
      riskNotes: list(raw.risk_notes),
      imageUri,
    };
  },
  isLowConfidence: (d) => d.confidence < 0.6,
  percent: (d) => `${Math.round(d.confidence * 100)}%`,
};
