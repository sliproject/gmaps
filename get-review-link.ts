// Supabase Edge Function: get-review-link
// Input : { "url": "https://maps.app.goo.gl/xxxx" }
// Output: { ok, name, fid, reviewUrl, placeUrl, finalUrl, note }
// Tanpa API key Google. Cara tidak resmi (feature ID 0x...:0x...), bisa berubah sewaktu-waktu.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ALLOWED = [
  "maps.app.goo.gl",
  "goo.gl",
  "g.co",
  "google.com",
  "www.google.com",
  "maps.google.com",
];

function hostAllowed(u: URL) {
  return ALLOWED.some((h) => u.hostname === h || u.hostname.endsWith("." + h));
}

function parse(finalUrl: string) {
  let decoded = finalUrl;
  try { decoded = decodeURIComponent(finalUrl); } catch (_) { /* biarkan */ }

  // Feature ID: 0x....:0x....
  const fidMatch = decoded.match(/0x[0-9a-f]+:0x[0-9a-f]+/i);
  const fid = fidMatch ? fidMatch[0] : null;

  // Nama bisnis dari /maps/place/NAMA/
  let name: string | null = null;
  const nameMatch = finalUrl.match(/\/maps\/place\/([^/@?]+)/);
  if (nameMatch) {
    try { name = decodeURIComponent(nameMatch[1].replace(/\+/g, " ")); }
    catch (_) { name = nameMatch[1].replace(/\+/g, " "); }
  }
  return { fid, name };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });

  try {
    const { url } = await req.json();
    if (!url || typeof url !== "string") return json({ ok: false, note: "url kosong" }, 400);

    let start: URL;
    try { start = new URL(url.trim()); } catch (_) { return json({ ok: false, note: "url tidak valid" }, 400); }
    if (start.protocol !== "https:" || !hostAllowed(start)) {
      return json({ ok: false, note: "hanya link Google Maps yang diterima" }, 400);
    }

    // Ikuti pengalihan manual (maks 5x), cek host tiap langkah agar aman
    let current = start.toString();
    for (let i = 0; i < 5; i++) {
      const res = await fetch(current, {
        redirect: "manual",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; SLiBot/1.0)", "Accept-Language": "id,en;q=0.8" },
      });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        const next = new URL(loc, current);
        if (!hostAllowed(next)) break;
        current = next.toString();
        continue;
      }
      break;
    }

    const { fid, name } = parse(current);

    if (!fid) {
      return json({
        ok: false,
        finalUrl: current,
        placeUrl: current,
        name,
        note: "Kode bisnis tidak ditemukan (mungkin hanya titik koordinat). Pakai link halaman bisnis sebagai cadangan.",
      });
    }

    const q = encodeURIComponent(name ?? "ulasan");
    const reviewUrl = `https://www.google.com/search?q=${q}#lrd=${fid},3,,,,`;

    return json({ ok: true, name, fid, reviewUrl, placeUrl: current, finalUrl: current });
  } catch (e) {
    return json({ ok: false, note: "gagal: " + (e as Error).message }, 500);
  }
});
