import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET") || "";

function extractTag(xml: string, tag: string): string {
  const cdataRegex = new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, "i");
  const cdataMatch = xml.match(cdataRegex);
  if (cdataMatch) return cdataMatch[1].trim();

  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = xml.match(regex);
  return match ? match[1].replace(/<[^>]+>/g, "").trim() : "";
}

function extractImage(itemXml: string): string | null {
  const mediaMatch = itemXml.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i);
  if (mediaMatch) return mediaMatch[1];
  const encMatch = itemXml.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]*type=["']image\//i);
  if (encMatch) return encMatch[1];
  const imgMatch = itemXml.match(/<img[^>]+src=["']([^"']+)["']/i);
  return imgMatch ? imgMatch[1] : null;
}

serve(async (req) => {
  // Optional bearer check when triggered by Cloudflare Worker cron
  if (CRON_SECRET) {
    const auth = req.headers.get("Authorization");
    if (auth !== `Bearer ${CRON_SECRET}`) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    }
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: sources, error } = await supabase
    .from("news_sources")
    .select("*")
    .eq("is_enabled", true)
    .eq("source_type", "rss");

  if (error || !sources?.length) {
    return new Response(JSON.stringify({ message: "No active RSS sources", error }), { status: 200 });
  }

  const summary: Array<{ source: string; fetched: number; sent: number; error?: string }> = [];

  for (const source of sources) {
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(source.feed_url, {
        signal: controller.signal,
        headers: { "User-Agent": "MalayalamLiveBot/1.0" },
      });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      const items = [...xml.matchAll(/<item[\s\S]*?<\/item>/gi)].slice(0, 8); // Top 8 latest per run

      let sent = 0;
      for (const match of items) {
        const itemXml = match[0];
        const title = extractTag(itemXml, "title");
        const link = extractTag(itemXml, "link");
        const description = extractTag(itemXml, "description");
        const pubDate = extractTag(itemXml, "pubDate");
        const image_url = extractImage(itemXml);

        if (!title || !link) continue;

        // Skip duplicates quickly before calling OpenAI
        const { data: existing } = await supabase
          .from("news_articles")
          .select("id")
          .eq("original_url", link)
          .maybeSingle();

        if (existing) continue;

        // Send to process-ai Edge Function
        await fetch(`${SUPABASE_URL}/functions/v1/process-ai`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({
            original_headline: title,
            description,
            source_name: source.name,
            source_id: source.id,
            original_url: link,
            published_at: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
            image_url,
          }),
        });
        sent++;
      }

      await supabase.from("news_sources").update({ last_fetched_at: new Date().toISOString(), last_error: null }).eq("id", source.id);
      await supabase.from("ingestion_logs").insert({
        source_id: source.id,
        status: "success",
        items_fetched: items.length,
        items_new: sent,
        duration_ms: Date.now() - started,
      });

      summary.push({ source: source.name, fetched: items.length, sent });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await supabase.from("news_sources").update({ last_error: msg }).eq("id", source.id);
      await supabase.from("ingestion_logs").insert({
        source_id: source.id,
        status: "error",
        error_message: msg,
        duration_ms: Date.now() - started,
      });
      summary.push({ source: source.name, fetched: 0, sent: 0, error: msg });
    }
  }

  return new Response(JSON.stringify({ ok: true, summary }), {
    headers: { "Content-Type": "application/json" },
  });
});