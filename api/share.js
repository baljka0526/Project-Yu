const SITE_ORIGIN = "https://tastechek.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

export default async function handler(request, response) {
  const id = typeof request.query.id === "string" ? request.query.id : "";
  if (!UUID.test(id)) return response.status(404).send("Not found");

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return response.status(503).send("Preview unavailable");

  try {
    const query = new URL("/rest/v1/foods", supabaseUrl);
    query.searchParams.set("select", "name,quote,image_url,restaurants(name)");
    query.searchParams.set("id", `eq.${id}`);
    query.searchParams.set("active", "eq.true");
    query.searchParams.set("limit", "1");
    const result = await fetch(query, {
      headers: { apikey: publishableKey, Authorization: `Bearer ${publishableKey}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) throw new Error(`Supabase returned ${result.status}`);
    const [food] = await result.json();
    if (!food) return response.status(404).send("Not found");

    const destination = `${SITE_ORIGIN}/food/${id}`;
    const shareUrl = `${SITE_ORIGIN}/share/${id}`;
    const title = `${food.restaurants?.name ?? "TasteChek"} — ${food.name}`;
    const description = food.quote?.trim() || "Хоолны шүүмжийг TasteChek дээр харах";
    const photo = typeof food.image_url === "string" && /^https:\/\//i.test(food.image_url) ? food.image_url : "";
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return response.status(200).send(`<!doctype html>
<html lang="mn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | TasteChek</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="TasteChek">
<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(shareUrl)}">
${photo ? `<meta property="og:image" content="${escapeHtml(photo)}"><meta property="og:image:alt" content="${escapeHtml(title)}">` : ""}
<script>location.replace(${JSON.stringify(destination)})</script></head>
<body><a href="${escapeHtml(destination)}">${escapeHtml(title)} — TasteChek дээр харах</a></body></html>`);
  } catch {
    return response.status(503).send("Preview unavailable");
  }
}
