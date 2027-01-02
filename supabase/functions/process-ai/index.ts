import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
const PEXELS_API_KEY = Deno.env.get("PEXELS_API_KEY") || "";
const SUPABASE_URL =
  Deno.env.get("ML_SUPABASE_URL") || Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("ML_SERVICE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const ALLOWED_SLUGS = [
  "top-stories",
  "new-zealand",
  "australia",
  "diaspora",
  "kerala",
  "india",
  "world",
  "jobs",
  "education",
  "weather",
  "economy",
  "business",
  "politics",
  "technology",
  "health",
  "sports",
  "cinema",
  "entertainment",
  "gulf",
  "religion",
];

const SYSTEM_PROMPT = `You are a senior Malayalam news editor for "Malayalam Live", a digital newspaper primarily serving Malayali readers in New Zealand and Australia.

STRICT EDITORIAL RULES:
1. Never invent facts, numbers, quotes, or dates. Maintain neutral journalism. Only use facts present in the provided headline and details.
2. Preserve allegations as allegations ("ആരോപിച്ചു", "പറയപ്പെടുന്നു", etc.).
3. Write an original, clear Malayalam headline (max 15 words) that readers immediately understand.
4. Write "summary_ml" as a detailed, comprehensive Malayalam news report (300 to 450 words) divided into 4–5 clear paragraphs separated by blank lines:
   - What happened (all direct facts, numbers, dates, and names from the source).
   - Detailed background and context needed to fully understand the story.
   - Official responses, statements, or key perspectives mentioned in the source.
   - Why it matters / practical impact (especially for NZ/AU Malayali readers when relevant).
   Avoid overly stiff textbook Malayalam.
5. Include 3 to 4 concise key_points_ml takeaways (only facts from the source).
6. For New Zealand & Australia stories, clearly highlight practical impact on residents/migrants (visas, immigration, jobs, cost of living, housing, education, weather alerts, public transport, flights to India/Kerala) ONLY when mentioned in the source.
7. Keep official NZ/AU abbreviations clear on first mention (e.g., INZ, PR, AEWV, RBNZ, RBA, ATO, Medicare).

STRICT CONTENT-BASED CLASSIFICATION (DO NOT DEFAULT TO KERALA):
8. Classify SOLELY by the core subject of the article—NEVER because the article is written in Malayalam or features an Indian/Malayali athlete or actor.
9. Set "primary_category" to the SINGLE best slug from:
   ${ALLOWED_SLUGS.join(", ")}.
   - Cricket, football, tennis, Olympics, athletes, matches, records, tournaments -> MUST be "sports" (NEVER add "kerala" or "diaspora").
   - Movies, actors, directors, trailers, reviews, OTT, box office -> "cinema" (or "entertainment").
   - Phones, apps, AI, gadgets, software, science -> "technology".
   - Jobs, vacancies, PSC, exams, recruitment, visas/work permits -> "jobs".
   - Weather alerts, rain, heatwaves, cyclones -> "weather".
   - Use "kerala" ONLY when the event itself is about Kerala state politics, governance, crime, civic life, or local incidents in Kerala.
   - Use "india" ONLY for national Indian politics, government policy, or events not specific to a single topic above.
10. Set "categories" to an array containing "primary_category" first, plus at most 1 genuinely relevant secondary slug (never add "kerala" or "india" as filler).
11. Set "region_priority":
   - 3 ONLY if the story is primarily about New Zealand or Australia.
   - 2 ONLY if the story is primarily about Kerala state affairs, diaspora life, or major national India policy/news.
   - 1 for general topic stories (sports, cinema, tech, entertainment) and all other global news.
12. Set "needs_review": true if the story involves unverified claims, sensitive legal/communal allegations, or missing key facts.
13. Include "image_query": 2-4 simple English photo search words describing the visual scene (e.g., "cricket stadium match", "auckland harbour ferry", "parliament chamber").
14. Return strictly valid JSON matching:
{
  "headline_ml": "string",
  "summary_ml": "string",
  "key_points_ml": ["string"],
  "image_query": "string",
  "primary_category": "slug",
  "categories": ["slug"],
  "region_priority": 1 | 2 | 3,
  "locations": ["string"],
  "people": ["string"],
  "organizations": ["string"],
  "is_breaking": boolean,
  "needs_review": boolean
}`;

function extractWords(text?: string): Set<string> {
  const cleaned = (text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return new Set(cleaned.split(/\s+/).filter((w) => w.length >= 3));
}

function isNearDuplicateHeadline(
  incomingHeadline: string,
  rows: Array<{ original_headline?: string | null; headline_ml?: string | null }>
): boolean {
  const incoming = extractWords(incomingHeadline);
  if (incoming.size < 3) return false;

  for (const row of rows) {
    const existing = extractWords(`${row.original_headline || ""} ${row.headline_ml || ""}`);
    if (!existing.size) continue;
    let shared = 0;
    for (const w of incoming) {
      if (existing.has(w)) shared++;
    }
    const smaller = Math.min(incoming.size, existing.size);
    if (shared >= 3 && shared / smaller >= 0.55) return true;
  }
  return false;
}

function isCleanImageUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const lower = url.toLowerCase();
  const bad = [
    "logo",
    "icon",
    "avatar",
    "placeholder",
    "pixel",
    "1x1",
    "spacer",
    "googleusercontent.com/news",
    "world-business",
    "default-thumb",
    "no-image",
  ];
  return lower.startsWith("http") && !bad.some((p) => lower.includes(p));
}

async function fetchStockImage(query?: string): Promise<string | null> {
  const cleanQuery = (query || "").trim();
  if (!PEXELS_API_KEY || !cleanQuery) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(
        cleanQuery
      )}&per_page=1&orientation=landscape`,
      {
        headers: { Authorization: PEXELS_API_KEY },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.photos?.[0]?.src?.large || null;
  } catch {
    return null;
  }
}

function formatFullSummary(summaryMl: string, keyPoints?: string[]): string {
  const cleanSummary = (summaryMl || "").trim();
  const points = Array.isArray(keyPoints)
    ? keyPoints.map((p) => String(p).trim()).filter(Boolean)
    : [];
  if (!points.length) return cleanSummary;
  const bullets = points.map((p) => `• ${p}`).join("\n");
  return `${cleanSummary}\n\nപ്രധാന വിവരങ്ങൾ:\n${bullets}`;
}

function normalizeCategories(primary?: string, list?: unknown): string[] {
  const raw: string[] = [];
  if (typeof primary === "string" && primary.trim()) {
    raw.push(primary.trim().toLowerCase());
  }
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === "string" && item.trim()) {
        raw.push(item.trim().toLowerCase());
      }
    }
  }
  const unique = [...new Set(raw)].filter((s) => ALLOWED_SLUGS.includes(s));
  if (!unique.length) return ["world"];

  // Prevent sports/cinema/tech/entertainment stories from polluting "kerala" or "diaspora"
  const topicOnly = new Set(["sports", "cinema", "entertainment", "technology"]);
  if (topicOnly.has(unique[0])) {
    return [unique[0]];
  }
  return unique.slice(0, 2);
}

serve(async (req) => {
  try {
    const {
      original_headline,
      description,
      source_name,
      original_url,
      published_at,
      source_id,
      image_url,
    } = await req.json();

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // 1. Duplicate URL check
    const { data: existing } = await supabase
      .from("news_articles")
      .select("id")
      .eq("original_url", original_url)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ skipped: true, reason: "duplicate_url" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // 1b. Cross-source near-duplicate headline check (last 24h)
    const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: recentRows } = await supabase
      .from("news_articles")
      .select("original_headline, headline_ml")
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(120);

    if (recentRows?.length && isNearDuplicateHeadline(original_headline, recentRows)) {
      return new Response(
        JSON.stringify({ skipped: true, reason: "cross_source_duplicate" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // 2. Call Google Gemini API
    const aiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Source: ${source_name}\nHeadline: ${original_headline}\nDetails: ${description || ""}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.15,
            maxOutputTokens: 2000,
          },
        }),
      }
    );

    const aiData = await aiRes.json();
    if (!aiRes.ok) {
      throw new Error(aiData?.error?.message || `Gemini HTTP ${aiRes.status}`);
    }

    const rawText = aiData.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const parsed = JSON.parse(rawText);
    const tokens = aiData.usageMetadata?.totalTokenCount ?? 0;

    // 2b. Optional stock image lookup when RSS provides no clean image
    const resolvedImageUrl = isCleanImageUrl(image_url)
      ? image_url
      : (await fetchStockImage(parsed.image_query)) || image_url || null;

    // 3. Generate SEO-friendly slug
    const slug = `${Date.now().toString(36)}-${(original_headline || "news")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60)}`;

    const status = parsed.needs_review ? "flagged" : "published";
    const combinedSummary = formatFullSummary(
      parsed.summary_ml,
      parsed.key_points_ml
    );
    const finalCategories = normalizeCategories(
      parsed.primary_category,
      parsed.categories
    );

    // 4. Insert article into news_articles
    const { data: article, error: insertError } = await supabase
      .from("news_articles")
      .insert({
        slug,
        headline_ml: parsed.headline_ml,
        summary_ml: combinedSummary,
        original_headline,
        original_url,
        image_url: resolvedImageUrl,
        source_id,
        source_name,
        published_at: published_at || new Date().toISOString(),
        region_priority: parsed.region_priority || 1,
        is_breaking: Boolean(parsed.is_breaking) && status === "published",
        status,
        location_entities: parsed.locations || [],
        people_entities: parsed.people || [],
        org_entities: parsed.organizations || [],
      })
      .select()
      .single();

    if (insertError) throw insertError;

    // 5. Link categories cleanly
    if (finalCategories.length) {
      const { data: cats } = await supabase
        .from("news_categories")
        .select("id, slug")
        .in("slug", finalCategories);

      if (cats?.length) {
        await supabase.from("article_categories").delete().eq("article_id", article.id);
        await supabase.from("article_categories").insert(
          cats.map((c) => ({ article_id: article.id, category_id: c.id }))
        );
      }
    }

    // 6. Push to breaking news ticker if flagged breaking
    if (article.is_breaking) {
      await supabase.from("breaking_news").insert({
        article_id: article.id,
        headline_ml: article.headline_ml,
        is_active: true,
      });
    }

    // 7. Log AI usage
    await supabase.from("ai_processing_logs").insert({
      article_id: article.id,
      model: "gemini-3.5-flash-lite",
      tokens_used: tokens,
      estimated_cost_usd: 0,
      status: parsed.needs_review ? "flagged" : "success",
    });

    return new Response(
      JSON.stringify({ success: true, article, categories: finalCategories }),
      { headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
