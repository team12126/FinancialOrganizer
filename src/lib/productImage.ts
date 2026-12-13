/**
 * Finds a product's official photo on its vendor page. Nearly every store (Shopify for WCP/REV/AndyMark, Amazon,
 * goBILDA, ...) names it in the page's metadata for link previews, so no AI or search API is needed.
 */

/** Only public web pages: blocks localhost and private-network IPs so the server can't be pointed at itself. */
export function isPublicHttpUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local") || (!h.includes(".") && !h.includes(":"))) return false;
  if (h.includes(":")) return false; // IPv6 literals: no store links use them
  const ip = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    )
      return false;
  }
  return true;
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, "i"))?.[2];
const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

/** The best product image URL in a page's HTML, made absolute, or null. */
export function findProductImage(html: string, pageUrl: string): string | null {
  const found: string[] = [];
  // 1. Link-preview tags: og:image, twitter:image.
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attr(tag, "property") ?? attr(tag, "name") ?? "").toLowerCase();
    if (["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"].includes(key)) {
      const c = attr(tag, "content");
      if (c) found.push(c);
    }
  }
  // 2. Structured product data: "image": "..." or ["..."] or {"url": "..."}.
  for (const m of html.matchAll(/"image"\s*:\s*(?:\[\s*)?(?:\{[^}]*?"url"\s*:\s*)?"([^"]+)"/g)) found.push(m[1].replace(/\\\//g, "/"));
  // 3. Amazon puts the main photo here.
  const amazon = html.match(/id="landingImage"[^>]*data-old-hires="([^"]+)"/) ?? html.match(/"hiRes"\s*:\s*"([^"]+)"/);
  if (amazon) found.push(amazon[1]);
  // 4. Old-style hint.
  const link = html.match(/<link\b[^>]*rel=["']image_src["'][^>]*>/i);
  if (link) found.push(attr(link[0], "href") ?? "");

  for (const raw of found) {
    try {
      const u = new URL(decode(raw), pageUrl);
      if ((u.protocol === "https:" || u.protocol === "http:") && !/logo|favicon|placeholder|sprite/i.test(u.pathname))
        return u.href.replace(/^http:/, "https:"); // http images are blocked on an https site
    } catch {}
  }
  return null;
}

/** FRC stores that run on Shopify, whose search returns each product's link and photo with no key needed. */
export const FRC_STORES = [
  { host: "wcproducts.com", names: ["wcp", "west coast"] },
  { host: "www.andymark.com", names: ["andymark", "am"] },
  { host: "www.thethriftybot.com", names: ["thrifty", "thriftybot"] },
  { host: "store.ctr-electronics.com", names: ["ctr", "cross the road"] },
  { host: "www.swervedrivespecialties.com", names: ["sds", "swerve drive specialties"] },
];

const ACCESSORY = new Set(
  "cable wire harness adapter mount bracket plate board kit bundle spare pinion gear pulley shaft bearing spacer case cover housing clip connector extension upgrade replacement tool screw bolt nut".split(
    " ",
  ),
);

const BRANDS = new Set("rev wcp ctr ctre thrifty thriftybot andymark sds gobilda redux vex playingwithfusion".split(" "));

export type StoreHit = { title: string; url: string; image: string; host: string };

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .map((w) => w.replace(/\.$/, "").replace(/(?<=..[a-z])s$/, "")) // "motors" matches "motor"
    .filter(Boolean);

/**
 * The store result that best matches a part's name, or null. Store search is loose (CTR returns the Kraken for
 * "spark max"), so a result counts only if its title holds at least 2/3 of the name's words.
 */
export function bestStoreMatch(name: string, vendor: string, hits: StoreHit[]): StoreHit | null {
  const want = [...new Set(words(name))];
  if (!want.length) return null;
  const v = vendor.toLowerCase();
  let best: { hit: StoreHit; score: number } | null = null;
  for (const [i, hit] of hits.entries()) {
    const have = words(hit.title);
    const matched = want.filter((w) => have.includes(w)).length / want.length;
    if (matched < 2 / 3 || !hit.image || want.some((w) => BRANDS.has(w) && !have.includes(w))) continue; // "REV encoder" is not Thrifty's
    const extra = have.filter((w) => !want.includes(w));
    const fromVendor = v && FRC_STORES.find((s) => s.host === hit.host)?.names.some((n) => v.includes(n)) ? 0.3 : 0;
    const score =
      matched +
      fromVendor -
      0.3 * extra.filter((w) => ACCESSORY.has(w)).length - // "Spark Max" is the controller, not "Spark Max CAN Cable"
      0.15 * extra.filter((w) => /^\d+$/.test(w)).length - // a model number: "NEO" is not the "NEO 550"
      0.05 * extra.filter((w) => /^v?\d+\.\d/.test(w)).length - // a version ("2.0", "v1.1") matters less
      i / 1000; // then the store's own ranking
    if (!best || score > best.score) best = { hit, score };
  }
  return best?.hit ?? null;
}
