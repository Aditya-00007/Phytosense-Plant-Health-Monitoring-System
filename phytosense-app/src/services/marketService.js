import { USE_MOCK } from '../config/env';
import { request } from './api';
import { ENDPOINTS } from './endpoints';

const SAMPLE_TOMATO_PRICES = [
  { market: 'Pune', state: 'Maharashtra', commodity: 'Tomato', min_price: 1800, max_price: 2600, modal_price: 2200 },
  { market: 'Nashik', state: 'Maharashtra', commodity: 'Tomato', min_price: 1600, max_price: 2400, modal_price: 2050 },
  { market: 'Mumbai', state: 'Maharashtra', commodity: 'Tomato', min_price: 2200, max_price: 3000, modal_price: 2650 },
  { market: 'Nagpur', state: 'Maharashtra', commodity: 'Tomato', min_price: 1700, max_price: 2400, modal_price: 2100 },
  { market: 'Kolhapur', state: 'Maharashtra', commodity: 'Tomato', min_price: 1750, max_price: 2500, modal_price: 2150 },
];

function normalizeRecord(r = {}) {
  return {
    market: r.market ?? r.Market ?? 'Mandi',
    commodity: r.commodity ?? r.Commodity ?? 'Tomato',
    minPrice: Number(r.min_price ?? r.Min_Price ?? 0),
    maxPrice: Number(r.max_price ?? r.Max_Price ?? 0),
    modalPrice: Number(r.modal_price ?? r.Modal_Price ?? 0),
    date: r.arrival_date ?? r.date ?? '',
  };
}

export async function getTomatoMarketPrices(location = '') {
  let records = [];
  try {
    if (!USE_MOCK) {
      const data = await request(`${ENDPOINTS.marketPrices}?state=Maharashtra&commodity=Tomato`);
      records = Array.isArray(data) ? data : data?.prices ?? data?.records ?? [];
    } else {
      const res = await fetch('https://mandi-api.onrender.com/v1/prices?state=Maharashtra&commodity=Tomato');
      if (res.ok) {
        const data = await res.json();
        records = Array.isArray(data) ? data : data?.prices ?? data?.records ?? [];
      }
    }
  } catch {}

  const list = (records.length ? records : SAMPLE_TOMATO_PRICES).map(normalizeRecord);
  const locLower = String(location || '').toLowerCase();
  if (!locLower) return list.slice(0, 6);

  const matched = list.filter((r) => locLower.includes(r.market.toLowerCase()) || r.market.toLowerCase().includes(locLower.split(',')[0].trim()));
  const others = list.filter((r) => !matched.includes(r));
  return [...matched, ...others].slice(0, 6);
}
