import { describe, expect, it } from "vitest";
import { bestStoreMatch, findProductImage, isPublicHttpUrl, type StoreHit } from "../src/lib/productImage";

describe("findProductImage", () => {
  it("reads og:image, whatever the attribute order", () => {
    expect(findProductImage(`<meta content="//cdn.shop.com/a.jpg?v=1&amp;w=600" property="og:image">`, "https://wcproducts.com/p")).toBe(
      "https://cdn.shop.com/a.jpg?v=1&w=600",
    );
  });
  it("makes relative paths absolute and skips logos", () => {
    const html = `<meta property="og:image" content="/img/logo.png"><meta name="twitter:image" content="/img/part.jpg">`;
    expect(findProductImage(html, "https://www.revrobotics.com/rev-21-1650/")).toBe("https://www.revrobotics.com/img/part.jpg");
  });
  it("falls back to product data", () => {
    expect(findProductImage(`<script type="application/ld+json">{"@type":"Product","image":["https:\\/\\/x.com\\/m.png"]}</script>`, "https://x.com")).toBe(
      "https://x.com/m.png",
    );
  });
  it("upgrades http photos to https", () => {
    expect(findProductImage(`<meta property="og:image" content="http://wcproducts.com/cdn/x.png">`, "https://wcproducts.com")).toBe(
      "https://wcproducts.com/cdn/x.png",
    );
  });
  it("returns null when there is no photo", () => {
    expect(findProductImage("<html><title>x</title></html>", "https://x.com")).toBeNull();
  });
});

describe("isPublicHttpUrl", () => {
  it("allows store links", () => expect(isPublicHttpUrl("https://www.andymark.com/products/am-1234")).toBe(true));
  it.each([
    "http://localhost:3000",
    "http://127.0.0.1/",
    "http://10.0.0.5/x",
    "http://192.168.1.1",
    "http://169.254.169.254/latest",
    "file:///etc/passwd",
    "ftp://x.com",
    "http://[::1]/",
    "not a url",
  ])("blocks %s", (u) => expect(isPublicHttpUrl(u)).toBe(false));
});

describe("bestStoreMatch", () => {
  const hit = (title: string, host = "www.andymark.com"): StoreHit => ({ title, host, url: `https://${host}/p`, image: "https://cdn/x.jpg" });
  const pick = (name: string, hits: StoreHit[], vendor = "") => bestStoreMatch(name, vendor, hits)?.title ?? null;

  it("prefers the product over its accessories", () =>
    expect(pick("Spark Max", [hit("SPARK MAX CAN Cable"), hit("REV SPARK MAX Brushless and Brushed DC Motor Controller")])).toBe(
      "REV SPARK MAX Brushless and Brushed DC Motor Controller",
    ));
  it("doesn't swap in a different model number", () =>
    expect(pick("Neo 550", [hit("REV NEO Brushless Motor"), hit("REV NEO 550 Brushless Motor")])).toBe("REV NEO 550 Brushless Motor"));
  it("prefers a newer version over a different model", () =>
    expect(pick("Neo Motors", [hit("REV NEO 550 Brushless Motor"), hit("REV NEO 2.0 Brushless Motor")])).toBe("REV NEO 2.0 Brushless Motor"));
  it("keeps the brand named in the part", () =>
    expect(pick("REV Through Bore Encoder", [hit("Thrifty Through Bore Encoder", "www.thethriftybot.com")])).toBeNull());
  it("rejects loose matches", () => expect(pick("Meta Quest 3", [hit("Kraken X60 Powered by TalonFX")])).toBeNull());
  it("prefers the vendor's own store", () =>
    expect(bestStoreMatch("Kraken X60", "WCP", [hit("Kraken X60", "store.ctr-electronics.com"), hit("Kraken X60", "wcproducts.com")])?.host).toBe(
      "wcproducts.com",
    ));
});
