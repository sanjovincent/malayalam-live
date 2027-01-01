import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = (Deno.env.get("CRON_SECRET") || "").trim();

const MAX_ITEMS_PER_SOURCE = 4;
const SOURCE_PAUSE_MS = 1500;

function extractTag(xml: string, tag: string): string {
  const cdataRegex = new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, "i");
  const cdataMatch = xml.match(cdataRegex);
  if (cdataMatch) return cdataMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = xml.match(regex);
  return match ? match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
}

function isValidArticleImage(url: string): boolean {
  const lower = url.toLowerCase();
  const badPatterns = [
    "logo",
    "icon",
    "avatar",
    "placeholder",
    "pixel",
    "1x1",
    "spacer",
    "default",
    "googleusercontent.com/news",
  ];
  return lower.startsWith("http") && !badPatterns.some((p) => lower.includes(p));
}

function extractImage(itemXml: string): string | null {
  const mediaMatch = itemXml.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i);
  if (mediaMatch && isValidArticleImage(mediaMatch[1])) return mediaMatch[1];

  const encMatch = itemXml.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]*type=["']image\//i);
  if (encMatch && isValidArticleImage(encMatch[1])) return encMatch[1];

  const imgMatches = [...itemXml.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)];
  for (const m of imgMatches) {
    if (isValidArticleImage(m[1])) return m[1];
  }

  return null;
}

function parsePublishedDate(pubDate: string): string {
  if (!pubDate) return new Date().toISOString();
  const parsed = new Date(pubDate);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function isAuthorized(req: Request): boolean {
  if (!CRON_SECRET) return true;
  const auth = (req.headers.get("Authorization") || "").trim();
  const customHeader = (req.headers.get("x-cron-secret") || "").trim();
  return auth === `Bearer ${CRON_SECRET}` || customHeader === CRON_SECRET;
}

serve(async (req) => {
  if (!isAuthorized(req)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: sources, error } = await supabase
    .from("news_sources")
    .select("*")
    .eq("is_enabled", true)
    .eq("source_type", "rss");

  if (error || !sources?.length) {
    return new Response(JSON.stringify({ message: "No active RSS sources", error }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const summary: Array<{ source: string; fetched: number; sent: number; failedAi?: number; error?: string }> = [];

  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(source.feed_url, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; MalayalamLive/1.0; +https://malayalamlive.pages.dev)",
          "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
      });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      const items = [...xml.matchAll(/<item[\s\S]*?<\/item>/gi)].slice(0, MAX_ITEMS_PER_SOURCE);

      let sent = 0;
      let failedAi = 0;

      for (const match of items) {
        const itemXml = match[0];
        const title = extractTag(itemXml, "title");
        const link = extractTag(itemXml, "link");
        const description = extractTag(itemXml, "description");
        const contentEncoded = extractTag(itemXml, "content:encoded");
        const fullText = contentEncoded && contentEncoded.length > description.length
          ? contentEncoded
          : description;
        const pubDate = extractTag(itemXml, "pubDate");
        const image_url = extractImage(itemXml);

        if (!title || !link) continue;

        const { data: existing } = await supabase
          .from("news_articles")
          .select("id")
          .eq("original_url", link)
          .maybeSingle();

        if (existing) continue;

        const aiRes = await fetch(`${SUPABASE_URL}/functions/v1/process-ai`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({
            original_headline: title,
            description: fullText,
            source_name: source.name,
            source_id: source.id,
            original_url: link,
            published_at: parsePublishedDate(pubDate),
            image_url,
          }),
        });

        if (aiRes.ok) {
          sent++;
        } else {
          failedAi++;
        }
      }

      await supabase
        .from("news_sources")
        .update({ last_fetched_at: new Date().toISOString(), last_error: null })
        .eq("id", source.id);

      await supabase.from("ingestion_logs").insert({
        source_id: source.id,
        status: "success",
        items_fetched: items.length,
        items_new: sent,
        duration_ms: Date.now() - started,
      });

      summary.push({ source: source.name, fetched: items.length, sent, failedAi });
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

    if (i < sources.length - 1) {
      await new Promise((r) => setTimeout(r, SOURCE_PAUSE_MS));
    }
  }

  return new Response(JSON.stringify({ ok: true, summary }), {
    headers: { "Content-Type": "application/json" },
  });
});
