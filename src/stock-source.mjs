import { normalizeRows, sourceParams } from '../server/domain.mjs';

const stockFormEndpoint = 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt';
const entities = { amp: '&', nbsp: ' ', quot: '"', apos: "'", '#39': "'" };
const plainText = (value) => String(value ?? '').replace(/<[^>]+>/g, '')
  .replace(/&(amp|nbsp|quot|apos|#39);/g, (_, entity) => entities[entity]).trim();

export function normalizeStockForm(payload, plan, now = Date.now()) {
  if (!Array.isArray(payload?.data) || payload.data.some(row => !Array.isArray(row) || row.length < 5)) {
    throw new Error('e-RaktKosh returned an unexpected stock response.');
  }
  const rows = payload.data.map(([id, centre, category, availability, date]) => {
    const [name, address, ...contact] = String(centre ?? '').split(/<br\s*\/?>/i).map(plainText);
    return {
      hospitalCode: id,
      hospitalname: name,
      hospitaladd: address,
      hospitalcontact: contact.join(' '),
      hospitalType: category === 'null' ? null : plainText(category),
      entrydate: plainText(date),
      components: { [plan.component]: { available_WithQty: plainText(availability) } },
    };
  });
  return { source: 'live', fetchedAt: new Date(now).toISOString(), plan, centres: normalizeRows(rows, plan, now) };
}

export async function searchPublicStock(plan, request = fetch) {
  const source = sourceParams(plan);
  const query = new URLSearchParams({
    hmode: 'GETNEARBYSTOCKDETAILS', stateCode: source.get('stateCode'),
    districtCode: source.get('districtId'), bloodGroup: 'all',
    bloodComponent: source.get('componentId'), lang: '0',
  });
  const response = await request(`${stockFormEndpoint}?${query}`, {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(7500),
  });
  if (!response.ok) throw new Error('e-RaktKosh stock lookup failed.');
  return normalizeStockForm(await response.json(), plan);
}
