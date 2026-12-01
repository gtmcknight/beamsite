// Not a person: a crawler, a link preview or a script, by the name it gives (Reflectionbot, facebookexternalhit,
// GPTBot), or anything from a cloud data center's network (Google Cloud, AWS, Azure, Alibaba, Tencent, Huawei,
// DigitalOcean, Hetzner, OVH, Linode, Vultr, Oracle, Contabo, Scaleway). Such visits aren't counted for the globe.
// (On taylor.fyi, a 154-page sample on 2026-12-01 lost 44 this way: 21 Facebook link previews, 20 Reflectionbot from
// Google Cloud, 3 from AWS and Azure, and no browser. iCloud Private Relay leaves through Cloudflare, Akamai and Fastly,
// which stay counted.)
const NAMES = /bot\b|bot\/|crawl|spider|slurp|scrape|preview|headless|lighthouse|python|curl\/|wget|go-http|java\/|okhttp|axios|node-fetch|facebookexternalhit|meta-external|embedly|whatsapp|telegram|discord|slack|vkshare|bytespider|gptbot|chatgpt|claude|perplexity|anthropic/i;
const CLOUD = new Set([15169, 396982, 19527, 16509, 14618, 8075, 45102, 37963, 132203, 45090, 136907, 55990, 14061, 24940, 213230, 16276, 63949, 20473, 31898, 51167, 12876]);

export function isBot(req) {
  const ua = req.headers.get('user-agent') || '';
  return !ua || NAMES.test(ua) || CLOUD.has(Number(req.cf?.asn));
}
