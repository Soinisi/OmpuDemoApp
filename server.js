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

const DEFAULT_HOME_CONTENT = `## The Room
om'pu lives behind the old record shop on Vinyl Lane — you won't find a sign, just a warm orange glow spilling from under a heavy door. Step inside and the city disappears. Low ceilings, exposed brick, a wall of vinyl sleeves behind the bar. The sound system wasn't chosen — it was built. Warm, weighty, the kind that makes you feel bass in your chest before you hear it.

The bar itself is a single slab of blackened oak. Behind it, shelves climb to the ceiling — bottles backlit in amber. No TVs. No fruit machines. No neon signs screaming for attention. Just a room that knows exactly what it is and doesn't need to explain itself.

## The Drinks
Every cocktail on the menu was built in this room, for this room. No borrowed recipes, no crowd-pleasing sugar bombs. The Old Fashioned is smoked with hickory. The Margarita runs black from activated charcoal. The Sour changes with the season — whatever fruit is worth using that week.

Beer comes from breweries within fifty kilometres. Wine is natural, funky, alive — poured by people who can tell you the grower's name. If you want a vodka soda you can have one, but nobody's going to pretend it's a good idea.

[See the full menu →](/drinks)

## The Sound
Music here isn't background — it's half the reason people come. Thursdays lean deep and hypnotic. Fridays stretch from funk to Afrobeat to whatever the selector pulled from a crate that afternoon. Saturdays go late — minimal, dub, the kind of techno that feels like a pulse rather than a song.

All vinyl. No laptops. No playlists. Every DJ who plays here knows the room — knows how the sound fills the low corners, knows when to let the track breathe and when to push. Some nights you'll hear records that haven't been pressed since 1978. Some nights you'll hear things you can't find anywhere.

[See who's playing →](/djs)

## The Rules
<strong>30+ only.</strong> Not a gimmick — just the kind of room we want. No ID, no entry. <strong>No photography.</strong> What happens here stays in the low light. <strong>No large groups.</strong> Four people max; six if you book ahead. <strong>No shouting across the bar.</strong> You're three feet from the bartender — use your voice.

## Find Us
42 Vinyl Lane — walk past the record shop, turn left at the courtyard, look for the orange light under the door. Knock twice.

Thursday to Saturday, 20:00 until late. No reservations except for groups of four to six — email room@ompu.bar at least 48 hours ahead.`;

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
      html += `  <h2 class="section-title">${escapeHtml(line.slice(3).trim())}</h2>\n`;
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
  const linkMatch = text.match(/^\[(.+)\]\((.+)\)$/);
  if (linkMatch) {
    const label = linkMatch[1];
    const href = linkMatch[2];
    return `  <p style="margin-top:1.5rem">\n    <a href="${escapeHtml(href)}" class="nav-link" style="font-size:0.85rem">${escapeHtml(label)}</a>\n  </p>\n`;
  }
  return `  <p class="section-text">${text}</p>\n`;
}

const DEFAULT_HOME_CONTENT_FI = `## Tila
om'pu sijaitsee vanhan levykaupan takana Vinyl Lanella — kylttiä ei ole, vain lämmin oranssi valo, joka valuu raskaan oven alta. Astu sisään ja kaupunki katoaa. Matalat katot, paljas tiili, seinällinen levyjä baarin takana. Äänentoistoa ei valittu — se rakennettiin. Lämmin, täyteläinen, sellainen jossa basson tuntee rinnassa ennen kuin sen kuulee.

Itse baarissa on yksi mustaksi hiottu tammilevy. Sen takana hyllyt kohoavat kattoon — pullot valaistuna meripihkan sävyyn. Ei televisioita. Ei hedelmäpelejä. Ei uhmakkaasti huomiota vaativia neonkylttejä. Vain huone, joka tietää tasan mitä on eikä tarvitse selitellä itseään.

## Juomat
Jokainen listan cocktail syntyi tässä huoneessa tätä huonetta varten. Ei lainattuja reseptejä, ei massojen mieltä miellyttäviä sokeripommeja. Old Fashioned savustetaan hikkorilla. Margarita mustuu aktiivihiilestä. Sour vaihtuu vuodenajan mukaan — sen mukaan, mikä hedelmä on sillä viikolla käyttämisen arvoinen.

Olut tulee enintään viidenkymmenen kilometrin päästä. Viini on luonnollista, omituista, elävää — tarjoilee ihminen, joka osaa kertoa viljelijän nimen. Jos haluat vodkasoodan, voit saada sellaisen, mutta kukaan ei teeskentele sen olevan hyvä idea.

[Katso koko juomalista →](/drinks)

## Ääni
Musiikki ei ole täällä taustaa — se on puoli syytä tulla. Torstait kallistuvat syviin ja hypnoottisiin sävyihin. Perjantait venyvät funkista afrobeatistä siihen, mitä valitsija kaivoi laatikostaan sinä iltapäivänä. Lauantait venyvät pitkälle — minimalia, dubia, sellaista technoa joka tuntuu pulssilta eikä kappaleelta.

Kaikki vinyyliltä. Ei kannettavia. Ei soittolistoja. Jokainen täällä soittava DJ tuntee huoneen — tietää, miten ääni täyttää matalat nurkat, koska antaa kappaleen hengittää ja koska painaa. Joidenkin iltojen aikana kuulet levyjä, joita ei ole painettu vuoden 1978 jälkeen. Joidenkin iltojen aikana kuulet asioita, joita et löydä mistään muualta.

[Katso kuka soittaa →](/djs)

## Säännöt
<strong>Vain 30+.</strong> Ei mikään gimmick — vain sellainen huone, jollaisen haluamme. Ei henkkareita, ei sisäänpääsyä. <strong>Ei valokuvia.</strong> Se mikä täällä tapahtuu, jää hämärään. <strong>Ei suuria seurueita.</strong> Enintään neljä ihmistä; kuusi, jos varaat etukäteen. <strong>Ei huutamista baaritiskin yli.</strong> Olet kolmen jalan päässä baarimikosta — käytä ääntäsi.

## Löydät meidät
Vinyl Lane 42 — kävele levykaupan ohi, käänny vasemmalle sisäpihalla, etsi oranssia valoa oven alta. Koputa kahdesti.

Torstaista lauantaihin, 20:00 myöhään asti. Ei pöytävarauksia paitsi 4–6 hengen seurueille — lähetä sähköpostia room@ompu.bar vähintään 48 tuntia etukäteen.`;

const STRINGS = {
  en: {
    "nav.drinks": "Drinks",
    "nav.djs": "DJs",
    "nav.art": "Art",
    "nav.language": "Language",
    "lang.en": "English",
    "lang.fi": "Finnish",
    "home.title": "Home",
    "home.tagline": "Drinks. Music. After dark.",
    "home.hours": "THU–SAT 20:00–02:00",
    "drinks.title": "Drinks",
    "drinks.subtitle": "Crafted. No shortcuts.",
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
    "djs.subtitle": "The sound of ompu.",
    "djs.upcoming": "Upcoming",
    "djs.empty": "No upcoming sets. Check back soon.",
    "djs.past": "Past Sets",
    "art.title": "Art",
    "art.subtitle": "Work exhibited inside the room. Rotating monthly.",
    "art.artists": "Artists",
    "art.artworks": "Artworks",
    "art.empty": "No artworks yet.",
    "footer.hours": "Thu–Sat 20:00–02:00",
    "footer.address": "42 Vinyl Lane",
    "footer.rule": "30+ only",
  },
  fi: {
    "nav.drinks": "Juomat",
    "nav.djs": "DJ:t",
    "nav.art": "Taide",
    "nav.language": "Kieli",
    "lang.en": "englanti",
    "lang.fi": "suomi",
    "home.title": "Etusivu",
    "home.tagline": "Juomat. Musiikki. Yön tullen.",
    "home.hours": "TO–LA 20:00–02:00",
    "drinks.title": "Juomat",
    "drinks.subtitle": "Valmistettu huolella. Ilman oikoteitä.",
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
    "djs.subtitle": "Ompun soundi.",
    "djs.upcoming": "Tulossa",
    "djs.empty": "Ei tulevia settejä. Tarkista myöhemmin uudelleen.",
    "djs.past": "Menneet setit",
    "art.title": "Taide",
    "art.subtitle": "Tilassa esillä olevaa taidetta. Vaihtuu kuukausittain.",
    "art.artists": "Taiteilijat",
    "art.artworks": "Teokset",
    "art.empty": "Ei teoksia vielä.",
    "footer.hours": "To–La 20:00–02:00",
    "footer.address": "Vinyl Lane 42",
    "footer.rule": "Vain 30+",
  },
};

function getLang(req) {
  return getCookie(req, LANG_COOKIE) === "fi" ? "fi" : "en";
}

function translate(lang, key, fallback) {
  return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || fallback || key;
}

function defaultHomeContent(lang) {
  return lang === "fi" ? DEFAULT_HOME_CONTENT_FI : DEFAULT_HOME_CONTENT;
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
  const footerHours = opts.footerHours || tr("footer.hours");
  const footerAddress = opts.footerAddress || tr("footer.address");
  const footerRule = opts.footerRule || tr("footer.rule");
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
    <p>${footerHours} &nbsp;|&nbsp; ${footerAddress} &nbsp;|&nbsp; ${footerRule}</p>
  </footer>
</body>
</html>`;
}

function indent(str, n) {
  const pad = " ".repeat(n);
  return str
    .split("\n")
    .map((line) => (line ? pad + line : line))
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
  const tagline = site.hero_tagline || tr("home.tagline");
  const hoursText = site.hero_opening_hours || tr("home.hours");
  const hoursLines = hoursText.split("\n").map(l => l.trim()).filter(Boolean);
  const bodyContent = renderHomeContent(site.home_content || defaultHomeContent(lang));
  res.send(
    layout(
      tr("home.title"),
      `
<div class="hero">
  ${site.hero_image ? `<div class="hero-bg"><img src="/images/${site.hero_image}" class="hero-bg-img"></div>` : ""}
  <img src="/logo.svg" alt="ompu" class="hero-logo">
  <p class="hero-tagline">${escapeHtml(tagline)}</p>
  <div class="hero-hours">
    ${hoursLines.map(escapeHtml).join('<span class="hero-dot"></span>')}
  </div>
</div>

${bodyContent}`,
      { lang, next: req.originalUrl, footerHours: site.footer_hours, footerAddress: site.footer_address, footerRule: site.footer_rule }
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
  <p class="page-subtitle">${site.drinks_subtitle || tr("drinks.subtitle")}</p>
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
      { lang, active: "drinks", next: req.originalUrl, subtitle: site.drinks_subtitle, footerHours: site.footer_hours, footerAddress: site.footer_address, footerRule: site.footer_rule }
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
  ${items.map(drinkCard).join("\n  ")}
</div>`;
    })
    .join("\n");
}

function drinkCard(d) {
  return `
<div class="drink-item reveal">
  ${d.image ? `<img src="/images/${d.image}" class="drink-photo">` : ""}
  <h3 class="drink-name">${d.name}</h3>
  ${d.price != null ? `<span class="drink-price" data-price="${d.price}">€${formatPrice(d.price)}</span>` : ""}
  <p class="drink-desc">${d.description}</p>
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
  <p class="page-subtitle">${site.djs_subtitle || tr("djs.subtitle")}</p>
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
    { lang, active: "djs", next: req.originalUrl, subtitle: site.djs_subtitle, footerHours: site.footer_hours, footerAddress: site.footer_address, footerRule: site.footer_rule }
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
    <span class="dj-time">${d.time}</span>
  </div>
  <div class="dj-info">
    <h3 class="dj-name">${d.name}</h3>
    <span class="tag">${d.genre}</span>
  </div>
  <p class="dj-bio">${d.bio}</p>
</div>`;
}

app.get("/art", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const tr = (key) => translate(lang, key);
  const artworks = await loadArtworks();
  const artists = await loadArtists();
  const site = await loadSite();
  res.send(
    layout(
      tr("art.title"),
      `
<div class="page-header">
  <h1 class="page-title">${tr("art.title")}</h1>
  <p class="page-subtitle">${site.art_subtitle || tr("art.subtitle")}</p>
</div>
${artists.length ? artistsSection(artists, lang) : ""}
<section class="section reveal">
  <h2 class="section-title">${tr("art.artworks")}</h2>
  <div class="artwork-list">
${artworks.length
  ? artworks.map(artworkCard).join("\n")
  : `<p class="empty">${tr("art.empty")}</p>`}
  </div>
</section>`
    ,
    { lang, active: "art", next: req.originalUrl, subtitle: site.art_subtitle, footerHours: site.footer_hours, footerAddress: site.footer_address, footerRule: site.footer_rule }
    )
  );
}));

function artistsSection(artists, lang) {
  return `
<section class="section reveal">
  <h2 class="section-title">${translate(lang, "art.artists")}</h2>
  <div class="artist-list">
    ${artists.map(artistCard).join("\n  ")}
  </div>
</section>`;
}

function artistCard(a) {
  return `
<div class="artist-item reveal">
  ${a.image ? `<img src="/images/${a.image}" class="artist-photo" loading="lazy">` : ""}
  <h3 class="artist-name">${a.name}</h3>
  <p class="artist-bio">${a.bio}</p>
</div>`;
}

function artworkCard(a) {
  return `
<div class="artwork-item reveal">
  ${a.image ? `<img src="/images/${a.image}" class="artwork-photo" loading="lazy">` : ""}
  <h3 class="artwork-name">${a.name}</h3>
  <p class="artwork-desc">${a.description}</p>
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

function sitePageBody(site) {
  const currentContent = site.home_content || DEFAULT_HOME_CONTENT;
  return `
<h1 class="page-title">Site</h1>
<div class="admin-add-form">
  <h2>Hero Image</h2>
  ${site.hero_image ? `<p class="muted" style="margin-bottom:1rem"><img src="/images/${site.hero_image}" class="site-thumb"></p>` : ""}
  <form hx-post="/admin/site" hx-encoding="multipart/form-data" hx-target="body" hx-swap="innerHTML">
    <input type="file" name="image" accept="image/*" class="input">
    <button class="btn">Upload</button>
  </form>
  ${site.hero_image ? `
  <form hx-post="/admin/site/remove-hero" hx-target="body" hx-swap="innerHTML" style="margin-top:0.5rem">
    <button class="btn btn-danger btn-sm">Remove</button>
  </form>` : ""}
</div>
<div class="admin-add-form">
  <h2>Hero Text</h2>
  <form hx-post="/admin/site/texts" hx-target="body" hx-swap="innerHTML">
    <div style="display:flex;flex-direction:column;gap:1rem;width:100%;max-width:420px">
      <div>
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">Tagline</label>
        <input type="text" name="hero_tagline" value="${escapeHtml(site.hero_tagline || "Drinks. Music. After dark.")}" class="input" style="width:100%">
      </div>
      <div>
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">Opening Hours (one per line)</label>
        <textarea name="hero_opening_hours" rows="3" class="input" style="width:100%;resize:vertical">${escapeHtml(site.hero_opening_hours || "THU–SAT 20:00–02:00")}</textarea>
      </div>
      <div>
        <button class="btn">Save</button>
      </div>
    </div>
  </form>
</div>
<div class="admin-add-form">
  <h2>Homepage Content</h2>
  <p class="muted" style="font-size:0.75rem;margin-bottom:0.75rem;line-height:1.5">
    Lines starting with <code>## </code> become section headings.<br>
    Separate paragraphs with a blank line.<br>
    Use <code>[Label](URL)</code> to create a link.<br>
    Any number of sections — add or remove freely.
  </p>
  <form hx-post="/admin/site/home" hx-target="body" hx-swap="innerHTML">
    <div style="display:flex;flex-direction:column;gap:1rem;width:100%;max-width:700px">
      <textarea name="home_content" rows="20" class="input" style="width:100%;resize:vertical;font-family:monospace;font-size:0.8rem;line-height:1.4">${escapeHtml(currentContent)}</textarea>
      <div>
        <button class="btn">Save</button>
      </div>
    </div>
  </form>
</div>
<div class="admin-add-form">
  <h2>Footer &amp; Subtitles</h2>
  <form hx-post="/admin/site/texts/footer" hx-target="body" hx-swap="innerHTML">
    <div style="display:flex;flex-direction:column;gap:1rem;width:100%;max-width:420px">
      <div>
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">Footer Hours</label>
        <input type="text" name="footer_hours" value="${escapeHtml(site.footer_hours || "Thu–Sat 20:00–02:00")}" class="input" style="width:100%">
      </div>
      <div>
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">Footer Address</label>
        <input type="text" name="footer_address" value="${escapeHtml(site.footer_address || "42 Vinyl Lane")}" class="input" style="width:100%">
      </div>
      <div>
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">Footer Rule</label>
        <input type="text" name="footer_rule" value="${escapeHtml(site.footer_rule || "30+ only")}" class="input" style="width:100%">
      </div>
      <div style="border-top:1px solid var(--divider);padding-top:1rem;margin-top:0.5rem">
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">Drinks Subtitle</label>
        <input type="text" name="drinks_subtitle" value="${escapeHtml(site.drinks_subtitle || "Crafted. No shortcuts.")}" class="input" style="width:100%">
      </div>
      <div>
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">DJs Subtitle</label>
        <input type="text" name="djs_subtitle" value="${escapeHtml(site.djs_subtitle || "The sound of ompu.")}" class="input" style="width:100%">
      </div>
      <div>
        <label class="muted" style="font-size:0.75rem;display:block;margin-bottom:0.3rem">Art Subtitle</label>
        <input type="text" name="art_subtitle" value="${escapeHtml(site.art_subtitle || "Work exhibited inside the room. Rotating monthly.")}" class="input" style="width:100%">
      </div>
      <div>
        <button class="btn">Save</button>
      </div>
    </div>
  </form>
</div>
<div class="admin-add-form">
  <h2>Backups</h2>
  <p class="muted" style="font-size:0.75rem;margin-bottom:0.75rem;line-height:1.5">Auto-snapshot on every login. Last 50 kept.</p>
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
  res.send(adminLayout("Admin — Site", sitePageBody(site), getRole(req)));
}));

app.post("/admin/site/remove-hero", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  await removeImage(site.hero_image);
  site.hero_image = "";
  await saveSite(site);
  res.send(adminLayout("Admin — Site", sitePageBody(site), getRole(req)));
}));

app.post("/admin/site/texts", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  site.hero_tagline = (req.body.hero_tagline || "").trim();
  site.hero_opening_hours = (req.body.hero_opening_hours || "").trim();
  await saveSite(site);
  res.send(adminLayout("Admin — Site", sitePageBody(site), getRole(req)));
}));

app.post("/admin/site/texts/footer", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  site.footer_hours = (req.body.footer_hours || "").trim();
  site.footer_address = (req.body.footer_address || "").trim();
  site.footer_rule = (req.body.footer_rule || "").trim();
  site.drinks_subtitle = (req.body.drinks_subtitle || "").trim();
  site.djs_subtitle = (req.body.djs_subtitle || "").trim();
  site.art_subtitle = (req.body.art_subtitle || "").trim();
  await saveSite(site);
  res.send(adminLayout("Admin — Site", sitePageBody(site), getRole(req)));
}));

app.post("/admin/site/home", requireRole("master"), asyncHandler(async (req, res) => {
  const site = await loadSite();
  site.home_content = (req.body.home_content || "").trim();
  await saveSite(site);
  res.send(adminLayout("Admin — Site", sitePageBody(site), getRole(req)));
}));

// --- Backups ---

app.get("/admin/backups", requireRole("master"), asyncHandler(async (_req, res) => {
  if (!USE_BLOBS) return res.send('<p class="muted">No backups in local mode.</p>');
  const backupStore = getBackupStore();
  if (!backupStore) return res.send('<p class="muted">Backups unavailable on preview deploys.</p>');
  const { blobs } = await backupStore.list();
  const keys = blobs.map((b) => b.key).sort().reverse();
  if (!keys.length) return res.send('<p class="muted">No backups yet.</p>');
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
<div id="drink-admin-list">
  ${adminDrinkList(drinks)}
</div>
<div class="admin-add-form">
  <h2>Add Drink</h2>
  <form hx-post="/admin/drinks" hx-target="#drink-admin-list" hx-swap="innerHTML"
        hx-encoding="multipart/form-data" hx-on::after-request="this.reset()">
    <input name="name" placeholder="Name" class="input" required>
    <select name="category" class="input">
          ${categoryDropdown("cocktails")}
        </select>
    <input name="description" placeholder="Description" class="input">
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
  const { id, name, category, description, price } = req.body;

  const existing = +id > 0 ? drinks.find((d) => d.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    Object.assign(existing, { name, category, description, price: parsePrice(price) });
    await saveDrinks(drinks);
    res.send(adminDrinkRow(existing));
    return;
  }

  const newId = nextId(drinks);
  const image = await saveUploadedImage(req.file);
  drinks.push({
    id: newId, name, category, description, price: parsePrice(price),
    image,
  });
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
  return `
<div class="admin-row" id="drink-${d.id}">
  <div class="admin-row-info">
    ${d.image ? `<img src="/images/${d.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${d.name}</span>
    <span class="tag">${d.category}</span>
    <span class="muted">${d.description}</span>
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
      hx-confirm="Delete ${d.name}?">Delete</button>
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
    <input name="name" value="${d.name}" class="input" style="flex:1;min-width:120px">
    <select name="category" class="input">
          ${categoryDropdown(d.category)}
        </select>
    <input name="description" value="${d.description}" class="input" style="flex:2;min-width:150px">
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
<div id="dj-admin-list">
  ${adminDJList(djs)}
</div>
<div class="admin-add-form">
  <h2>Bulk Add</h2>
  <p class="muted" style="font-size:0.75rem;margin-bottom:0.75rem;line-height:1.5">
    Paste one DJ per line.<br>
    Format: <code>name | date | time | genre | bio</code><br>
    <code>name</code> and <code>date</code> (dd/mm/yyyy) are required;
    <code>time</code>, <code>genre</code> and <code>bio</code> are optional.<br>
    Example: <code>DJ Solstice | 20/06/2026 | 22:00 | Deep House | Berlin-trained selector</code>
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
    <input name="name" placeholder="Name" class="input" required>
    <input name="genre" placeholder="Genre" class="input" required>
    <input name="date" type="text" placeholder="dd/mm/yyyy" class="input" required>
    <input name="time" type="time" class="input" required>
    <input name="bio" placeholder="Short bio" class="input">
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
  const { id, name, genre, date, time, bio } = req.body;
  const parsedDate = parseEUDate(date);
  if (!parsedDate) {
    return res.status(400).send(`<p style="color:#E85D04">Invalid date — use dd/mm/yyyy.</p>`);
  }

  const existing = +id > 0 ? djs.find((d) => d.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    Object.assign(existing, { name, genre, date: parsedDate, time, bio });
    await saveDJs(djs);
    res.send(adminDJRow(existing));
    return;
  }

  const newId = nextId(djs);
  const image = await saveUploadedImage(req.file);
  djs.push({
    id: newId, name, genre, date: parsedDate, time, bio,
    image,
  });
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
    if (djs.some((d) => d.name === item.name && d.date === item.date)) {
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
  return `
<div class="admin-row" id="dj-${d.id}">
  <div class="admin-row-info">
    ${d.image ? `<img src="/images/${d.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${d.name}</span>
    <span class="tag">${d.genre}</span>
    <span class="muted">${formatEUDate(d.date)} ${d.time}</span>
    <span>${d.bio}</span>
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
      hx-confirm="Delete ${d.name}?">Delete</button>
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
    <input name="name" value="${d.name}" class="input" style="flex:1;min-width:120px">
    <input name="genre" value="${d.genre}" class="input" style="width:140px">
    <input name="date" type="text" placeholder="dd/mm/yyyy" value="${formatEUDate(d.date)}" class="input" style="width:140px">
    <input name="time" type="time" value="${d.time}" class="input" style="width:110px">
    <input name="bio" value="${d.bio}" class="input" style="flex:2;min-width:150px">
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

<h2 class="section-title">Artists</h2>
<div id="artist-admin-list">
  ${adminArtistList(artists)}
</div>
<div class="admin-add-form">
  <h2>Add Artist</h2>
  <form hx-post="/admin/artists" hx-target="#artist-admin-list" hx-swap="innerHTML"
        hx-encoding="multipart/form-data" hx-on::after-request="this.reset()">
    <input name="name" placeholder="Name" class="input" required>
    <input name="bio" placeholder="Bio" class="input" style="flex:2;min-width:200px">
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
    <input name="name" placeholder="Name" class="input" required>
    <input name="description" placeholder="Description" class="input" style="flex:2;min-width:200px">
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
  const { id, name, description } = req.body;

  const existing = +id > 0 ? artworks.find((a) => a.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    Object.assign(existing, { name, description });
    await saveArtworks(artworks);
    res.send(adminArtworkRow(existing));
    return;
  }

  const newId = nextId(artworks);
  const image = await saveUploadedImage(req.file);
  artworks.push({ id: newId, name, description, image });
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
  return `
<div class="admin-row" id="artwork-${a.id}">
  <div class="admin-row-info">
    ${a.image ? `<img src="/images/${a.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${a.name}</span>
    <span class="muted">${a.description}</span>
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
      hx-confirm="Delete ${a.name}?">Delete</button>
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
    <input name="name" value="${a.name}" class="input" style="flex:1;min-width:150px">
    <input name="description" value="${a.description}" class="input" style="flex:2;min-width:200px">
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
  const { id, name, bio } = req.body;

  const existing = +id > 0 ? artists.find((a) => a.id === +id) : null;

  if (existing) {
    if (req.file) {
      await removeImage(existing.image);
      existing.image = await saveUploadedImage(req.file);
    }
    Object.assign(existing, { name, bio });
    await saveArtists(artists);
    res.send(adminArtistRow(existing));
    return;
  }

  const newId = nextId(artists);
  const image = await saveUploadedImage(req.file);
  artists.push({ id: newId, name, bio, image });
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
  return `
<div class="admin-row" id="artist-${a.id}">
  <div class="admin-row-info">
    ${a.image ? `<img src="/images/${a.image}" class="admin-thumb">` : ""}
    <span class="admin-row-name">${a.name}</span>
    <span class="muted">${a.bio}</span>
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
      hx-confirm="Delete ${a.name}?">Delete</button>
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
    <input name="name" value="${a.name}" class="input" style="flex:1;min-width:150px">
    <input name="bio" value="${a.bio}" class="input" style="flex:2;min-width:200px">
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
