const SUPABASE_URL = "https://dnvvwkwezhnppdyxigrx.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Xx5lMW6KuXU2Xgd38VrrMA_7xn2ySRW";

const CACHE_KEY = "ml_live_articles_v7";
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const FETCH_LIMIT = 120;
const INITIAL_GRID_COUNT = 24;
const GRID_STEP = 24;

let allArticles = [];
let activeCategory = "all";
let searchQuery = "";
let gridVisibleCount = INITIAL_GRID_COUNT;

const FALLBACK_POOL = {
  "new-zealand": [
    "https://images.unsplash.com/photo-1507699622108-4be3abd695ad?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1469521669194-babb45599def?auto=format&fit=crop&w=900&q=75",
  ],
  australia: [
    "https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1523482580672-f109ba8cb9be?auto=format&fit=crop&w=900&q=75",
  ],
  india: [
    "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1532375810709-75b1da00537c?auto=format&fit=crop&w=900&q=75",
  ],
  politics: [
    "https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1541872703-74c5e44368f9?auto=format&fit=crop&w=900&q=75",
  ],
  kerala: [
    "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1593693397690-362cb9666fc2?auto=format&fit=crop&w=900&q=75",
  ],
  diaspora: [
    "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=900&q=75",
  ],
  sports: [
    "https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1531415074968-036ba1b575da?auto=format&fit=crop&w=900&q=75",
  ],
  cinema: [
    "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=900&q=75",
  ],
  entertainment: [
    "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=900&q=75",
  ],
  technology: [
    "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=900&q=75",
  ],
  jobs: [
    "https://images.unsplash.com/photo-1521737604893-d14cc237f11d?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=900&q=75",
  ],
  education: [
    "https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=900&q=75",
  ],
  economy: [
    "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=900&q=75",
  ],
  business: [
    "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&w=900&q=75",
  ],
  weather: [
    "https://images.unsplash.com/photo-1534088568595-a066f410bcda?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1501630834273-4b5604d2ee31?auto=format&fit=crop&w=900&q=75",
  ],
  health: [
    "https://images.unsplash.com/photo-1505751172876-fa1923c5c528?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=75",
  ],
  world: [
    "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1526778548025-fa2f459cd5c1?auto=format&fit=crop&w=900&q=75",
  ],
  default: [
    "https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1495020689067-958852a7765e?auto=format&fit=crop&w=900&q=75",
    "https://images.unsplash.com/photo-1585829365295-ab7cd400c167?auto=format&fit=crop&w=900&q=75",
  ],
};

const CATEGORY_LABELS = {
  "new-zealand": "NEW ZEALAND",
  australia: "AUSTRALIA",
  kerala: "KERALA",
  india: "INDIA",
  world: "WORLD",
  diaspora: "DIASPORA",
  sports: "SPORTS",
  cinema: "CINEMA",
  entertainment: "ENTERTAINMENT",
  jobs: "JOBS",
  education: "EDUCATION",
  technology: "TECH",
  politics: "POLITICS",
  economy: "ECONOMY",
  business: "BUSINESS",
  weather: "WEATHER",
  health: "HEALTH",
  gulf: "GULF",
  religion: "RELIGION",
  "top-stories": "TOP STORIES",
};

function getCategorySlugs(article) {
  return (article.article_categories || [])
    .map((ac) => ac?.news_categories?.slug)
    .filter(Boolean)
    .map((s) => String(s).toLowerCase());
}

function getPrimaryCategorySlug(article) {
  const slugs = getCategorySlugs(article);
  const preferredOrder = [
    "sports",
    "cinema",
    "entertainment",
    "technology",
    "jobs",
    "education",
    "weather",
    "health",
    "economy",
    "business",
    "politics",
    "new-zealand",
    "australia",
    "kerala",
    "diaspora",
    "india",
    "gulf",
    "religion",
    "world",
    "top-stories",
  ];
  for (const slug of preferredOrder) {
    if (slugs.includes(slug)) return slug;
  }
  return null;
}

function getRegionRank(article) {
  const slugs = getCategorySlugs(article);
  const src = (article.source_name || "").toLowerCase();

  if (slugs.includes("new-zealand") || src.includes("rnz") || src.includes("new zealand")) {
    return 0; // 1st: New Zealand
  }
  if (slugs.includes("australia") || src.includes("abc") || src.includes("australia")) {
    return 1; // 2nd: Australia
  }
  if (
    slugs.includes("kerala") ||
    slugs.includes("diaspora") ||
    src.includes("manorama") ||
    src.includes("mathrubhumi")
  ) {
    return 2; // 3rd: Kerala / Diaspora
  }
  if (
    slugs.includes("india") ||
    slugs.includes("politics") ||
    slugs.includes("business") ||
    slugs.includes("economy")
  ) {
    return 3; // 4th: India & core public affairs
  }
  return 4; // 5th: Sports, Cinema, Tech, World
}

function sortArticlesByPriority(list) {
  return [...(list || [])].sort((a, b) => {
    const rankDiff = getRegionRank(a) - getRegionRank(b);
    if (rankDiff !== 0) return rankDiff;

    const prioDiff = (b.region_priority || 1) - (a.region_priority || 1);
    if (prioDiff !== 0) return prioDiff;

    return new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime();
  });
}

function isCleanImageUrl(url) {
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

function pickFromPool(key, seedStr = "") {
  const pool = FALLBACK_POOL[key] || FALLBACK_POOL.default;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

function getImage(article) {
  if (isCleanImageUrl(article.image_url)) return article.image_url;
  const primary = getPrimaryCategorySlug(article);
  const seed = String(article.id || article.slug || article.headline_ml || "");
  if (primary && FALLBACK_POOL[primary]) return pickFromPool(primary, seed);

  const src = (article.source_name || "").toLowerCase();
  if (src.includes("rnz") || src.includes("new zealand")) return pickFromPool("new-zealand", seed);
  if (src.includes("abc") || src.includes("australia")) return pickFromPool("australia", seed);
  return pickFromPool("default", seed);
}

function getWordSet(article) {
  const text = `${article.headline_ml || ""} ${article.original_headline || ""}`
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return new Set(text.split(/\s+/).filter((w) => w.length >= 3));
}

function isSameStory(setA, setB) {
  if (!setA.size || !setB.size) return false;
  let shared = 0;
  for (const w of setA) {
    if (setB.has(w)) shared++;
  }
  const smaller = Math.min(setA.size, setB.size);
  return shared >= 3 && shared / smaller >= 0.55;
}

function dedupeArticles(list) {
  const kept = [];
  const keptWords = [];

  for (const item of list || []) {
    const words = getWordSet(item);
    const dupIndex = keptWords.findIndex((existingSet) => isSameStory(words, existingSet));

    if (dupIndex === -1) {
      kept.push(item);
      keptWords.push(words);
    } else {
      const existingHasImg = isCleanImageUrl(kept[dupIndex].image_url);
      const itemHasImg = isCleanImageUrl(item.image_url);
      if (!existingHasImg && itemHasImg) {
        kept[dupIndex] = item;
        keptWords[dupIndex] = words;
      }
    }
  }
  return kept;
}

function getExcerpt(summary = "") {
  const clean = String(summary).split("പ്രധാന വിവരങ്ങൾ:")[0].replace(/\s+/g, " ").trim();
  if (clean.length <= 170) return clean;
  return `${clean.slice(0, 167).trim()}...`;
}

function buildExplanationHtml(article) {
  const raw = String(article.summary_ml || "").trim();
  const [bodyPart, pointsPart] = raw.split("പ്രധാന വിവരങ്ങൾ:");
  const paragraphs = bodyPart
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const bodyHtml = paragraphs.length
    ? paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("")
    : `<p>${escapeHtml(raw)}</p>`;

  const bullets = (pointsPart || "")
    .split("\n")
    .map((line) => line.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean);

  const pointsHtml = bullets.length
    ? `<div class="explanation-points"><h4>പ്രധാന വിവരങ്ങൾ</h4><ul>${bullets
        .map((b) => `<li>${escapeHtml(b)}</li>`)
        .join("")}</ul></div>`
    : "";

  const primary = getPrimaryCategorySlug(article);
  const contextLine = `<p class="explanation-meta-note"><strong>ഉറവിടം:</strong> ${escapeHtml(
    article.source_name || "അജ്ഞാതം"
  )} • <strong>വിഭാഗം:</strong> ${escapeHtml(
    (primary && CATEGORY_LABELS[primary]) || "GENERAL"
  )}</p>`;

  return `${bodyHtml}${pointsHtml}${contextLine}`;
}

function getRegionBadge(article) {
  const primary = getPrimaryCategorySlug(article);
  if (primary && CATEGORY_LABELS[primary]) {
    const cssClass =
      primary === "kerala" || primary === "diaspora"
        ? "region-pill kerala"
        : primary === "new-zealand" || primary === "australia"
          ? "region-pill"
          : "region-pill world";
    return `<span class="${cssClass}">${CATEGORY_LABELS[primary]}</span>`;
  }

  const p = article.region_priority || 1;
  if (p === 3) {
    const src = (article.source_name || "").toLowerCase();
    const label = src.includes("abc") || src.includes("australia") ? "AUSTRALIA" : "NEW ZEALAND";
    return `<span class="region-pill">${label}</span>`;
  }
  if (p === 2) return `<span class="region-pill kerala">KERALA / DIASPORA</span>`;
  return `<span class="region-pill world">WORLD</span>`;
}

function timeAgo(iso) {
  if (!iso) return "";
  const mins = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} മി. മുൻപ്`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} മണി. മുൻപ്`;
  return `${Math.floor(hrs / 24)} ദി. മുൻപ്`;
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateHeader() {
  const el = document.getElementById("liveDate");
  if (!el) return;
  el.textContent = new Intl.DateTimeFormat("en-NZ", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Pacific/Auckland",
  }).format(new Date());
}

function checkSharedArticleFromUrl() {
  const sharedId = new URLSearchParams(window.location.search).get("article");
  if (!sharedId) return;
  const match = allArticles.find(
    (a) => String(a.id) === String(sharedId) || String(a.slug) === String(sharedId)
  );
  if (match) openModal(match.id);
}

async function querySupabaseArticles(includeOriginalHeadline = true) {
  const cols = includeOriginalHeadline
    ? "id,slug,headline_ml,original_headline,summary_ml,original_url,image_url,source_name,published_at,region_priority,is_breaking,article_categories(news_categories(slug,name_ml))"
    : "id,slug,headline_ml,summary_ml,original_url,image_url,source_name,published_at,region_priority,is_breaking,article_categories(news_categories(slug,name_ml))";

  const url = `${SUPABASE_URL}/rest/v1/news_articles?select=${encodeURIComponent(
    cols
  )}&status=eq.published&order=published_at.desc,region_priority.desc&limit=${FETCH_LIMIT}`;

  return fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      "Cache-Control": "no-cache",
    },
  });
}

async function fetchArticles(force = false) {
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (cached?.data?.length) {
        allArticles = dedupeArticles(cached.data);
        renderAll();
        checkSharedArticleFromUrl();
        if (Date.now() - cached.ts < CACHE_TTL_MS) return;
      }
    } catch (_) {}
  }

  try {
    let res = await querySupabaseArticles(true);
    if (!res.ok && res.status === 400) {
      res = await querySupabaseArticles(false);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    allArticles = dedupeArticles(data || []);
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: allArticles }));
    const updatedEl = document.getElementById("lastUpdatedText");
    if (updatedEl) {
      updatedEl.textContent = `Last updated: ${new Date().toLocaleTimeString("en-NZ")}`;
    }
    renderAll();
    checkSharedArticleFromUrl();
  } catch (err) {
    console.error("Failed to fetch articles:", err);
    const leadEl = document.getElementById("leadStoryContainer");
    if (leadEl && !allArticles.length) {
      leadEl.innerHTML =
        `<div class="empty-state">വാർത്തകൾ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല. <code>SUPABASE_ANON_KEY</code> പരിശോധിക്കുക.</div>`;
    }
  }
}

function getFilteredArticles() {
  return allArticles.filter((a) => {
    const matchesSearch =
      !searchQuery ||
      (a.headline_ml || "").toLowerCase().includes(searchQuery) ||
      (a.summary_ml || "").toLowerCase().includes(searchQuery) ||
      (a.source_name || "").toLowerCase().includes(searchQuery);

    if (!matchesSearch) return false;
    if (activeCategory === "all") return true;

    const slugs = getCategorySlugs(a);
    const src = (a.source_name || "").toLowerCase();

    if (activeCategory === "new-zealand") {
      return slugs.includes("new-zealand") || src.includes("rnz");
    }
    if (activeCategory === "australia") {
      return slugs.includes("australia") || src.includes("abc");
    }
    if (activeCategory === "kerala") {
      return slugs.includes("kerala");
    }
    if (activeCategory === "jobs") {
      return slugs.includes("jobs") || src.includes("career") || src.includes("jobs");
    }
    if (activeCategory === "cinema") {
      return slugs.includes("cinema") || slugs.includes("entertainment");
    }
    return slugs.includes(activeCategory);
  });
}

function ensureLoadMoreButton(gridEl, remainingCount) {
  const parent = gridEl?.parentElement;
  if (!parent) return;

  let wrap = document.getElementById("loadMoreWrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.id = "loadMoreWrap";
    wrap.className = "load-more-wrap";
    parent.appendChild(wrap);
  }

  if (remainingCount <= 0) {
    wrap.innerHTML = "";
    return;
  }

  wrap.innerHTML = `
    <button id="loadMoreBtn" class="btn-load-more" type="button">
      കൂടുതൽ വാർത്തകൾ കാണുക (${remainingCount} ബാക്കി)
    </button>
  `;

  const btn = document.getElementById("loadMoreBtn");
  if (btn) {
    btn.onclick = () => {
      gridVisibleCount += GRID_STEP;
      renderAll();
    };
  }
}

function renderAll() {
  const deduped = dedupeArticles(getFilteredArticles());
  const isHomeAll = activeCategory === "all" && !searchQuery;
  const filtered = isHomeAll ? sortArticlesByPriority(deduped) : deduped;
  const prioritizedAll = sortArticlesByPriority(allArticles);

  const tickerEl = document.getElementById("tickerContent");
  if (tickerEl) {
    const breakingList = prioritizedAll.filter((a) => a.is_breaking);
    const tickerSource = breakingList.length ? breakingList : prioritizedAll.slice(0, 10);
    const tickerItems = tickerSource
      .map((a) => `● ${escapeHtml(a.headline_ml)}`)
      .join("   &nbsp;&nbsp;&nbsp;   ");
    tickerEl.innerHTML = tickerItems
      ? `${tickerItems}   &nbsp;&nbsp;&nbsp;   ${tickerItems}`
      : "വാർത്തകൾ ലഭ്യമല്ല.";

    const seconds = Math.max(90, Math.min(260, Math.round(tickerItems.length * 0.22)));
    tickerEl.style.animationDuration = `${seconds}s`;
  }

  const leadEl = document.getElementById("leadStoryContainer");
  if (leadEl) {
    if (filtered.length > 0) {
      const lead = filtered[0];
      const leadFallback = pickFromPool(getPrimaryCategorySlug(lead) || "default", String(lead.id || ""));
      leadEl.innerHTML = `
        <article class="lead-card" data-id="${lead.id}">
          <img class="lead-img" src="${escapeHtml(getImage(lead))}" alt="${escapeHtml(lead.headline_ml)}" onerror="this.onerror=null;this.src='${leadFallback}'" />
          <div class="lead-body">
            <div class="meta-row">
              ${getRegionBadge(lead)}
              <span>${escapeHtml(lead.source_name || "")}</span>
              <span>• ${timeAgo(lead.published_at)}</span>
            </div>
            <h1 class="lead-title">${escapeHtml(lead.headline_ml)}</h1>
            <p class="lead-summary">${escapeHtml(getExcerpt(lead.summary_ml))}</p>
          </div>
        </article>`;
    } else {
      leadEl.innerHTML = `<div class="empty-state">ഈ വിഭാഗത്തിൽ നിലവിൽ വാർത്തകൾ ഇല്ല.</div>`;
    }
  }

  const leftRailEl = document.getElementById("leftRailList");
  if (leftRailEl) {
    const briefsSource = isHomeAll ? filtered.slice(1, 5) : prioritizedAll.slice(0, 4);
    leftRailEl.innerHTML = briefsSource
      .map((a) => {
        const thumbFallback = pickFromPool(getPrimaryCategorySlug(a) || "default", String(a.id || ""));
        return `
        <article class="brief-item" data-id="${a.id}">
          <img class="brief-thumb" loading="lazy" src="${escapeHtml(getImage(a))}" alt="${escapeHtml(a.headline_ml)}" onerror="this.onerror=null;this.src='${thumbFallback}'" />
          <div>
            <h4>${escapeHtml(a.headline_ml)}</h4>
            <div class="meta-row">
              ${getRegionBadge(a)}
              <span>${timeAgo(a.published_at)}</span>
            </div>
          </div>
        </article>`;
      })
      .join("");
  }

  const gridEl = document.getElementById("mainNewsGrid");
  if (gridEl) {
    const gridStart = isHomeAll ? 5 : 1;
    const gridPool = filtered.slice(gridStart);
    const rest = gridPool.slice(0, gridVisibleCount);

    gridEl.innerHTML = rest
      .map((a) => {
        const cardFallback = pickFromPool(getPrimaryCategorySlug(a) || "default", String(a.id || ""));
        return `
        <article class="news-card" data-id="${a.id}">
          <img loading="lazy" src="${escapeHtml(getImage(a))}" alt="${escapeHtml(a.headline_ml)}" onerror="this.onerror=null;this.src='${cardFallback}'" />
          <div class="news-card-body">
            <div class="meta-row">
              ${getRegionBadge(a)}
              <span>${timeAgo(a.published_at)}</span>
            </div>
            <h3>${escapeHtml(a.headline_ml)}</h3>
            <p>${escapeHtml(getExcerpt(a.summary_ml))}</p>
          </div>
        </article>`;
      })
      .join("");

    ensureLoadMoreButton(gridEl, Math.max(0, gridPool.length - rest.length));
  }

  const rightRailEl = document.getElementById("rightRailList");
  if (rightRailEl) {
    rightRailEl.innerHTML = prioritizedAll
      .slice(0, 12)
      .map(
        (a, i) => `
        <article class="numbered-item" data-id="${a.id}">
          <span class="num-badge">${i + 1}</span>
          <h4>${escapeHtml(a.headline_ml)}</h4>
        </article>`
      )
      .join("");
  }
}

function wireShareControls(article) {
  const shareUrl = `${window.location.origin}${window.location.pathname}?article=${encodeURIComponent(article.id)}`;
  const shareTitle = article.headline_ml || article.original_headline || "News Collective Malayalam";
  const excerpt = getExcerpt(article.summary_ml).slice(0, 150);
  const shareText = `${shareTitle}\n${excerpt}`;

  const waBtn = document.getElementById("shareWhatsappBtn");
  const fbBtn = document.getElementById("shareFacebookBtn");
  const copyBtn = document.getElementById("copyLinkBtn");
  const nativeBtn = document.getElementById("shareNativeBtn");

  if (waBtn) {
    waBtn.href = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
  }
  if (fbBtn) {
    fbBtn.href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
  }
  if (copyBtn) {
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(`${shareTitle}\n${shareUrl}`);
        copyBtn.textContent = "Copied ✓";
        setTimeout(() => (copyBtn.textContent = "Copy Link"), 2000);
      } catch (_) {
        prompt("Copy link:", shareUrl);
      }
    };
  }
  if (nativeBtn) {
    if (navigator.share) {
      nativeBtn.style.display = "inline-flex";
      nativeBtn.onclick = () => navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
    } else {
      nativeBtn.style.display = "none";
    }
  }
}

function openModal(articleId) {
  const article = allArticles.find((a) => String(a.id) === String(articleId));
  if (!article) return;

  const modalFallback = pickFromPool(getPrimaryCategorySlug(article) || "default", String(article.id || ""));
  const imgWrap = document.getElementById("modalImageWrap");
  if (imgWrap) {
    imgWrap.innerHTML = `<img src="${escapeHtml(
      getImage(article)
    )}" alt="${escapeHtml(article.headline_ml)}" onerror="this.onerror=null;this.src='${modalFallback}'" />`;
  }
  const metaEl = document.getElementById("modalMeta");
  if (metaEl) {
    metaEl.innerHTML = `${getRegionBadge(article)} <span>${escapeHtml(
      article.source_name || ""
    )}</span> • <span>${timeAgo(article.published_at)}</span>`;
  }
  const headlineEl = document.getElementById("modalHeadline");
  if (headlineEl) headlineEl.textContent = article.headline_ml || "";

  const summaryEl = document.getElementById("modalSummary");
  if (summaryEl) summaryEl.innerHTML = buildExplanationHtml(article);

  const sourceLink = document.getElementById("modalSourceLink");
  if (sourceLink) {
    sourceLink.href = article.original_url || "#";
    sourceLink.textContent = article.source_name
      ? `Read full story on ${article.source_name} ↗`
      : "Read original ↗";
  }

  wireShareControls(article);
  const modalEl = document.getElementById("readerModal");
  if (modalEl) modalEl.hidden = false;
}

function closeModal() {
  const modalEl = document.getElementById("readerModal");
  if (modalEl) modalEl.hidden = true;
}

function initApp() {
  document.addEventListener("click", (e) => {
    const card = e.target.closest("[data-id]");
    if (card) openModal(card.dataset.id);
  });

  document.getElementById("categoryTabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".cat-tab");
    if (!btn) return;
    document.querySelectorAll(".cat-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeCategory = btn.dataset.cat;
    gridVisibleCount = INITIAL_GRID_COUNT;
    const titleEl = document.getElementById("mainFeedTitle");
    if (titleEl) titleEl.textContent = btn.textContent;
    renderAll();
  });

  document.getElementById("searchInput")?.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    gridVisibleCount = INITIAL_GRID_COUNT;
    renderAll();
  });

  document.getElementById("refreshBtn")?.addEventListener("click", () => fetchArticles(true));
  document.getElementById("modalClose")?.addEventListener("click", closeModal);
  document.getElementById("readerModal")?.addEventListener("click", (e) => {
    if (e.target.id === "readerModal") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  formatDateHeader();
  fetchArticles();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
