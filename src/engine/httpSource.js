// Pure helpers for the generic HTTP JSON price source.

export function getPath(obj, path) {
  if (!path) return obj;
  return String(path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
    .reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function fillTemplate(tpl, s) {
  return tpl
    .replace(/\{item\}/g, encodeURIComponent(s.item))
    .replace(/\{date\}/g, encodeURIComponent(s.date))
    .replace(/\{channel\}/g, encodeURIComponent(s.channel));
}

export function parseHttpPrice(json, source) {
  const raw = getPath(json, source.pricePath || 'price');
  const price = typeof raw === 'string' ? Number(raw.replace(/[^0-9.-]/g, '')) : Number(raw);
  if (!Number.isFinite(price)) return { error: `no numeric price at "${source.pricePath || 'price'}"` };
  let promos = source.promosPath ? getPath(json, source.promosPath) : [];
  if (!Array.isArray(promos)) promos = promos ? [String(promos)] : [];
  return { price, promos: promos.map((p) => String(p).toUpperCase()), appliedRule: null };
}

