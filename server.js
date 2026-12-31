const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { getStore, getDeployStore } = require("@netlify/blobs");

const app = express();
const PORT = process.env.PORT || 3000;
const IS_NETLIFY = !!process.env.AWS_LAMBDA_FUNCTION_NAME;
const ADMIN_PW = (process.env.ADMIN_PASSWORD || (IS_NETLIFY ? "" : "admin")).trim();
const DJ_PW = (process.env.DJ_PASSWORD || "").trim();
const ART_PW = (process.env.ART_PASSWORD || "").trim();
const SESSION_SECRET = process.env.SESSION_SECRET || "ompu-bar-secret-" + (ADMIN_PW || "fallback");
const ADMIN_COOKIE = "ompu_admin";
const LANG_COOKIE = "ompu_lang";
const ROOT_DIR = __dirname;
const USE_BLOBS = IS_NETLIFY || process.env.USE_NETLIFY_BLOBS === "true";

function getDataStore() {
  if (!USE_BLOBS) return getStore("ompu-data");
  if (process.env.IS_PRODUCTION === "false") {
    try {
      const opts = process.env.BLOBS_REGION ? { region: process.env.BLOBS_REGION } : {};
      return getDeployStore("ompu-data", opts);
    } catch (e) {
      console.error("ompu: deploy data store unavailable:", e.message);
      return null;
    }
  }
  return getStore("ompu-data");
}
function getImageStore() {
  if (!USE_BLOBS) return getStore("ompu-images");
  if (process.env.IS_PRODUCTION === "false") {
    try {
      const opts = process.env.BLOBS_REGION ? { region: process.env.BLOBS_REGION } : {};
      return getDeployStore("ompu-images", opts);
    } catch (e) {
      console.error("ompu: deploy image store unavailable:", e.message);
      return null;
    }
  }
  return getStore("ompu-images");
}
function getBackupStore() {
  if (!USE_BLOBS) return getStore("ompu-backups");
  if (process.env.IS_PRODUCTION === "false") {
    try {
      const opts = process.env.BLOBS_REGION ? { region: process.env.BLOBS_REGION } : {};
      return getDeployStore("ompu-backups", opts);
    } catch (e) {
      console.error("ompu: deploy backup store unavailable:", e.message);
      return null;
    }
  }
  return getStore("ompu-backups");
}

function uploadName(file) {
  return Date.now() + "-" + path.basename(file.originalname).replace(/\s+/g, "-");
}

const upload = multer({
  storage: USE_BLOBS
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: path.join(ROOT_DIR, "public/images"),
        filename: (_req, file, cb) => cb(null, uploadName(file)),
      }),
});

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Admin-managed text: escape everything, render [Label](http(s)://… or /path) as safe links.
// Unsafe schemes and malformed links stay escaped plain text.
const SAFE_LINK = /\[([^\]]+)\]\(((?:https?:\/\/[^\s)]+|\/(?![/\\])[^\s)]*))\)/gi;

function safeRichText(text) {
  const raw = text == null ? "" : String(text);
  let html = "";
  let last = 0;
  for (const m of raw.matchAll(SAFE_LINK)) {
    html += escapeHtml(raw.slice(last, m.index));
    html += `<a href="${escapeHtml(m[2])}" target="_blank" rel="noopener noreferrer">${escapeHtml(m[1])}</a>`;
    last = m.index + m[0].length;
  }
  html += escapeHtml(raw.slice(last));
  return html.replace(/\n/g, "<br>");
}

function parsePrice(val) {
  if (!val && val !== 0) return null;
  const num = parseFloat(String(val).replace(",", "."));
  return isNaN(num) ? null : num;
}

function formatPrice(val) {
  if (val == null) return "";
  const num = Number(val);
  if (isNaN(num)) return "";
  if (num % 1 === 0) return String(num);
  return num.toFixed(2).replace(".", ",");
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function renderHomeContent(content) {
  const lines = content.split("\n");
  let html = "";
  let inSection = false;
  let i = 0;

  while (i < lines.length) {
    let line = lines[i];

    if (line.startsWith("## ")) {
      if (inSection) html += '</section>\n';
      html += '<section class="section reveal">\n';
      html += `  <h2 class="section-title">${safeRichText(line.slice(3).trim())}</h2>\n`;
      inSection = true;
      i++;
      continue;
    }

    if (line.trim() === "") {
      i++;
      continue;
    }

    let paraLines = [];
    while (i < lines.length && lines[i].trim() !== "" && !lines[i].startsWith("## ")) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const paraText = paraLines.join(" ");
    html += renderParagraph(paraText);
  }

  if (inSection) html += '</section>\n';
  return html;
}

function renderParagraph(text) {
  const linkMatch = text.match(/^\[([^\]]+)\]\(((?:https?:\/\/[^\s)]+|\/(?![/\\])[^\s)]*))\)$/i);
  if (linkMatch) {
    const label = linkMatch[1];
    const href = linkMatch[2];
    return `  <p style="margin-top:1.5rem">\n    <a href="${escapeHtml(href)}" class="nav-link" style="font-size:0.85rem" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>\n  </p>\n`;
  }
  return `  <p class="section-text">${safeRichText(text)}</p>\n`;
}

const STRINGS = {
  en: {
    "nav.drinks": "Drinks",
    "nav.djs": "DJs",
    "nav.art": "Art",
    "nav.language": "Language",
    "lang.en": "English",
    "lang.fi": "Finnish",
    "home.title": "Home",
    "drinks.title": "Drinks",
    "drinks.tab.beerCiderOthers": "Beer, Cider &amp; Others",
    "drinks.tab.wine": "Wine",
    "drinks.tab.spirits": "Hard Spirits",
    "drinks.tab.cocktails": "Cocktails",
    "drink.category.beer": "Beer",
    "drink.category.cider": "Cider",
    "drink.category.others": "Others",
    "drink.category.wine": "Wine",
    "drink.category.spirits": "Spirits",
    "drink.category.cocktails": "Cocktails",
    "djs.title": "DJs",
    "djs.heading": "Lineup",
    "djs.upcoming": "Upcoming",
    "djs.empty": "No upcoming sets. Check back soon.",
    "djs.past": "Past Sets",
    "art.title": "Art",
    "art.artists": "Artists",
    "art.artworks": "Artworks",
    "art.empty": "No artworks yet.",
  },
  fi: {
    "nav.drinks": "Juomat",
    "nav.djs": "DJ:t",
    "nav.art": "Taide",
    "nav.language": "Kieli",
    "lang.en": "englanti",
    "lang.fi": "suomi",
    "home.title": "Etusivu",
    "drinks.title": "Juomat",
    "drinks.tab.beerCiderOthers": "Olut, siideri ja muut",
    "drinks.tab.wine": "Viini",
    "drinks.tab.spirits": "Väkevät viinat",
    "drinks.tab.cocktails": "Cocktailit",
    "drink.category.beer": "Olut",
    "drink.category.cider": "Siideri",
    "drink.category.others": "Muut",
    "drink.category.wine": "Viini",
    "drink.category.spirits": "Väkevät",
    "drink.category.cocktails": "Cocktailit",
    "djs.title": "DJ:t",
    "djs.heading": "Ohjelma",
    "djs.upcoming": "Tulossa",
    "djs.empty": "Ei tulevia settejä. Tarkista myöhemmin uudelleen.",
    "djs.past": "Menneet setit",
    "art.title": "Taide",
    "art.artists": "Taiteilijat",
    "art.artworks": "Teokset",
    "art.empty": "Ei teoksia vielä.",
  },
};

function getLang(req) {
  return getCookie(req, LANG_COOKIE) === "fi" ? "fi" : "en";
}

function translate(lang, key, fallback) {
  return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || fallback || key;
}

// --- Data helpers ---

function dataPath(name) {
  return path.join(ROOT_DIR, "data", `${name}.json`);
}

function readLocalData(name) {
  return JSON.parse(fs.readFileSync(dataPath(name), "utf-8"));
}

async function loadData(name) {
  if (!USE_BLOBS) return readLocalData(name);

  const store = getDataStore();
  if (!store) return readLocalData(name);
  const key = `${name}.json`;
  const data = await store.get(key, { type: "json" });
  if (data !== null) return data;

  const seed = readLocalData(name);
  await store.setJSON(key, seed);
  return seed;
}

async function saveData(name, data) {
  if (USE_BLOBS) {
    const store = getDataStore();
    if (!store) return;
    await store.setJSON(`${name}.json`, data);
    return;
  }

  fs.writeFileSync(dataPath(name), JSON.stringify(data, null, 2));
}

function loadDrinks() {
  return loadData("drinks");
}
function saveDrinks(data) {
  return saveData("drinks", data);
}
function loadDJs() {
  return loadData("djs");
}
function saveDJs(data) {
  return saveData("djs", data);
}
function loadArtworks() {
  return loadData("artworks");
}
function saveArtworks(data) {
  return saveData("artworks", data);
}
function loadArtists() {
  return loadData("artists");
}
function saveArtists(data) {
  return saveData("artists", data);
}
function loadSite() {
  return loadData("site");
}
function saveSite(data) {
  return saveData("site", data);
}

// Bundled data/site.json is the seed/default source (never hardcoded in code).
const SITE_SEED = readLocalData("site");

function hasText(value) {
  return typeof value === "string" && value.trim() !== "";
}

function resolveTextField(item, field, lang, seed) {
  const fiKey = field + "_fi";
  if (!Object.prototype.hasOwnProperty.call(item, fiKey)) {
    const shared = hasText(item[field]) ? item[field] : "";
    if (shared) return shared;
    return seed ? resolveTextField(seed, field, lang, null) : "";
  }
  const en = hasText(item[field]) ? item[field] : "";
  const fi = hasText(item[fiKey]) ? item[fiKey] : "";
  return lang === "fi" ? (fi || en || "") : (en || fi || "");
}

function siteText(site, field, lang) {
  return resolveTextField(site, field, lang, SITE_SEED);
}

function localizedText(item, field, lang) {
  return resolveTextField(item, field, lang, null);
}

function editTextField(item, field, lang, seed) {
  const fiKey = field + "_fi";
  if (Object.prototype.hasOwnProperty.call(item, fiKey)) {
    const raw = item[lang === "fi" ? fiKey : field];
    return typeof raw === "string" ? raw : "";
  }
  const shared = hasText(item[field]) ? item[field] : "";
  if (shared) return lang === "en" ? shared : "";
  if (seed) {
    if (Object.prototype.hasOwnProperty.call(seed, fiKey)) {
      const raw = seed[lang === "fi" ? fiKey : field];
      return typeof raw === "string" ? raw : "";
    }
    if (lang === "en" && typeof seed[field] === "string") return seed[field];
  }
  return "";
}

function saveTextField(item, field, body) {
  const fiKey = field + "_fi";
  const hasEn = Object.prototype.hasOwnProperty.call(body, field);
  const hasFi = Object.prototype.hasOwnProperty.call(body, fiKey);
  if (hasEn) item[field] = (body[field] || "").trim();
  if (hasFi) item[fiKey] = (body[fiKey] || "").trim();
}

function requiredTextError(body, fields) {
  for (const [field, label] of fields) {
    if (!hasText(body[field]) && !hasText(body[field + "_fi"])) {
      return `${label} is required in English or Finnish.`;
    }
  }
  return null;
}

function nextId(list) {
  return list.length ? Math.max(...list.map((x) => x.id)) + 1 : 1;
}
async function snapshotBlobs() {
  if (!USE_BLOBS) return;
  const store = getBackupStore();
  if (!store) return;
  try {
    const [drinks, djs, artworks, artists, site] = await Promise.all([
      loadDrinks(), loadDJs(), loadArtworks(), loadArtists(), loadSite()
    ]);
    const bundle = { drinks, djs, artworks, artists, site, timestamp: new Date().toISOString() };
    const key = new Date().toISOString().replace(/:/g, "-").replace(/\..+/, "") + ".json";
    await store.setJSON(key, bundle);

    const { blobs } = await store.list();
    if (blobs.length > 50) {
      const sorted = blobs.map((b) => b.key).sort();
      const toDelete = sorted.slice(0, sorted.length - 50);
      await Promise.all(toDelete.map((k) => store.delete(k)));
    }
  } catch (e) {
    console.error("ompu backup snapshot failed:", e);
  }
}
async function saveUploadedImage(file) {
  if (!file) return "";
  if (!USE_BLOBS) return file.filename;

  const filename = uploadName(file);
  const body = file.buffer.buffer.slice(file.buffer.byteOffset, file.buffer.byteOffset + file.buffer.byteLength);
  const store = getImageStore();
  if (!store) return filename;
  await store.set(filename, body, {
    metadata: { contentType: file.mimetype },
  });
  return filename;
}
async function removeImage(filename) {
  if (!filename) return;
  if (USE_BLOBS) {
    const store = getImageStore();
    if (store) await store.delete(filename);
    return;
  }

  const p = path.join(ROOT_DIR, "public/images", filename);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

app.get("/images/:filename", asyncHandler(async (req, res) => {
  if (USE_BLOBS) {
    const store = getImageStore();
    if (store) {
      const blob = await store.getWithMetadata(req.params.filename, { type: "arrayBuffer" });
      if (blob) {
        res.type((blob.metadata && blob.metadata.contentType) || path.extname(req.params.filename));
        return res.send(Buffer.from(blob.data));
      }
    }
  }

  const imagePath = path.join(ROOT_DIR, "public/images", req.params.filename);
  if (!fs.existsSync(imagePath)) return res.status(404).send("Not found");
  res.sendFile(imagePath);
}));

app.use(express.static(path.join(ROOT_DIR, "public")));

// --- Auth middleware ---

const ROLES = ["master", "dj", "art"];

function getRole(req) {
  const value = getCookie(req, ADMIN_COOKIE);
  const [payload, signature] = value.split(".");
  if (!ROLES.includes(payload) || !signature) return null;

  const expected = sign(payload);
  if (signature.length !== expected.length) return null;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ? payload : null;
}

function requireRole(...allowed) {
  return (req, res, next) => {
    const role = getRole(req);
    if (role && allowed.includes(role)) return next();
    res.redirect("/admin");
  };
}

function getCookie(req, name) {
  const cookie = req.headers.cookie || "";
  const parts = cookie.split(";").map((part) => part.trim());
  const found = parts.find((part) => part.startsWith(name + "="));
  if (!found) return "";
  const raw = found.slice(name.length + 1);
  try {
    return decodeURIComponent(raw);
  } catch (e) {
    return raw;
  }
}

function sign(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
}

// --- Layout ---

function langSwitcher(lang, next) {
  const nextParam = encodeURIComponent(next || "/");
  const link = (code) => `/lang/${code}?next=${nextParam}`;
  return `<div class="lang-switch" role="group" aria-label="${translate(lang, "nav.language")}">
      <a href="${link("en")}" hx-boost="false" class="lang-link${lang === "en" ? " active" : ""}" title="${translate(lang, "lang.en")}"${lang === "en" ? ' aria-current="true"' : ""}>EN</a>
      <span class="lang-sep" aria-hidden="true">/</span>
      <a href="${link("fi")}" hx-boost="false" class="lang-link${lang === "fi" ? " active" : ""}" title="${translate(lang, "lang.fi")}"${lang === "fi" ? ' aria-current="true"' : ""}>FI</a>
    </div>`;
}

function layout(title, body, opts = {}) {
  const lang = opts.lang === "fi" ? "fi" : "en";
  const tr = (key) => translate(lang, key);
  const footerHours = opts.footerHours || "";
  const footerAddress = opts.footerAddress || "";
  const footerRule = opts.footerRule || "";
  const footerParts = [footerHours, footerAddress, footerRule].filter(Boolean).map(safeRichText);
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — ompu</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="/style.css">
  <script src="https://unpkg.com/htmx.org@2.0.4"></script>
  <script src="/app.js" defer></script>
</head>
<body hx-boost="true" hx-swap="innerHTML transition:true">
  <nav class="nav" data-lang="${lang}">
    <a href="/" class="nav-logo">
      <img src="/logo.svg" alt="ompu" height="52">
    </a>
    <div class="nav-right">
      <div class="nav-links">
        <a href="/drinks" class="nav-link${opts.active === "drinks" ? " active" : ""}">${tr("nav.drinks")}</a>
        <a href="/djs" class="nav-link${opts.active === "djs" ? " active" : ""}">${tr("nav.djs")}</a>
        <a href="/art" class="nav-link${opts.active === "art" ? " active" : ""}">${tr("nav.art")}</a>
      </div>
      ${langSwitcher(lang, opts.next)}
    </div>
  </nav>
  <main class="main" id="main">
${indent(body, 4)}
  </main>
  <footer class="footer">
    <p>${footerParts.join(" &nbsp;|&nbsp; ")}</p>
  </footer>
</body>
</html>`;
}

function indent(str, n) {
  const pad = " ".repeat(n);
  let inTextarea = false;
  return str
    .split("\n")
    .map((line) => {
      // Never pad inside <textarea> content — the padding would become part of the edited value.
      if (inTextarea) {
        if (line.includes("</textarea>")) inTextarea = false;
        return line;
      }
      if (line.includes("<textarea") && !line.includes("</textarea>")) inTextarea = true;
      return line ? pad + line : line;
    })
    .join("\n");
}

// ============================================================
// PUBLIC PAGES
// ============================================================

app.get("/lang/:lang", (req, res) => {
  const lang = req.params.lang === "fi" ? "fi" : "en";
  res.cookie(LANG_COOKIE, lang, {
    path: "/",
    sameSite: "lax",
    secure: IS_NETLIFY,
    maxAge: 1000 * 60 * 60 * 24 * 365,
  });
  let next = "/";
  if (typeof req.query.next === "string" && req.query.next.startsWith("/")) {
    try {
      const target = new URL(req.query.next, "http://localhost");
      if (target.origin === "http://localhost" && target.pathname.startsWith("/") && !target.pathname.startsWith("//")) {
        next = target.pathname + target.search + target.hash;
      }
    } catch {}
  }
  res.redirect(next);
});

app.get("/", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const tr = (key) => translate(lang, key);
  const site = await loadSite();
  const tagline = siteText(site, "hero_tagline", lang);
  const hoursText = siteText(site, "hero_opening_hours", lang);
  const hoursLines = hoursText.split("\n").map(l => l.trim()).filter(Boolean);
  const bodyContent = renderHomeContent(siteText(site, "home_content", lang));
  res.send(
    layout(
      tr("home.title"),
      `
<div class="hero">
  ${site.hero_image ? `<div class="hero-bg"><img src="/images/${site.hero_image}" class="hero-bg-img"></div>` : ""}
  <img src="/logo.svg" alt="ompu" class="hero-logo">
  <p class="hero-tagline">${safeRichText(tagline)}</p>
  <div class="hero-hours">
    ${hoursLines.map(safeRichText).join('<span class="hero-dot"></span>')}
  </div>
</div>

${bodyContent}`,
      { lang, next: req.originalUrl, footerHours: siteText(site, "footer_hours", lang), footerAddress: siteText(site, "footer_address", lang), footerRule: siteText(site, "footer_rule", lang) }
    )
  );
}));

app.get("/drinks", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const tr = (key) => translate(lang, key);
  const drinks = await loadDrinks();
  const site = await loadSite();
  const tabs = [
    { label: tr("drinks.tab.beerCiderOthers"), cats: ["beer", "cider", "others"] },
    { label: tr("drinks.tab.wine"), cats: ["wine"] },
    { label: tr("drinks.tab.spirits"), cats: ["spirits"] },
    { label: tr("drinks.tab.cocktails"), cats: ["cocktails"] },
  ];
  const visible = tabs.filter((t) => t.cats.some((c) => drinks.some((d) => d.category === c)));
  const tabIdx = parseInt(req.query.tab) || 0;
  if (tabIdx < 0 || tabIdx >= visible.length) return res.status(404).send("");
  const activeTab = visible[tabIdx];
  const filtered = drinks.filter((d) => activeTab.cats.includes(d.category));

  if ("tab" in req.query) {
    const fragmentLang = req.query.lang === "fi" || req.query.lang === "en" ? req.query.lang : lang;
    return res.send(groupedDrinkCards(filtered, activeTab.cats, fragmentLang));
  }

  res.send(
    layout(
      tr("drinks.title"),
      `
<div class="page-header">
  <h1 class="page-title">${tr("drinks.title")}</h1>
  <p class="page-subtitle">${safeRichText(siteText(site, "drinks_subtitle", lang))}</p>
</div>
<div class="tabs" role="tablist">
  ${visible
    .map(
      (t, i) =>
        `<button class="tab${i === 0 ? " active" : ""}"
          hx-get="/drinks?tab=${i}&lang=${lang}"
          hx-target="#drink-list"
          hx-swap="innerHTML"
          hx-indicator="#drink-loading"
          onclick="document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));this.classList.add('active')">${t.label}</button>`
    )
    .join("\n  ")}
</div>
<div id="drink-loading" class="htmx-indicator">
  <div class="spinner"></div>
</div>
<div id="drink-list">
  ${groupedDrinkCards(filtered, activeTab.cats, lang)}
</div>`,
      { lang, active: "drinks", next: req.originalUrl, footerHours: siteText(site, "footer_hours", lang), footerAddress: siteText(site, "footer_address", lang), footerRule: siteText(site, "footer_rule", lang) }
    )
  );
}));

function groupedDrinkCards(drinks, cats, lang) {
  return cats
    .map((cat) => {
      const items = drinks.filter((d) => d.category === cat);
      if (!items.length) return "";
      const label = translate(lang, `drink.category.${cat}`, capitalize(cat));
      return `
<div class="drink-group">
  <h3 class="drink-group-title">${label}</h3>
  ${items.map((d) => drinkCard(d, lang)).join("\n  ")}
</div>`;
    })
    .join("\n");
}

function drinkCard(d, lang) {
  return `
<div class="drink-item reveal">
  ${d.image ? `<img src="/images/${d.image}" class="drink-photo">` : ""}
  <h3 class="drink-name">${safeRichText(localizedText(d, "name", lang))}</h3>
  ${d.price != null ? `<span class="drink-price" data-price="${d.price}">€${formatPrice(d.price)}</span>` : ""}
  <p class="drink-desc">${safeRichText(localizedText(d, "description", lang))}</p>
</div>`;
}

app.get("/djs", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const tr = (key) => translate(lang, key);
  const djs = await loadDJs();
  const site = await loadSite();
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const upcoming = djs
    .filter((d) => d.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = djs
    .filter((d) => d.date < today)
    .sort((a, b) => b.date.localeCompare(a.date));

  res.send(
    layout(
      tr("djs.title"),
      `
<div class="page-header">
  <h1 class="page-title">${tr("djs.heading")}</h1>
  <p class="page-subtitle">${safeRichText(siteText(site, "djs_subtitle", lang))}</p>
</div>
<section class="section">
  <h2 class="section-title">${tr("djs.upcoming")}</h2>
  <div class="dj-list">
    ${upcoming.length
      ? upcoming.map((d) => djRow(d, lang)).join("\n    ")
      : `<p class="empty">${tr("djs.empty")}</p>`}
  </div>
</section>
${
  past.length
    ? `
<section class="section">
  <button class="toggle-btn reveal" onclick="this.nextElementSibling.classList.toggle('hidden')">
    ${tr("djs.past")}
  </button>
  <div class="dj-list hidden">
    ${past.map((d) => djRow(d, lang)).join("\n    ")}
  </div>
</section>`
    : ""
}`
    ,
    { lang, active: "djs", next: req.originalUrl, footerHours: siteText(site, "footer_hours", lang), footerAddress: siteText(site, "footer_address", lang), footerRule: siteText(site, "footer_rule", lang) }
    )
  );
}));

function djRow(d, lang) {
  const date = new Date(d.date);
  const day = date.toLocaleDateString(lang === "fi" ? "fi-FI" : "en-GB", { weekday: "short", day: "numeric", month: "short" });
  return `
<div class="dj-item reveal">
  <div class="dj-date">${d.image ? `<img src="/images/${d.image}" class="dj-photo">` : ""}
    <span class="dj-day">${day}</span>
    <span class="dj-time">${safeRichText(d.time)}</span>
  </div>
  <div class="dj-info">
    <h3 class="dj-name">${safeRichText(localizedText(d, "name", lang))}</h3>
    <span class="tag">${safeRichText(localizedText(d, "genre", lang))}</span>
  </div>
  <p class="dj-bio">${safeRichText(localizedText(d, "bio", lang))}</p>
</div>`;
}

app.get("/art", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const tr = (key) => translate(lang, key);
  const artworks = await loadArtworks();
  const artists = await loadArtists();
  const site = await loadSite();
  const artDescription = siteText(site, "art_description", lang);
  res.send(
    layout(
      tr("art.title"),
      `
<div class="page-header">
  <h1 class="page-title">${tr("art.title")}</h1>
  <p class="page-subtitle">${safeRichText(siteText(site, "art_subtitle", lang))}</p>
</div>
${artDescription.trim() ? `
<section class="section reveal art-description">
  ${artDescription.split(/\n\s*\n/).filter((p) => p.trim()).map((p) => `<p class="section-text">${safeRichText(p.trim())}</p>`).join("\n  ")}
</section>` : ""}
${artists.length ? artistsSection(artists, lang) : ""}
<section class="section reveal">
  <h2 class="section-title">${tr("art.artworks")}</h2>
  <div class="artwork-list">
${artworks.length
  ? artworks.map((a) => artworkCard(a, lang)).join("\n")
  : `<p class="empty">${tr("art.empty")}</p>`}
  </div>
</section>`
    ,
    { lang, active: "art", next: req.originalUrl, footerHours: siteText(site, "footer_hours", lang), footerAddress: siteText(site, "footer_address", lang), footerRule: siteText(site, "footer_rule", lang) }
    )
  );
}));

function artistsSection(artists, lang) {
  return `
<section class="section reveal">
  <h2 class="section-title">${translate(lang, "art.artists")}</h2>
  <div class="artist-list">
    ${artists.map((a) => artistCard(a, lang)).join("\n  ")}
  </div>
</section>`;
}

function artistCard(a, lang) {
  return `
<div class="artist-item reveal">
  ${a.image ? `<img src="/images/${a.image}" class="artist-photo" loading="lazy">` : ""}
  <h3 class="artist-name">${safeRichText(localizedText(a, "name", lang))}</h3>
  <p class="artist-bio">${safeRichText(localizedText(a, "bio", lang))}</p>
</div>`;
}

function artworkCard(a, lang) {
  return `
<div class="artwork-item reveal">
  ${a.image ? `<img src="/images/${a.image}" class="artwork-photo" loading="lazy">` : ""}
  <h3 class="artwork-name">${safeRichText(localizedText(a, "name", lang))}</h3>
  <p class="artwork-desc">${safeRichText(localizedText(a, "description", lang))}</p>
</div>`;
}

// ============================================================
// ADMIN
// ============================================================

const ADMIN_NAV = {
  master: [
    ["/admin/drinks", "Manage Drinks", "Drinks"],
    ["/admin/djs", "Manage DJs", "DJs"],
    ["/admin/art", "Manage Art", "Art"],
    ["/admin/site", "Site", "Site"],
  ],
  dj: [["/admin/djs", "Manage DJs", "DJs"]],
  art: [["/admin/art", "Manage Art", "Art"]],
};

function navLink(title, href, label, key) {
  return `<a href="${href}" class="nav-link${title.includes(key) ? " active" : ""}">${label}</a>`;
}

function adminNav(role, title) {
  const links = (ADMIN_NAV[role] || []).map(([href, label, key]) => navLink(title, href, label, key));
  links.push(`<a href="/" class="nav-link">View Site</a>`);
  return links.join("\n    ");
}

function adminLayout(title, body, role) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — ompu admin</title>
  <link rel="stylesheet" href="/style.css">
  <script src="https://unpkg.com/htmx.org@2.0.4"></script>
  <script src="/admin.js" defer></script>
</head>
<body>
  <nav class="nav admin-nav">
    ${adminNav(role, title)}
    <form action="/admin/logout" method="post" style="display:inline">
      <button class="btn btn-ghost">Logout</button>
    </form>
  </nav>
  <main class="main admin-main">
${indent(body, 4)}
  </main>
</body>
</html>`;
}

function fieldLangStatus(en, fi) {
  const enSet = hasText(en);
  const fiSet = hasText(fi);
  if (enSet && fiSet) return "EN and FI set separately — each language shows its own text.";
  if (enSet) return "Shared: FI inherits EN — Finnish visitors see the English text while FI is blank.";
  if (fiSet) return "Shared: EN inherits FI — English visitors see the Finnish text while EN is blank.";
  return "Both empty — nothing is shown for this field.";
}

function fieldLangPlaceholder(en, fi, lang, fallback) {
  const other = lang === "fi" ? en : fi;
  if (hasText(other)) {
    const s = other.trim().replace(/\s+/g, " ");
    const snippet = s.length > 60 ? s.slice(0, 60) + "…" : s;
    return `Inherits ${lang === "fi" ? "English" : "Finnish"}: ${snippet}`;
  }
  return fallback || "";
}

let langFieldSeq = 0;

const LINK_HINT = 'Links: <code>[Label](https://example.com)</code> — only http/https URLs and /paths become clickable.';

function textFieldHtml(opts) {
  const name = opts.name;
  const label = opts.label || name;
  const en = opts.valueEn || "";
  const fi = opts.valueFi || "";
  const multiline = !!opts.multiline;
  const rows = opts.rows || 3;
  const style = opts.style || "";
  const required = !!opts.required;
  const placeholderEn = opts.placeholderEn || "";
  const placeholderFi = opts.placeholderFi || "";
  const phEn = fieldLangPlaceholder(en, fi, "en", placeholderEn);
  const phFi = fieldLangPlaceholder(en, fi, "fi", placeholderFi);
  const id = "lf-" + name + "-" + (++langFieldSeq);
  // Keep value attributes on one line so layout indentation cannot leak into the value.
  const attrValue = (s) => escapeHtml(s).replace(/\r/g, "&#13;").replace(/\n/g, "&#10;");
  const boxAttrs = `id="${id}" class="input lang-box" data-lang-box style="${escapeHtml(style)}"`;
  const visible = multiline
    ? `<textarea ${boxAttrs} rows="${rows}" placeholder="${escapeHtml(phEn)}" aria-label="${escapeHtml(label + " English")}">${escapeHtml(en)}</textarea>`
    : `<input type="text" ${boxAttrs} value="${attrValue(en)}" placeholder="${escapeHtml(phEn)}" aria-label="${escapeHtml(label + " English")}">`;
  return `
<div class="lang-field" data-lang-field data-active="en"${required ? " data-required" : ""}
     data-placeholder-en="${escapeHtml(placeholderEn)}" data-placeholder-fi="${escapeHtml(placeholderFi)}">
  <input type="hidden" name="${escapeHtml(name)}" value="${attrValue(en)}" data-lang-hidden="en">
  <input type="hidden" name="${escapeHtml(name)}_fi" value="${attrValue(fi)}" data-lang-hidden="fi">
  <div class="lang-field-head">
    <label class="lang-field-label" for="${id}">${escapeHtml(label)}</label>
    <div class="lang-toggle" role="group" aria-label="${escapeHtml(label + " language")}">
      <button type="button" class="lang-btn active" data-lang-btn="en" aria-pressed="true">EN</button>
      <button type="button" class="lang-btn" data-lang-btn="fi" aria-pressed="false">FI</button>
    </div>
  </div>
  ${visible}
  <div class="lang-status" data-lang-status aria-live="polite">${escapeHtml(fieldLangStatus(en, fi))}</div>
  ${opts.links ? `<p class="muted lang-hint">${LINK_HINT}</p>` : ""}
</div>`;
}

function formTextFieldsHtml(specs) {
  return specs.map((spec) => textFieldHtml(spec)).join("\n");
}

app.get("/admin", (_req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Admin — ompu</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <main class="login-page">
    <form class="login-form" method="post" action="/admin/login">
      <img src="/logo.svg" alt="ompu" height="64">
      <h2>Admin</h2>
      <input type="password" name="password" placeholder="Password" class="input" autofocus>
      <button class="btn">Enter</button>
      <p class="muted" style="font-size:0.8rem;margin-top:1rem">Set via ADMIN_PASSWORD env var</p>
    </form>
  </main>
</body>
</html>`);
});

app.post("/admin/login", asyncHandler(async (req, res) => {
  if (!ADMIN_PW && !DJ_PW && !ART_PW) {
    return res.status(500).send(`<p style="color:#E85D04;text-align:center;margin-top:2rem">No admin passwords configured.</p>`);
  }

  const pw = (req.body.password || "").trim();
  let role = null;
  if (ADMIN_PW && pw === ADMIN_PW) role = "master";
  else if (DJ_PW && pw === DJ_PW) role = "dj";
  else if (ART_PW && pw === ART_PW) role = "art";

  if (!role) {
    return res.send(`<p style="color:#E85D04;text-align:center;margin-top:2rem">Wrong password.</p>`);
  }

  res.cookie(ADMIN_COOKIE, `${role}.${sign(role)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: IS_NETLIFY,
    maxAge: 1000 * 60 * 60 * 24 * 30,
  });
  snapshotBlobs();
  if (role === "dj") return res.redirect("/admin/djs");
  if (role === "art") return res.redirect("/admin/art");
  return res.redirect("/admin/drinks");
}));

app.post("/admin/logout", (req, res) => {
  res.clearCookie(ADMIN_COOKIE);
  res.redirect("/admin");
});

// --- Site settings ---

function savedMarkHtml(saved) {
  return saved ? ` <span class="saved-msg" role="status" aria-live="polite">Saved</span>` : "";
}

function siteTextFieldsHtml(site, fields) {
  return formTextFieldsHtml(
    fields.map((f) => ({
      ...f,
      valueEn: editTextField(site, f.name, "en", SITE_SEED),
      valueFi: editTextField(site, f.name, "fi", SITE_SEED),
    }))
  );
}

function siteHeroImageSection(site, saved) {
  return `
<div class="admin-add-form" id="site-hero-image">
  <h2>Hero Image${savedMarkHtml(saved)}</h2>
  <p class="admin-help">This image sits behind the logo on the homepage. Upload a new file to replace it, or Remove to take it down.</p>
  ${site.hero_image ? `<p class="muted" style="margin-bottom:1rem"><img src="/images/${site.hero_image}" class="site-thumb"></p>` : ""}
  <form hx-post="/admin/site" hx-encoding="multipart/form-data" hx-target="#site-hero-image" hx-swap="outerHTML">
    <input type="file" name="image" accept="image/*" class="input">
    <button class="btn">Upload</button>
  </form>
  ${site.hero_image ? `
  <form hx-post="/admin/site/remove-hero" hx-target="#site-hero-image" hx-swap="outerHTML" style="margin-top:0.5rem">
    <button class="btn btn-danger btn-sm">Remove</button>
  </form>` : ""}
</div>`;
}

function siteHeroSection(site, saved) {
  return `
<div class="admin-add-form" id="site-hero">
  <h2>Hero Text</h2>
  <p class="admin-help">The tagline is the short line under the logo. Opening hours appear below it — put each line on its own line.</p>
  <form hx-post="/admin/site/texts" hx-target="#site-hero" hx-swap="outerHTML">
    <div class="admin-field-stack">
      ${siteTextFieldsHtml(site, [
        { name: "hero_tagline", label: "Tagline" },
        { name: "hero_opening_hours", label: "Opening Hours (one per line)", multiline: true, rows: 3 },
      ])}
      <div class="admin-form-actions">
        <button class="btn">Save</button>${savedMarkHtml(saved)}
      </div>
    </div>
  </form>
</div>`;
}

function siteHomeSection(site, saved) {
  return `
<div class="admin-add-form" id="site-home">
  <h2>Homepage Content</h2>
  <p class="admin-help">
    This is the main text visitors read on the homepage.<br>
    Lines starting with <code>## </code> become section headings.<br>
    Leave a blank line between paragraphs.<br>
    Write a link as <code>[Link text](https://example.com)</code> — only http/https URLs and /paths become clickable.<br>
    Add or remove as many sections as you like.
  </p>
  <form hx-post="/admin/site/home" hx-target="#site-home" hx-swap="outerHTML">
    <div class="admin-field-stack admin-field-stack-wide">
      ${siteTextFieldsHtml(site, [
        { name: "home_content", label: "Homepage Content", multiline: true, rows: 20, style: "resize:vertical;font-family:monospace;font-size:0.8rem;line-height:1.4" },
      ])}
      <div class="admin-form-actions">
        <button class="btn">Save</button>${savedMarkHtml(saved)}
      </div>
    </div>
  </form>
</div>`;
}

function siteArtSection(site, saved) {
  return `
<div class="admin-add-form" id="site-art">
  <h2>Art Page Description</h2>
  <p class="admin-help">Shown on the Art page above Artists and Artworks — gallery contact info and links. Write a link as <code>[Link text](https://example.com)</code> — only http/https URLs and /paths become clickable. Leave a blank line between paragraphs.</p>
  <form hx-post="/admin/site/texts/art" hx-target="#site-art" hx-swap="outerHTML">
    <div class="admin-field-stack admin-field-stack-wide">
      ${siteTextFieldsHtml(site, [
        { name: "art_description", label: "Art Description", multiline: true, rows: 6, style: "resize:vertical" },
      ])}
      <div class="admin-form-actions">
        <button class="btn">Save</button>${savedMarkHtml(saved)}
      </div>
    </div>
  </form>
</div>`;
}

function siteFooterSection(site, saved) {
  return `
<div class="admin-add-form" id="site-footer">
  <h2>Footer &amp; Subtitles</h2>
  <p class="admin-help">Footer Hours, Address and Rule appear at the bottom of every page. Drinks, DJs and Art subtitles appear under each page title. Leave one language blank to share the other; clear both EN and FI to hide a field.</p>
  <form hx-post="/admin/site/texts/footer" hx-target="#site-footer" hx-swap="outerHTML">
    <div class="admin-field-stack">
      ${siteTextFieldsHtml(site, [
        { name: "footer_hours", label: "Footer Hours" },
        { name: "footer_address", label: "Footer Address" },
        { name: "footer_rule", label: "Footer Rule" },
        { name: "drinks_subtitle", label: "Drinks Subtitle" },
        { name: "djs_subtitle", label: "DJs Subtitle" },
        { name: "art_subtitle", label: "Art Subtitle" },
      ])}
      <div class="admin-form-actions">
        <button class="btn">Save</button>${savedMarkHtml(saved)}
      </div>
    </div>
  </form>
</div>`;
}

function sitePageBody(site) {
  return `
<h1 class="page-title">Site</h1>
<p class="admin-help">Edit the text and images visitors see on the public site. Each text field has <strong>EN</strong> / <strong>FI</strong> buttons to edit both languages in the same box — leave one blank to share the other; if both are blank, nothing is shown. Each section saves on its own, so unsaved edits in other sections stay safe.</p>
${siteHeroImageSection(site, false)}
${siteHeroSection(site, false)}
${siteHomeSection(site, false)}
${siteArtSection(site, false)}
${siteFooterSection(site, false)}
<div class="admin-add-form">
  <h2>Backups</h2>
  <p class="admin-help">A backup is saved automatically each time an admin logs in; the last 50 are kept. Download keeps a copy. Restore replaces all current drinks, DJs, artists, artworks and site text with that backup.</p>
  <div hx-get="/admin/backups" hx-trigger="load" hx-swap="innerHTML">
    <div class="spinner" style="margin:1rem auto"></div>
  </div>
</div>`;
}

app.get("/admin/site", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  res.send(adminLayout("Admin — Site", sitePageBody(site), getRole(req)));
}));

app.post("/admin/site", requireRole("master"), upload.single("image"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  if (req.file) {
    await removeImage(site.hero_image);
    site.hero_image = await saveUploadedImage(req.file);
    await saveSite(site);
  }
  res.send(siteHeroImageSection(site, !!req.file));
}));

app.post("/admin/site/remove-hero", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  await removeImage(site.hero_image);
  site.hero_image = "";
  await saveSite(site);
  res.send(siteHeroImageSection(site, true));
}));

app.post("/admin/site/texts", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  saveTextField(site, "hero_tagline", req.body);
  saveTextField(site, "hero_opening_hours", req.body);
  await saveSite(site);
  res.send(siteHeroSection(site, true));
}));

app.post("/admin/site/texts/footer", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  for (const field of ["footer_hours", "footer_address", "footer_rule", "drinks_subtitle", "djs_subtitle", "art_subtitle"]) {
    saveTextField(site, field, req.body);
  }
  await saveSite(site);
  res.send(siteFooterSection(site, true));
}));

app.post("/admin/site/home", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  saveTextField(site, "home_content", req.body);
  await saveSite(site);
  res.send(siteHomeSection(site, true));
}));

app.post("/admin/site/texts/art", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  saveTextField(site, "art_description", req.body);
  await saveSite(site);
  res.send(siteArtSection(site, true));
}));

// --- Backups ---

app.get("/admin/backups", requireRole("master"), asyncHandler(async (_req, res) => {
  if (!USE_BLOBS) return res.send('<p class="muted">Backups are only available on Netlify. Locally, changes are saved directly in the data/ folder.</p>');
  const backupStore = getBackupStore();
  if (!backupStore) return res.send('<p class="muted">Backups are unavailable on preview deploys.</p>');
  const { blobs } = await backupStore.list();
  const keys = blobs.map((b) => b.key).sort().reverse();
  if (!keys.length) return res.send('<p class="muted">No backups yet — one is created the next time an admin logs in.</p>');
  res.send(`
    <div style="margin-top:0.75rem">
      ${keys
        .map(
          (key) => `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:0.4rem 0;border-bottom:1px solid var(--divider);gap:0.5rem">
        <span class="muted" style="font-size:0.8rem">${key.replace(".json", "")}</span>
        <div style="display:flex;gap:0.5rem">
          <a href="/admin/backups/${encodeURIComponent(key)}/download" class="btn btn-sm">Download</a>
          <button class="btn btn-sm btn-danger"
            hx-post="/admin/backups/${encodeURIComponent(key)}/restore"
            hx-target="body" hx-swap="innerHTML"
            hx-confirm="Restore from ${key.replace(".json", "")}? This overwrites all current data.">Restore</button>
        </div>
      </div>`
        )
        .join("")}
    </div>`);
}));

app.get("/admin/backups/:ts/download", requireRole("master"), asyncHandler(async (req, res) => {
  const backupStore = getBackupStore();
  if (!backupStore) return res.status(404).send("Backups unavailable on preview deploys.");
  const data = await backupStore.get(req.params.ts, { type: "json" });
  if (!data) return res.status(404).send("Backup not found");
  res.set("Content-Type", "application/json");
  res.set("Content-Disposition", `attachment; filename="ompu-backup-${req.params.ts}"`);
  res.send(JSON.stringify(data, null, 2));
}));

app.post("/admin/backups/:ts/restore", requireRole("master"), asyncHandler(async (req, res) => {
  if (!USE_BLOBS) {
    res.send(adminLayout("Admin — Site", sitePageBody(await loadSite()) + '<p class="muted" style="text-align:center;padding:1rem">Local mode — no blobs to restore.</p>', getRole(req)));
    return;
  }
  const backupStore = getBackupStore();
  if (!backupStore) {
    res.send(adminLayout("Admin — Site", sitePageBody(await loadSite()) + '<p class="muted" style="text-align:center;padding:1rem">Backups unavailable on preview deploys.</p>', getRole(req)));
    return;
  }
  const data = await backupStore.get(req.params.ts, { type: "json" });
  if (!data) {
    res.send(adminLayout("Admin — Site", sitePageBody(await loadSite()) + '<p class="muted" style="text-align:center;padding:1rem">Backup not found.</p>', getRole(req)));
    return;
  }
  const store = getDataStore();
  if (!store) {
    res.send(adminLayout("Admin — Site", sitePageBody(await loadSite()) + '<p class="muted" style="text-align:center;padding:1rem">Data writes unavailable on preview deploys.</p>', getRole(req)));
    return;
  }
  if (data.drinks) await store.setJSON("drinks.json", data.drinks);
  if (data.djs) await store.setJSON("djs.json", data.djs);
  if (data.artworks) await store.setJSON("artworks.json", data.artworks);
  if (data.artists) await store.setJSON("artists.json", data.artists);
  if (data.site) await store.setJSON("site.json", data.site);
  const site = await loadSite();
  res.send(adminLayout("Admin — Site", sitePageBody(site) + '<p class="muted" style="text-align:center;padding:1rem;color:var(--orange)">Restored from ' + req.params.ts.replace(".json", "") + '.</p>', getRole(req)));
}));

// --- Drink CRUD ---

function categoryDropdown(selected) {
  const opts = [
    ["beer", "Beer"],
    ["cider", "Cider"],
    ["others", "Others"],
    ["wine", "Wine"],
    ["cocktails", "Cocktails"],
    ["spirits", "Hard Spirits"],
  ];
  return opts
    .map(
      ([val, label]) =>
        `<option value="${val}"${selected === val ? " selected" : ""}>${label}</option>`
    )
    .join("\n          ");
}

app.get("/admin/drinks", requireRole("master"), asyncHandler(async (req, res) => {
  const drinks = await loadDrinks();
  res.send(
    adminLayout(
      "Admin — Drinks",
      `
<h1 class="page-title">Drinks</h1>
<p class="admin-help">Add, edit or delete drinks. Each text field has <strong>EN</strong> / <strong>FI</strong> buttons to edit both languages in the same box; a blank language shares the other. Name is required in English or Finnish. Description, price and image are optional.</p>
<div id="drink-admin-list">
  ${adminDrinkList(drinks)}
</div>
<div class="admin-add-form">
  <h2>Add Drink</h2>
  <form hx-post="/admin/drinks" hx-target="#drink-admin-list" hx-swap="innerHTML"
        hx-encoding="multipart/form-data" hx-on::after-request="this.reset()">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", placeholderEn: "Name", placeholderFi: "Finnish name", required: true },
      { name: "description", label: "Description", placeholderEn: "Description", placeholderFi: "Finnish description", links: true },
    ])}
    <select name="category" class="input">
          ${categoryDropdown("cocktails")}
        </select>
    <input name="price" type="text" placeholder="Price (€)" class="input">
    <input type="file" name="image" accept="image/*" class="input">
    <input type="hidden" name="id" value="0">
    <button class="btn">Add</button>
  </form>
</div>`,
    getRole(req)
  )
  );
}));

app.post("/admin/drinks", requireRole("master"), upload.single("image"), asyncHandler(async (req, res) => {
  const drinks = await loadDrinks();
  const { id, category, price } = req.body;
  const nameError = requiredTextError(req.body, [["name", "Name"]]);
  if (nameError) return res.status(400).send(`<p style="color:#E85D04">${nameError}</p>`);

  const existing = +id > 0 ? drinks.find((d) => d.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    Object.assign(existing, { category, price: parsePrice(price) });
    saveTextField(existing, "name", req.body);
    saveTextField(existing, "description", req.body);
    await saveDrinks(drinks);
    res.send(adminDrinkRow(existing));
    return;
  }

  const newId = nextId(drinks);
  const image = await saveUploadedImage(req.file);
  const drink = { id: newId, category, price: parsePrice(price), image };
  saveTextField(drink, "name", req.body);
  saveTextField(drink, "description", req.body);
  drinks.push(drink);
  await saveDrinks(drinks);
  res.send(adminDrinkList(drinks));
}));

app.delete("/admin/drinks/:id", requireRole("master"), asyncHandler(async (req, res) => {
  let drinks = await loadDrinks();
  const drink = drinks.find((d) => d.id === +req.params.id);
  if (drink) await removeImage(drink.image);
  drinks = drinks.filter((d) => d.id !== +req.params.id);
  await saveDrinks(drinks);
  res.send(adminDrinkList(drinks));
}));

function adminDrinkList(drinks) {
  return drinks.map(adminDrinkRow).join("\n");
}

function adminDrinkRow(d) {
  const name = escapeHtml(resolveTextField(d, "name", "en", null));
  return `
<div class="admin-row" id="drink-${d.id}">
  <div class="admin-row-info">
    ${d.image ? `<img src="/images/${d.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${name}</span>
    <span class="tag">${escapeHtml(d.category)}</span>
    <span class="muted">${escapeHtml(resolveTextField(d, "description", "en", null))}</span>
    ${d.price != null ? `<span>€${formatPrice(d.price)}</span>` : ""}
  </div>
  <div class="admin-row-actions">
    <button class="btn btn-sm"
      hx-get="/admin/drinks/edit/${d.id}"
      hx-target="#drink-${d.id}"
      hx-swap="outerHTML">Edit</button>
    <button class="btn btn-sm btn-danger"
      hx-delete="/admin/drinks/${d.id}"
      hx-target="#drink-admin-list"
      hx-swap="innerHTML"
      hx-confirm="Delete ${name}?">Delete</button>
  </div>
</div>`;
}

app.get("/admin/drinks/edit/:id", requireRole("master"), asyncHandler(async (req, res) => {
  const drinks = await loadDrinks();
  const d = drinks.find((d) => d.id === +req.params.id);
  if (!d) return res.status(404).send("Not found");
  res.send(`
<div class="admin-row admin-row-edit" id="drink-${d.id}">
  <form hx-post="/admin/drinks" hx-target="#drink-${d.id}" hx-swap="outerHTML"
        hx-encoding="multipart/form-data"
        style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;width:100%">
    <input type="hidden" name="id" value="${d.id}">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", valueEn: editTextField(d, "name", "en", null), valueFi: editTextField(d, "name", "fi", null), required: true },
      { name: "description", label: "Description", valueEn: editTextField(d, "description", "en", null), valueFi: editTextField(d, "description", "fi", null), links: true },
    ])}
    <select name="category" class="input">
          ${categoryDropdown(d.category)}
        </select>
    <input name="price" type="text" value="${formatPrice(d.price)}" class="input" style="width:80px">
    <input type="file" name="image" accept="image/*" class="input">
    ${d.image ? `<span class="muted" style="font-size:0.7rem">Current: ${d.image}</span>` : ""}
    <button class="btn btn-sm">Save</button>
    <button type="button" class="btn btn-sm btn-ghost"
      hx-get="/admin/drinks/cancel/${d.id}"
      hx-target="#drink-${d.id}"
      hx-swap="outerHTML">Cancel</button>
  </form>
</div>`);
}));

app.get("/admin/drinks/cancel/:id", requireRole("master"), asyncHandler(async (req, res) => {
  const drinks = await loadDrinks();
  const d = drinks.find((d) => d.id === +req.params.id);
  if (!d) return res.send("");
  res.send(adminDrinkRow(d));
}));

// --- DJ CRUD ---

function parseEUDate(str) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(str);
  if (!m) return null;
  const d = +m[1];
  const mo = +m[2];
  const y = +m[3];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function formatEUDate(str) {
  if (!str || !str.includes("-")) return str;
  const [y, m, d] = str.split("-");
  return `${d}/${m}/${y}`;
}

function sortDJsByDate(djs) {
  return djs.sort((a, b) => new Date(b.date) - new Date(a.date));
}

app.get("/admin/djs", requireRole("master", "dj"), asyncHandler(async (req, res) => {
  const djs = sortDJsByDate(await loadDJs());
  res.send(
    adminLayout(
      "Admin — DJs",
      `
<h1 class="page-title">DJs</h1>
<p class="admin-help">Add, edit or delete DJs. Each text field has <strong>EN</strong> / <strong>FI</strong> buttons to edit both languages in the same box; a blank language shares the other. Name and date (dd/mm/yyyy) are required. Time, genre and bio are optional.</p>
<div id="dj-admin-list">
  ${adminDJList(djs)}
</div>
<div class="admin-add-form">
  <h2>Bulk Add</h2>
  <p class="admin-help">
    Paste one DJ per line — one line for each DJ.<br>
    Format: <code>name | date | time | genre | bio</code><br>
    Only <code>name</code> and <code>date</code> (dd/mm/yyyy) are required;
    <code>time</code>, <code>genre</code> and <code>bio</code> can be left empty.<br>
    Example: <code>DJ Solstice | 20/06/2026 | 22:00 | Deep House | Berlin-trained selector</code><br>
    Lines with a missing name or invalid date are skipped. Use Edit on a DJ afterwards to add Finnish text.
  </p>
  <form hx-post="/admin/djs/bulk" hx-target="#dj-admin-list" hx-swap="innerHTML"
        hx-on::after-request="this.reset()">
    <textarea name="dj_bulk" rows="10" class="input"
              style="width:100%;resize:vertical;font-family:monospace;font-size:0.8rem;line-height:1.4"></textarea>
    <button class="btn" style="margin-top:0.5rem">Add</button>
  </form>
</div>
<div class="admin-add-form">
  <h2>Add DJ</h2>
  <form hx-post="/admin/djs" hx-target="#dj-admin-list" hx-swap="innerHTML"
        hx-encoding="multipart/form-data" hx-on::after-request="this.reset()">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", placeholderEn: "Name", placeholderFi: "Finnish name", required: true },
      { name: "genre", label: "Genre", placeholderEn: "Genre", placeholderFi: "Finnish genre" },
      { name: "bio", label: "Short bio", placeholderEn: "Short bio", placeholderFi: "Finnish bio", links: true },
    ])}
    <input name="date" type="text" placeholder="dd/mm/yyyy" class="input" required>
    <input name="time" type="time" class="input">
    <input type="file" name="image" accept="image/*" class="input">
    <input type="hidden" name="id" value="0">
    <button class="btn">Add</button>
  </form>
</div>`,
    getRole(req)
  )
  );
}));

app.post("/admin/djs", requireRole("master", "dj"), upload.single("image"), asyncHandler(async (req, res) => {
  const djs = await loadDJs();
  const { id, date, time } = req.body;
  const parsedDate = parseEUDate(date);
  if (!parsedDate) {
    return res.status(400).send(`<p style="color:#E85D04">Invalid date — use dd/mm/yyyy.</p>`);
  }
  const requiredError = requiredTextError(req.body, [["name", "Name"]]);
  if (requiredError) return res.status(400).send(`<p style="color:#E85D04">${requiredError}</p>`);

  const existing = +id > 0 ? djs.find((d) => d.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    Object.assign(existing, { date: parsedDate, time: time || "" });
    saveTextField(existing, "name", req.body);
    saveTextField(existing, "genre", req.body);
    saveTextField(existing, "bio", req.body);
    await saveDJs(djs);
    res.send(adminDJRow(existing));
    return;
  }

  const newId = nextId(djs);
  const image = await saveUploadedImage(req.file);
  const dj = { id: newId, date: parsedDate, time: time || "", image };
  saveTextField(dj, "name", req.body);
  saveTextField(dj, "genre", req.body);
  saveTextField(dj, "bio", req.body);
  djs.push(dj);
  await saveDJs(djs);
  res.send(adminDJList(sortDJsByDate(djs)));
}));

function parseBulkDJs(text) {
  const items = [];
  let skipped = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const [name = "", date = "", time = "", genre = "", bio = ""] = line.split("|").map((s) => (s || "").trim());
    const parsed = parseEUDate(date);
    if (!name || !parsed) {
      skipped++;
      continue;
    }
    items.push({ name, date: parsed, time, genre, bio });
  }
  return { items, skipped };
}

app.post("/admin/djs/bulk", requireRole("master", "dj"), asyncHandler(async (req, res) => {
  const djs = await loadDJs();
  const { items, skipped: parseSkipped } = parseBulkDJs(req.body.dj_bulk || "");

  let added = 0;
  let skipped = parseSkipped;
  for (const item of items) {
    if (
      djs.some(
        (d) =>
          d.date === item.date &&
          [resolveTextField(d, "name", "en", null), resolveTextField(d, "name", "fi", null)].includes(item.name)
      )
    ) {
      skipped++;
      continue;
    }
    const newId = nextId(djs);
    djs.push({ id: newId, image: "", ...item });
    added++;
  }

  await saveDJs(djs);
  res.send(
    `<p class="muted" style="margin:0.5rem 0">Added ${added}, skipped ${skipped}.</p>\n` +
      adminDJList(sortDJsByDate(djs))
  );
}));

app.delete("/admin/djs/:id", requireRole("master", "dj"), asyncHandler(async (req, res) => {
  let djs = await loadDJs();
  const dj = djs.find((d) => d.id === +req.params.id);
  if (dj) await removeImage(dj.image);
  djs = djs.filter((d) => d.id !== +req.params.id);
  await saveDJs(djs);
  res.send(adminDJList(sortDJsByDate(djs)));
}));

function adminDJList(djs) {
  return djs.map(adminDJRow).join("\n");
}

function adminDJRow(d) {
  const name = escapeHtml(resolveTextField(d, "name", "en", null));
  return `
<div class="admin-row" id="dj-${d.id}">
  <div class="admin-row-info">
    ${d.image ? `<img src="/images/${d.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${name}</span>
    <span class="tag">${escapeHtml(resolveTextField(d, "genre", "en", null))}</span>
    <span class="muted">${formatEUDate(d.date)} ${escapeHtml(d.time || "")}</span>
    <span>${escapeHtml(resolveTextField(d, "bio", "en", null))}</span>
  </div>
  <div class="admin-row-actions">
    <button class="btn btn-sm"
      hx-get="/admin/djs/edit/${d.id}"
      hx-target="#dj-${d.id}"
      hx-swap="outerHTML">Edit</button>
    <button class="btn btn-sm btn-danger"
      hx-delete="/admin/djs/${d.id}"
      hx-target="#dj-admin-list"
      hx-swap="innerHTML"
      hx-confirm="Delete ${name}?">Delete</button>
  </div>
</div>`;
}

app.get("/admin/djs/edit/:id", requireRole("master", "dj"), asyncHandler(async (req, res) => {
  const djs = await loadDJs();
  const d = djs.find((d) => d.id === +req.params.id);
  if (!d) return res.status(404).send("Not found");
  res.send(`
<div class="admin-row admin-row-edit" id="dj-${d.id}">
  <form hx-post="/admin/djs" hx-target="#dj-${d.id}" hx-swap="outerHTML"
        hx-encoding="multipart/form-data"
        style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;width:100%">
    <input type="hidden" name="id" value="${d.id}">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", valueEn: editTextField(d, "name", "en", null), valueFi: editTextField(d, "name", "fi", null), required: true },
      { name: "genre", label: "Genre", valueEn: editTextField(d, "genre", "en", null), valueFi: editTextField(d, "genre", "fi", null) },
      { name: "bio", label: "Short bio", valueEn: editTextField(d, "bio", "en", null), valueFi: editTextField(d, "bio", "fi", null), links: true },
    ])}
    <input name="date" type="text" placeholder="dd/mm/yyyy" value="${formatEUDate(d.date)}" class="input" style="width:140px" required>
    <input name="time" type="time" value="${d.time || ""}" class="input" style="width:110px">
    <input type="file" name="image" accept="image/*" class="input">
    ${d.image ? `<span class="muted" style="font-size:0.7rem">Current: ${d.image}</span>` : ""}
    <button class="btn btn-sm">Save</button>
    <button type="button" class="btn btn-sm btn-ghost"
      hx-get="/admin/djs/cancel/${d.id}"
      hx-target="#dj-${d.id}"
      hx-swap="outerHTML">Cancel</button>
  </form>
</div>`);
}));

app.get("/admin/djs/cancel/:id", requireRole("master", "dj"), asyncHandler(async (req, res) => {
  const djs = await loadDJs();
  const d = djs.find((d) => d.id === +req.params.id);
  if (!d) return res.send("");
  res.send(adminDJRow(d));
}));

// --- Art CRUD (includes Artists) ---

app.get("/admin/art", requireRole("master", "art"), asyncHandler(async (req, res) => {
  const artworks = await loadArtworks();
  const artists = await loadArtists();
  res.send(
    adminLayout(
      "Admin — Art",
      `
<h1 class="page-title">Art</h1>
<p class="admin-help">Add, edit or delete artists and artworks. Each text field has <strong>EN</strong> / <strong>FI</strong> buttons to edit both languages in the same box; a blank language shares the other. Each item needs a name in English or Finnish; bios and descriptions are optional.</p>

<h2 class="section-title">Artists</h2>
<div id="artist-admin-list">
  ${adminArtistList(artists)}
</div>
<div class="admin-add-form">
  <h2>Add Artist</h2>
  <form hx-post="/admin/artists" hx-target="#artist-admin-list" hx-swap="innerHTML"
        hx-encoding="multipart/form-data" hx-on::after-request="this.reset()">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", placeholderEn: "Name", placeholderFi: "Finnish name", required: true },
      { name: "bio", label: "Bio", placeholderEn: "Bio", placeholderFi: "Finnish bio", links: true },
    ])}
    <input type="file" name="image" accept="image/*" class="input">
    <input type="hidden" name="id" value="0">
    <button class="btn">Add</button>
  </form>
</div>

<h2 class="section-title">Artworks</h2>
<div id="artwork-admin-list">
  ${adminArtworkList(artworks)}
</div>
<div class="admin-add-form">
  <h2>Add Artwork</h2>
  <form hx-post="/admin/art" hx-target="#artwork-admin-list" hx-swap="innerHTML"
        hx-encoding="multipart/form-data" hx-on::after-request="this.reset()">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", placeholderEn: "Name", placeholderFi: "Finnish name", required: true },
      { name: "description", label: "Description", placeholderEn: "Description", placeholderFi: "Finnish description", links: true },
    ])}
    <input type="file" name="image" accept="image/*" class="input">
    <input type="hidden" name="id" value="0">
    <button class="btn">Add</button>
  </form>
</div>`,
    getRole(req)
  )
  );
}));

app.post("/admin/art", requireRole("master", "art"), upload.single("image"), asyncHandler(async (req, res) => {
  const artworks = await loadArtworks();
  const { id } = req.body;
  const nameError = requiredTextError(req.body, [["name", "Name"]]);
  if (nameError) return res.status(400).send(`<p style="color:#E85D04">${nameError}</p>`);

  const existing = +id > 0 ? artworks.find((a) => a.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    saveTextField(existing, "name", req.body);
    saveTextField(existing, "description", req.body);
    await saveArtworks(artworks);
    res.send(adminArtworkRow(existing));
    return;
  }

  const newId = nextId(artworks);
  const image = await saveUploadedImage(req.file);
  const artwork = { id: newId, image };
  saveTextField(artwork, "name", req.body);
  saveTextField(artwork, "description", req.body);
  artworks.push(artwork);
  await saveArtworks(artworks);
  res.send(adminArtworkList(artworks));
}));

app.delete("/admin/art/:id", requireRole("master", "art"), asyncHandler(async (req, res) => {
  let artworks = await loadArtworks();
  const artwork = artworks.find((a) => a.id === +req.params.id);
  if (artwork) await removeImage(artwork.image);
  artworks = artworks.filter((a) => a.id !== +req.params.id);
  await saveArtworks(artworks);
  res.send(adminArtworkList(artworks));
}));

function adminArtworkList(artworks) {
  return artworks.map(adminArtworkRow).join("\n");
}

function adminArtworkRow(a) {
  const name = escapeHtml(resolveTextField(a, "name", "en", null));
  return `
<div class="admin-row" id="artwork-${a.id}">
  <div class="admin-row-info">
    ${a.image ? `<img src="/images/${a.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${name}</span>
    <span class="muted">${escapeHtml(resolveTextField(a, "description", "en", null))}</span>
  </div>
  <div class="admin-row-actions">
    <button class="btn btn-sm"
      hx-get="/admin/art/edit/${a.id}"
      hx-target="#artwork-${a.id}"
      hx-swap="outerHTML">Edit</button>
    <button class="btn btn-sm btn-danger"
      hx-delete="/admin/art/${a.id}"
      hx-target="#artwork-admin-list"
      hx-swap="innerHTML"
      hx-confirm="Delete ${name}?">Delete</button>
  </div>
</div>`;
}

app.get("/admin/art/edit/:id", requireRole("master", "art"), asyncHandler(async (req, res) => {
  const artworks = await loadArtworks();
  const a = artworks.find((a) => a.id === +req.params.id);
  if (!a) return res.status(404).send("Not found");
  res.send(`
<div class="admin-row admin-row-edit" id="artwork-${a.id}">
  <form hx-post="/admin/art" hx-target="#artwork-${a.id}" hx-swap="outerHTML"
        hx-encoding="multipart/form-data"
        style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;width:100%">
    <input type="hidden" name="id" value="${a.id}">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", valueEn: editTextField(a, "name", "en", null), valueFi: editTextField(a, "name", "fi", null), required: true },
      { name: "description", label: "Description", valueEn: editTextField(a, "description", "en", null), valueFi: editTextField(a, "description", "fi", null), links: true },
    ])}
    <input type="file" name="image" accept="image/*" class="input">
    ${a.image ? `<span class="muted" style="font-size:0.7rem">Current: ${a.image}</span>` : ""}
    <button class="btn btn-sm">Save</button>
    <button type="button" class="btn btn-sm btn-ghost"
      hx-get="/admin/art/cancel/${a.id}"
      hx-target="#artwork-${a.id}"
      hx-swap="outerHTML">Cancel</button>
  </form>
</div>`);
}));

app.get("/admin/art/cancel/:id", requireRole("master", "art"), asyncHandler(async (req, res) => {
  const artworks = await loadArtworks();
  const a = artworks.find((a) => a.id === +req.params.id);
  if (!a) return res.send("");
  res.send(adminArtworkRow(a));
}));

app.post("/admin/artists", requireRole("master", "art"), upload.single("image"), asyncHandler(async (req, res) => {
  const artists = await loadArtists();
  const { id } = req.body;
  const nameError = requiredTextError(req.body, [["name", "Name"]]);
  if (nameError) return res.status(400).send(`<p style="color:#E85D04">${nameError}</p>`);

  const existing = +id > 0 ? artists.find((a) => a.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    saveTextField(existing, "name", req.body);
    saveTextField(existing, "bio", req.body);
    await saveArtists(artists);
    res.send(adminArtistRow(existing));
    return;
  }

  const newId = nextId(artists);
  const image = await saveUploadedImage(req.file);
  const artist = { id: newId, image };
  saveTextField(artist, "name", req.body);
  saveTextField(artist, "bio", req.body);
  artists.push(artist);
  await saveArtists(artists);
  res.send(adminArtistList(artists));
}));

app.delete("/admin/artists/:id", requireRole("master", "art"), asyncHandler(async (req, res) => {
  let artists = await loadArtists();
  const artist = artists.find((a) => a.id === +req.params.id);
  if (artist) await removeImage(artist.image);
  artists = artists.filter((a) => a.id !== +req.params.id);
  await saveArtists(artists);
  res.send(adminArtistList(artists));
}));

function adminArtistList(artists) {
  return artists.map(adminArtistRow).join("\n");
}

function adminArtistRow(a) {
  const name = escapeHtml(resolveTextField(a, "name", "en", null));
  return `
<div class="admin-row" id="artist-${a.id}">
  <div class="admin-row-info">
    ${a.image ? `<img src="/images/${a.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${name}</span>
    <span class="muted">${escapeHtml(resolveTextField(a, "bio", "en", null))}</span>
  </div>
  <div class="admin-row-actions">
    <button class="btn btn-sm"
      hx-get="/admin/artists/edit/${a.id}"
      hx-target="#artist-${a.id}"
      hx-swap="outerHTML">Edit</button>
    <button class="btn btn-sm btn-danger"
      hx-delete="/admin/artists/${a.id}"
      hx-target="#artist-admin-list"
      hx-swap="innerHTML"
      hx-confirm="Delete ${name}?">Delete</button>
  </div>
</div>`;
}

app.get("/admin/artists/edit/:id", requireRole("master", "art"), asyncHandler(async (req, res) => {
  const artists = await loadArtists();
  const a = artists.find((a) => a.id === +req.params.id);
  if (!a) return res.status(404).send("Not found");
  res.send(`
<div class="admin-row admin-row-edit" id="artist-${a.id}">
  <form hx-post="/admin/artists" hx-target="#artist-${a.id}" hx-swap="outerHTML"
        hx-encoding="multipart/form-data"
        style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;width:100%">
    <input type="hidden" name="id" value="${a.id}">
    ${formTextFieldsHtml([
      { name: "name", label: "Name", valueEn: editTextField(a, "name", "en", null), valueFi: editTextField(a, "name", "fi", null), required: true },
      { name: "bio", label: "Bio", valueEn: editTextField(a, "bio", "en", null), valueFi: editTextField(a, "bio", "fi", null), links: true },
    ])}
    <input type="file" name="image" accept="image/*" class="input">
    ${a.image ? `<span class="muted" style="font-size:0.7rem">Current: ${a.image}</span>` : ""}
    <button class="btn btn-sm">Save</button>
    <button type="button" class="btn btn-sm btn-ghost"
      hx-get="/admin/artists/cancel/${a.id}"
      hx-target="#artist-${a.id}"
      hx-swap="outerHTML">Cancel</button>
  </form>
</div>`);
}));

app.get("/admin/artists/cancel/:id", requireRole("master", "art"), asyncHandler(async (req, res) => {
  const artists = await loadArtists();
  const a = artists.find((a) => a.id === +req.params.id);
  if (!a) return res.send("");
  res.send(adminArtistRow(a));
}));

// --- Helpers ---

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// --- Error handler ---

app.use((err, _req, res, _next) => {
  console.error("ompu error:", err);
  const status = err.status || err.statusCode || 500;
  const message = status === 500 ? "Internal server error" : String(err.message || err);
  if (status === 500) {
    res.status(500).send(`<p class="muted" style="text-align:center;padding:2rem">${message}</p>`);
    return;
  }
  res.status(status).send(message);
});

// --- Start ---

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`ompu running at http://localhost:${PORT}`);
  });
}

module.exports = app;
