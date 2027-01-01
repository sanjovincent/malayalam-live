const SUPABASE_URL = "https://dnvvwkwezhnppdyxigrx.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Xx5lMW6KuXU2Xgd38VrrMA_7xn2ySRW"; // Replace with your public anon/publishable key

const CACHE_KEY = "ml_live_articles_v1";
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

let allArticles = [];
let activeCategory = "all";
let searchQuery = "";

const FALLBACK_IMAGES = {
  nz: "https://images.unsplash.com/photo-1507699622108-4be3abd695ad?auto=format&fit=crop&w=900&q=75",
  au: "https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&w=900&q=75",
  default: "https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=75",
};

function getImage(article) {
  if (article.image_url) return article.image_url;
  const src = (article.source_name || "").toLowerCase();
  if (src.includes("rnz") || src.includes("new zealand")) return FALLBACK_IMAGES.nz;
  if (src.includes("abc") || src.includes("australia")) return FALLBACK_IMAGES.au;
  return FALLBACK_IMAGES.default;
}

function getRegionBadge(article) {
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
  el.textContent = new Intl.DateTimeFormat("en-NZ", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Pacific/Auckland",
  }).format(new Date());
}

async function fetchArticles(force = false) {
  // Instant render from cache first
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (cached?.data?.length) {
        allArticles = cached.data;
        renderAll();
        if (Date.now() - cached.ts < CACHE_TTL_MS) return;
      }
    } catch (_) {}
  }

  try {
    const select =
      "id,slug,headline_ml,summary_ml,original_url,image_url,source_name,published_at,region_priority,is_breaking,article_categories(news_categories(slug,name_ml))";
    const url = `${SUPABASE_URL}/rest/v1/news_articles?select=${encodeURIComponent(
      select
    )}&status=eq.published&order=region_priority.desc,published_at.desc&limit=40`;

    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    allArticles = data || [];
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: allArticles }));
    document.getElementById("lastUpdatedText").textContent = `Last updated: ${new Date().toLocaleTimeString("en-NZ")}`;
    renderAll();
  } catch (err) {
    console.error("Failed to fetch articles:", err);
    if (!allArticles.length) {
      document.getElementById("leadStoryContainer").innerHTML =
        `<div class="brief-item">വാർത്തകൾ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല. <code>SUPABASE_ANON_KEY</code> പരിശോധിക്കുക.</div>`;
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

    const slugs = (a.article_categories || [])
      .map((ac) => ac.news_categories?.slug)
      .filter(Boolean);

    if (activeCategory === "new-zealand") {
      return slugs.includes("new-zealand") || (a.source_name || "").toLowerCase().includes("rnz");
    }
    if (activeCategory === "australia") {
      return slugs.includes("australia") || (a.source_name || "").toLowerCase().includes("abc");
    }
    return slugs.includes(activeCategory);
  });
}

function renderAll() {
  const filtered = getFilteredArticles();

  // Ticker
  const tickerItems = (allArticles.filter((a) => a.is_breaking).length
    ? allArticles.filter((a) => a.is_breaking)
    : allArticles.slice(0, 6)
  )
    .map((a) => `● ${escapeHtml(a.headline_ml)}`)
    .join("   &nbsp;&nbsp;&nbsp;   ");
  document.getElementById("tickerContent").innerHTML = `${tickerItems}   &nbsp;&nbsp;&nbsp;   ${tickerItems}`;

  // Lead Story
  const leadEl = document.getElementById("leadStoryContainer");
  if (filtered.length > 0) {
    const lead = filtered[0];
    leadEl.innerHTML = `
      <article class="lead-card" data-id="${lead.id}">
        <img class="lead-img" src="${escapeHtml(getImage(lead))}" alt="${escapeHtml(lead.headline_ml)}" onerror="this.src='${FALLBACK_IMAGES.default}'" />
        <div class="lead-body">
          <div class="meta-row">
            ${getRegionBadge(lead)}
            <span>${escapeHtml(lead.source_name || "")}</span>
            <span>• ${timeAgo(lead.published_at)}</span>
          </div>
          <h1 class="lead-title">${escapeHtml(lead.headline_ml)}</h1>
          <p class="lead-summary">${escapeHtml(lead.summary_ml)}</p>
        </div>
      </article>`;
  } else {
    leadEl.innerHTML = `<div class="brief-item">ഈ വിഭാഗത്തിൽ നിലവിൽ വാർത്തകൾ ഇല്ല.</div>`;
  }

  // Center Grid
  const gridEl = document.getElementById("mainNewsGrid");
  const rest = filtered.slice(1, 13);
  gridEl.innerHTML = rest
    .map(
      (a) => `
      <article class="news-card" data-id="${a.id}">
        <img loading="lazy" src="${escapeHtml(getImage(a))}" alt="${escapeHtml(a.headline_ml)}" onerror="this.src='${FALLBACK_IMAGES.default}'" />
        <div class="news-card-body">
          <div class="meta-row">
            ${getRegionBadge(a)}
            <span>${timeAgo(a.published_at)}</span>
          </div>
          <h3>${escapeHtml(a.headline_ml)}</h3>
          <p>${escapeHtml(a.summary_ml)}</p>
        </div>
      </article>`
    )
    .join("");

  // Left Rail: NZ / AU Briefs
  const nzAu = allArticles.filter((a) => (a.region_priority || 1) === 3).slice(0, 7);
  document.getElementById("leftRailList").innerHTML = (nzAu.length ? nzAu : allArticles.slice(0, 7))
    .map(
      (a) => `
      <article class="brief-item" data-id="${a.id}">
        <div class="meta-row">
          ${getRegionBadge(a)}
          <span>${timeAgo(a.published_at)}</span>
        </div>
        <h4>${escapeHtml(a.headline_ml)}</h4>
      </article>`
    )
    .join("");

  // Right Rail: Numbered Top Headlines
  document.getElementById("rightRailList").innerHTML = allArticles
    .slice(0, 8)
    .map(
      (a, i) => `
      <article class="numbered-item" data-id="${a.id}">
        <span class="num-badge">${i + 1}</span>
        <h4>${escapeHtml(a.headline_ml)}</h4>
      </article>`
    )
    .join("");
}

function openModal(articleId) {
  const article = allArticles.find((a) => String(a.id) === String(articleId));
  if (!article) return;

  document.getElementById("modalImageWrap").innerHTML = `<img src="${escapeHtml(
    getImage(article)
  )}" alt="${escapeHtml(article.headline_ml)}" onerror="this.src='${FALLBACK_IMAGES.default}'" />`;
  document.getElementById("modalMeta").innerHTML = `${getRegionBadge(article)} <span>${escapeHtml(
    article.source_name || ""
  )}</span> • <span>${timeAgo(article.published_at)}</span>`;
  document.getElementById("modalHeadline").textContent = article.headline_ml || "";
  document.getElementById("modalSummary").textContent = article.summary_ml || "";
  const sourceLink = document.getElementById("modalSourceLink");
        sourceLink.href = article.original_url || "#";
        sourceLink.textContent = article.source_name
            ? `Read full story on ${article.source_name} ↗`
            : "Read original ↗";
  document.getElementById("readerModal").hidden = false;
}

function closeModal() {
  document.getElementById("readerModal").hidden = true;
}

// Event Listeners
document.addEventListener("click", (e) => {
  const card = e.target.closest("[data-id]");
  if (card) openModal(card.dataset.id);
});

document.getElementById("categoryTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".cat-tab");
  if (!btn) return;
  document.querySelectorAll(".cat-tab").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  activeCategory = btn.dataset.cat;
  document.getElementById("mainFeedTitle").textContent = btn.textContent;
  renderAll();
});

document.getElementById("searchInput").addEventListener("input", (e) => {
  searchQuery = e.target.value.trim().toLowerCase();
  renderAll();
});

document.getElementById("refreshBtn").addEventListener("click", () => fetchArticles(true));
document.getElementById("modalClose").addEventListener("click", closeModal);
document.getElementById("readerModal").addEventListener("click", (e) => {
  if (e.target.id === "readerModal") closeModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});

formatDateHeader();
fetchArticles();
