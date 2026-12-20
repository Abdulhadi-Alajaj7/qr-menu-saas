export function isHttpsImageUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    if (/^\/api\/v1\/public\/media(?:\/|$)/i.test(url.pathname)) return false;
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}
