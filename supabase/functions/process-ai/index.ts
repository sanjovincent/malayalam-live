import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
const SUPABASE_URL =
  Deno.env.get("ML_SUPABASE_URL") || Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("ML_SERVICE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const SYSTEM_PROMPT = `You are a senior Malayalam news editor for "Malayalam Live", a digital newspaper primarily serving Malayali readers in New Zealand and Australia.

STRICT EDITORIAL RULES:
1. Never invent facts, numbers, quotes, or dates. Maintain neutral journalism. Only use facts present in the provided headline and details.
2. Preserve allegations as allegations ("ആരോപിച്ചു", "പറയപ്പെടുന്നു", etc.).
3. Write an original, clear Malayalam headline (max 15 words) that readers immediately understand.
4. Write a detailed, factual Malayalam report of 180 to 300 words divided into 3–4 short paragraphs (what happened, who is involved, key figures/context, and why it matters). Avoid overly stiff textbook Malayalam.
5. Include 2 to 3 short key_points_ml takeaways (only facts from the source).
6. For New Zealand & Australia stories, clearly highlight practical impact on residents/migrants (visas, immigration, jobs, cost of living, housing, education, weather alerts, public transport, flights to India/Kerala) ONLY when mentioned in the source.
7. Keep official NZ/AU abbreviations clear on first mention (e.g., INZ, PR, AEWV, RBNZ, RBA, ATO, Medicare).
8. Assign 1 to 3 category slugs from:
   top-stories, new-zealand, australia, diaspora, kerala, india, world, jobs, education, weather, economy, business, politics, technology, health, sports, cinema, entertainment, gulf, religion.
9. Set "region_priority":
   - 3 if the story is primarily about New Zealand or Australia.
   - 2 if the story is about Indian diaspora, Kerala, or major India news.
   - 1 for all other global news.
10. Set "needs_review": true if the story involves unverified claims, sensitive legal/communal allegations, or missing key facts.
11. Return strictly valid JSON matching:
{
  "headline_ml": "string",
  "summary_ml": "string",
  "key_points_ml": ["string"],
  "categories": ["slug"],
  "region_priority": 1 | 2 | 3,
  "locations": ["string"],
  "people": ["string"],
  "organizations": ["string"],
  "is_breaking": boolean,
  "needs_review": boolean
}`;

function formatFullSummary(summaryMl: string, keyPoints?: string[]): string {
  const cleanSummary = (summaryMl || "").trim();
  const points = Array.isArray(keyPoints)
    ? keyPoints.map((p) => String(p).trim()).filter(Boolean)
    : [];
  if (!points.length) return cleanSummary;
  const bullets = points.map((p) => `• ${p}`).join("\n");
  return `${cleanSummary}\n\nപ്രധാന വിവരങ്ങൾ:\n${bullets}`;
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
            temperature: 0.25,
            maxOutputTokens: 1400,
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

    // 4. Insert article into news_articles
    const { data: article, error: insertError } = await supabase
      .from("news_articles")
      .insert({
        slug,
        headline_ml: parsed.headline_ml,
        summary_ml: combinedSummary,
        original_headline,
        original_url,
        image_url,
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

    // 5. Link categories
    if (parsed.categories?.length) {
      const { data: cats } = await supabase
        .from("news_categories")
        .select("id, slug")
        .in("slug", parsed.categories);

      if (cats?.length) {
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

    return new Response(JSON.stringify({ success: true, article }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
