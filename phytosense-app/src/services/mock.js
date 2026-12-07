// Sample data so the app runs without a backend (USE_MOCK = true).
const wait = (ms = 700) => new Promise((r) => setTimeout(r, ms));

let posts = [
  { id: '1', author: 'Farmer123', crop: 'Tomato', text: 'Has anyone faced this on tomato plants? What treatment worked for you?', likes: 12, comments: 5, createdAt: Date.now() - 2 * 3600e3 },
  { id: '2', author: 'GreenFields', crop: 'Tomato', text: 'Useful tip: keep proper spacing between plants to reduce fungal infections.', likes: 8, comments: 1, createdAt: Date.now() - 24 * 3600e3 },
];

export const mock = {
  async login(email) {
    await wait();
    return {
      token: 'mock-token',
      user: {
        id: '1',
        name: email.split('@')[0],
        email,
        farm_location: 'Pune, Maharashtra',
        farm_size: '4.5',
        farming_type: 'Mixed',
        irrigation: 'Drip',
        Water_Availability: 'Medium',
        primary_crops: 'Tomato, Onion',
        receive_weather_alerts: true,
        preferred_language: 'English',
      },
    };
  },
  async register(name, email, extra = {}) {
    await wait();
    return {
      token: 'mock-token',
      user: {
        id: '1',
        name,
        email,
        phone: extra.phone || '',
        farm_location: extra.farmLocation || '',
        farming_type: 'Conventional',
        irrigation: 'Drip',
        Water_Availability: 'Medium',
        receive_weather_alerts: true,
        preferred_language: 'English',
      },
    };
  },
  async updateProfile(user, updates) {
    await wait(400);
    return { ...user, ...updates, lastUpdated: new Date().toISOString() };
  },
  async diagnose({ crop = 'Tomato', language = 'en' } = {}) {
    await wait(1200);
    const summary =
      language === 'hinglish'
        ? `${crop} leaf me Early blight (Alternaria) ke lakshan mile hain. Infected lower leaves hata kar Mancozeb ya Copper oxychloride spray karein aur drip irrigation rakhein.`
        : language === 'mr-hi-en'
          ? `${crop} pananvar Early blight disat aahe. Infected khalchi pane kadhun Mancozeb fawarni kara ani drip irrigation chalva.`
          : 'Dark brown target-ring spots with yellow halos indicate Early blight. Remove lower infected leaves, apply Mancozeb or Copper oxychloride, and keep foliage dry.';
    return {
      disease: 'Early blight',
      crop,
      image_type: 'leaf',
      major_part: 'Tomato leaf',
      primary_head: 'disease',
      confidence: 0.92,
      overall_status: 'Attention Required',
      advisor_summary: summary,
      explanation: summary,
      disease_result: { label: 'Early Blight', display_name: 'Early blight', confidence: 0.92 },
      pest_result: { label: 'Healthy', display_name: 'No pest damage', confidence: 0.88 },
      nutrient_result: { label: 'Healthy', display_name: 'Adequate nutrition', confidence: 0.86 },
      symptoms: ['Dark spots with concentric rings on older leaves', 'Yellow halo around spots'],
      causes: ['Alternaria solani / A. linariae', 'High humidity (>80%) and warm weather'],
      treatment: ['Remove infected lower leaves', 'Apply Mancozeb 75% WG or Copper oxychloride'],
      prevention: ['2-3 yr crop rotation and mulch', 'Stake plants for airflow'],
      irrigation: ['Water at soil level; avoid wetting foliage'],
      fertilizers: ['NPK 19:19:19', 'Sulphate of potash (0:0:50)', 'Arka Vegetable Special'],
    };
  },
  async weather() {
    await wait(400);
    return { temp: 24, condition: 'Clear', humidity: 58 };
  },
  async alerts() {
    await wait(400);
    return [
      { id: 'a1', title: 'Unseasonal rain expected', message: 'Rain likely in the next 24 hours. Delay spraying and check drainage.', severity: 'warning', createdAt: Date.now() - 3600e3 },
    ];
  },
  async posts() {
    await wait(400);
    return posts;
  },
  async createPost(p) {
    await wait(400);
    const post = { id: String(Date.now()), author: p.author, crop: p.crop, text: p.text, likes: 0, comments: 0, createdAt: Date.now() };
    posts = [post, ...posts];
    return post;
  },
};
