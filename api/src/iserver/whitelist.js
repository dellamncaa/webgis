// Hanya path iServer berikut yang boleh diteruskan dari browser (TRD §3.4).
const RULES = [
  { methods: ['GET'], re: /^\/iserver\/services\/map-[^/]+\/rest\/maps(\.json|\/.+)?$/ },
  { methods: ['GET'], re: /^\/iserver\/services\/data-[^/]+\/rest\/data(\.json|\/.+)?$/ },
  { methods: ['POST'], re: /^\/iserver\/services\/data-[^/]+\/rest\/data\/featureResults[^/]*$/ },
  { methods: ['GET'], re: /^\/iserver\/services\/[^/]+\/wmts[^/]*(\/.+)?$/ },
];
const FORBIDDEN_SEGMENT = /^(manager|admin|security)$/i;

/** @returns {boolean} true bila method+path boleh diteruskan ke iServer. `path` tanpa query string. */
export function isAllowed(method, rawPath) {
  let path;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return false;
  }
  if (/%[0-9a-f]{2}/i.test(path)) return false; // encode ganda
  if (rawPath.match(/%2f|%5c/i)) return false; // "/" atau "\" yang di-encode
  if (path.includes('..') || path.includes('\\') || path.includes('//')) return false;
  if (path.split('/').some((s) => FORBIDDEN_SEGMENT.test(s))) return false;
  return RULES.some((r) => r.methods.includes(method) && r.re.test(path));
}
