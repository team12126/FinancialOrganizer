import { NextResponse } from "next/server";
import { FRC_STORES, bestStoreMatch, findProductImage, isPublicHttpUrl, type StoreHit } from "@/lib/productImage";

const HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "accept-language": "en-US,en;q=0.9",
};

/**
 * POST { url } → { image }: the product photo on a vendor page.
 * POST { name, vendor } → { image, url }: for a part with no link, searches the FRC stores for it.
 * Runs on the server because browsers can't read other sites' pages. proxy.ts already turns away signed-out visitors.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { url?: unknown; name?: unknown; vendor?: unknown };
  if (typeof body.name === "string") return NextResponse.json(await searchStores(body.name.slice(0, 200), String(body.vendor ?? "")));
  const url = body.url;
  if (typeof url !== "string" || !isPublicHttpUrl(url)) return NextResponse.json({ error: "Not a public web link." }, { status: 400 });

  // shortcut: hostname checks don't stop a public name that resolves to a private IP; fine on Vercel, add a DNS check if self-hosted.
  let current = url;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(current, {
        redirect: "manual", // check every redirect target too
        signal: AbortSignal.timeout(8000),
        headers: { ...HEADERS, accept: "text/html,application/xhtml+xml" },
      });
      const next = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && next) {
        current = new URL(next, current).href;
        if (!isPublicHttpUrl(current)) break;
        continue;
      }
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) break;
      const html = (await res.text()).slice(0, 3_000_000);
      return NextResponse.json({ image: findProductImage(html, current) });
    }
  } catch {
    // timeouts, blocked by the store, bad TLS: treat as "no image found"
  }
  return NextResponse.json({ image: null });
}

async function searchStores(name: string, vendor: string) {
  const lists = await Promise.all(
    FRC_STORES.map(async ({ host }): Promise<StoreHit[]> => {
      try {
        const q = new URLSearchParams({ q: name, "resources[type]": "product", "resources[limit]": "5" });
        const res = await fetch(`https://${host}/search/suggest.json?${q}`, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
        const data = (await res.json()) as { resources?: { results?: { products?: { title: string; url: string; image?: string }[] } } };
        return (data.resources?.results?.products ?? []).map((p) => {
          const link = new URL(p.url, `https://${host}`);
          link.search = ""; // drop search-tracking parameters
          return { title: p.title, url: link.href, image: p.image ?? "", host };
        });
      } catch {
        return []; // that store is down or changed its search: just skip it
      }
    }),
  );
  const hit = bestStoreMatch(name, vendor, lists.flat());
  return { image: hit?.image ?? null, url: hit?.url ?? null };
}
