const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const TEST_PW = "test-password";
const DJ_PW = "dj-password";
const ART_PW = "art-password";

// Backup data files
const drinksPath = path.join(__dirname, "..", "data", "drinks.json");
const djsPath = path.join(__dirname, "..", "data", "djs.json");
const sitePath = path.join(__dirname, "..", "data", "site.json");
const artworksPath = path.join(__dirname, "..", "data", "artworks.json");
const artistsPath = path.join(__dirname, "..", "data", "artists.json");
const drinksBackup = fs.readFileSync(drinksPath, "utf-8");
const djsBackup = fs.readFileSync(djsPath, "utf-8");
const siteBackup = fs.readFileSync(sitePath, "utf-8");
const artworksBackup = fs.readFileSync(artworksPath, "utf-8");
const artistsBackup = fs.readFileSync(artistsPath, "utf-8");

process.env.ADMIN_PASSWORD = TEST_PW;
process.env.DJ_PASSWORD = DJ_PW;
process.env.ART_PASSWORD = ART_PW;
const app = require("../server");

let server, baseURL;

before(() => {
  return new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, () => {
      baseURL = `http://localhost:${server.address().port}`;
      resolve();
    });
  });
});

after(() => {
  server.close();
  fs.writeFileSync(drinksPath, drinksBackup);
  fs.writeFileSync(djsPath, djsBackup);
  fs.writeFileSync(sitePath, siteBackup);
  fs.writeFileSync(artworksPath, artworksBackup);
  fs.writeFileSync(artistsPath, artistsBackup);
  delete process.env.ADMIN_PASSWORD;
  delete process.env.DJ_PASSWORD;
  delete process.env.ART_PASSWORD;
});

async function fetch(path, opts = {}) {
  const res = await globalThis.fetch(baseURL + path, {
    redirect: "manual",
    ...opts,
  });
  const text = await res.text();
  return { status: res.status, text, headers: res.headers };
}

// Find the nearest id="...-N" before a given name in HTML
function findRowId(html, prefix, name) {
  const idx = html.indexOf(name);
  if (idx === -1) return null;
  const before = html.slice(0, idx);
  const matches = [...before.matchAll(new RegExp(`id="${prefix}-(\\d+)"`, "g"))];
  return matches.length ? matches[matches.length - 1][1] : null;
}

// --- Public pages ---

describe("Public pages", () => {
  it("GET / returns home page", async () => {
    const { status, text } = await fetch("/");
    assert.equal(status, 200);
    assert.match(text, /ompu/);
    assert.match(text, /The Room/);
    assert.match(text, /42 Vinyl Lane/);
  });

  it("GET /drinks returns full drinks page", async () => {
    const { status, text } = await fetch("/drinks");
    assert.equal(status, 200);
    assert.match(text, /Draft IPA/);
    assert.match(text, /Hard Spirits/);
    assert.match(text, /Beer, Cider &amp; Others/);
    assert.match(text, /drink-item/);
    assert.match(text, /drink-group-title/);
  });

  it("GET /drinks?tab=3 returns cocktails fragment", async () => {
    const { status, text } = await fetch("/drinks?tab=3");
    assert.equal(status, 200);
    assert.match(text, /Ompu Old Fashioned/);
    assert.match(text, /Espresso Martini/);
    assert.match(text, /Ember Sour/);
    assert.match(text, /Black Margarita/);
    assert.doesNotMatch(text, /<!DOCTYPE html>/);
  });

  it("GET /drinks?tab=0 returns beer categories with sub-headers", async () => {
    const { status, text } = await fetch("/drinks?tab=0");
    assert.equal(status, 200);
    assert.match(text, /Draft IPA/);
    assert.match(text, /House Cider/);
    assert.match(text, /Hard Seltzer/);
    assert.match(text, /drink-group-title/);
    assert.doesNotMatch(text, /Ompu Old Fashioned/);
    assert.doesNotMatch(text, /<!DOCTYPE html>/);
  });

  it("GET /djs returns DJs page with upcoming and past", async () => {
    const { status, text } = await fetch("/djs");
    assert.equal(status, 200);
    assert.match(text, /Upcoming/);
    assert.match(text, /Past Sets/);
    assert.match(text, /DJ Solstice/);
    assert.match(text, /MIRA/);
    assert.match(text, /dj-item/);
  });

  it("GET /art returns art page with artists and artworks", async () => {
    const { status, text } = await fetch("/art");
    assert.equal(status, 200);
    assert.match(text, /Artists/);
    assert.match(text, /Elena Vos/);
    assert.match(text, /artist-item/);
    assert.match(text, /Emerge/);
    assert.match(text, /artwork-item/);
  });
});

// --- Location / Google Maps ---

describe("Google Maps location", () => {
  const fi = { cookie: "ompu_lang=fi" };
  const mapsUrl = "https://www.google.com/maps/search/?api=1&amp;query=" + encodeURIComponent("Siltasaarenkatu 15, Helsinki");
  const embedUrl = "https://www.google.com/maps?q=" + encodeURIComponent("Siltasaarenkatu 15, Helsinki") + "&amp;z=15&amp;output=embed";

  it("renders an accessible location section with a clickable embedded map in both languages", async () => {
    for (const { headers, heading, ariaLabel, iframeTitle } of [
      {
        headers: {},
        heading: "Location",
        ariaLabel: "Open Siltasaarenkatu 15, Helsinki in Google Maps (opens in a new tab)",
        iframeTitle: "Map showing Siltasaarenkatu 15, Helsinki",
      },
      {
        headers: fi,
        heading: "Sijainti",
        ariaLabel: "Avaa Siltasaarenkatu 15, Helsinki Google Mapsissa (uusi välilehti)",
        iframeTitle: "Kartta: Siltasaarenkatu 15, Helsinki",
      },
    ]) {
      const { status, text } = await fetch("/", { headers });
      assert.equal(status, 200);
      assert.match(text, /<section class="section location reveal" id="location" aria-labelledby="location-title">/);
      assert.match(text, new RegExp(`<h2 class="section-title" id="location-title">${heading}</h2>`));
      assert.match(text, /<p class="location-address">Siltasaarenkatu 15, Helsinki<\/p>/);
      const iframe = text.match(/<iframe class="location-map-frame"[^>]*><\/iframe>/)[0];
      assert.ok(iframe.includes(`src="${embedUrl}"`));
      assert.ok(iframe.includes(`title="${iframeTitle}"`));
      assert.match(iframe, /loading="lazy"/);
      assert.match(iframe, /allowfullscreen/);
      const overlay = text.match(/<a class="location-map-overlay"[^>]*><\/a>/)[0];
      assert.ok(overlay.includes(`href="${mapsUrl}"`));
      assert.match(overlay, /target="_blank"/);
      assert.match(overlay, /rel="noopener noreferrer"/);
      assert.match(overlay, /hx-boost="false"/);
      assert.ok(overlay.includes(`aria-label="${ariaLabel}"`));
      assert.ok(text.indexOf('class="location-map-frame"') < text.indexOf('class="location-map-overlay"'));
    }
  });

  it("places the embedded map at the end of the home info page in both languages", async () => {
    for (const { headers, lastInfoText } of [
      { headers: {}, lastInfoText: "Find Us" },
      { headers: fi, lastInfoText: "Yhteystiedot" },
    ]) {
      const { text } = await fetch("/", { headers });
      const main = text.match(/<main[^>]*>([\s\S]*?)<\/main>/)[1];
      const locationAt = main.indexOf('<section class="section location reveal" id="location"');
      assert.ok(locationAt > main.indexOf(lastInfoText));
      assert.equal(main.lastIndexOf("<section"), locationAt);
    }
  });

  it("encodes the address in the Google Maps overlay and embed URLs with no raw spaces", async () => {
    const { text } = await fetch("/");
    const href = text.match(/<a class="location-map-overlay" href="([^"]+)"/)[1];
    const url = href.replace(/&amp;/g, "&");
    assert.equal(url, "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Siltasaarenkatu 15, Helsinki"));
    assert.match(url, /Siltasaarenkatu%2015%2C%20Helsinki/);
    assert.doesNotMatch(url, / /);

    const embedSrc = text.match(/<iframe class="location-map-frame" src="([^"]+)"/)[1].replace(/&amp;/g, "&");
    assert.equal(embedSrc, "https://www.google.com/maps?q=" + encodeURIComponent("Siltasaarenkatu 15, Helsinki") + "&z=15&output=embed");
    assert.match(embedSrc, /Siltasaarenkatu%2015%2C%20Helsinki/);
    assert.doesNotMatch(embedSrc, / /);
  });

  it("removes the separate map links while keeping footer address text on every public page", async () => {
    for (const page of ["/", "/drinks", "/djs", "/art"]) {
      const { text } = await fetch(page);
      assert.doesNotMatch(text, /class="location-link"|class="footer-map-link"|role="link"/);
      assert.doesNotMatch(text, />Open in Google Maps</);
    }
    const home = await fetch("/");
    assert.equal((home.text.match(/google\.com\/maps/g) || []).length, 2, "one embedded iframe and one overlay link on home");
    const other = await fetch("/drinks");
    assert.doesNotMatch(other.text, /google\.com\/maps/);
    assert.match(other.text, /<footer class="footer">\s*<p>[^<]*42 Vinyl Lane[^<]*<\/p>\s*<\/footer>/);
    const finnish = await fetch("/drinks", { headers: fi });
    assert.match(finnish.text, /<footer class="footer">\s*<p>[^<]*Siltasaarenkatu 15[^<]*<\/p>\s*<\/footer>/);
  });

  it("keeps admin-managed footer addresses and production data unchanged while pinning Siltasaarenkatu 15", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    try {
      const site = JSON.parse(backup);
      site.footer_address = "Admin Address 1";
      site.footer_address_fi = "Yllapidon Osoite 1";
      const raw = JSON.stringify(site, null, 2);
      fs.writeFileSync(sitePath, raw);

      const en = await fetch("/");
      const finnish = await fetch("/", { headers: fi });
      assert.match(en.text, /Admin Address 1/);
      assert.match(finnish.text, /Yllapidon Osoite 1/);
      for (const page of [en.text, finnish.text]) {
        assert.ok(page.includes(mapsUrl));
        assert.match(page, /<p class="location-address">Siltasaarenkatu 15, Helsinki<\/p>/);
      }
      assert.equal(fs.readFileSync(sitePath, "utf-8"), raw, "GET must not rewrite admin-managed site data");
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });
});

// --- Language support ---

describe("Language support", () => {
  const fi = { cookie: "ompu_lang=fi" };

  it("defaults to English", async () => {
    const { status, text } = await fetch("/");
    assert.equal(status, 200);
    assert.match(text, /<html lang="en">/);
    assert.match(text, /The Room/);
    assert.match(text, />Drinks</);
    assert.match(text, />DJs</);
    assert.match(text, />Art</);
    assert.match(text, /href="\/lang\/fi\?next=%2F"/);
  });

  it("serves Finnish pages via language cookie", async () => {
    const home = await fetch("/", { headers: fi });
    assert.equal(home.status, 200);
    assert.match(home.text, /<html lang="fi">/);
    assert.match(home.text, /<title>Etusivu — ompu<\/title>/);
    assert.match(home.text, />Juomat</);
    assert.match(home.text, />Taide</);
    assert.match(home.text, /Om&#39;pu/);
    assert.match(home.text, /Me OM'PU olemme baari/);
    assert.match(home.text, /Bingot/);
    assert.match(home.text, /Yhteystiedot/);
    assert.match(home.text, /Ompunniko@gmail\.com/);
    assert.match(home.text, /0975356968/);
    assert.match(home.text, /www\.facebook\.com\/ompu\.bar/);
    assert.match(home.text, /Instagram: barompu/);
    assert.match(home.text, /aria-label="Kieli"/);
    // Values stored in data/site.json render in the active language
    assert.match(home.text, /Juomat\. Musiikki\. Taide\./);
    assert.match(home.text, /Siltasaarenkatu 15/);
    assert.match(home.text, /Vain 18\+/);
  });

  it("switcher sets a long-lived root cookie and preserves the URL", async () => {
    const res = await fetch("/lang/fi?next=/drinks", { redirect: "manual" });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "/drinks");
    const setCookie = res.headers.get("set-cookie");
    assert.match(setCookie, /ompu_lang=fi/);
    assert.match(setCookie, /Path=\//i);
    assert.match(setCookie, /Max-Age=31536000/);

    const cookie = setCookie.split(";")[0];
    const drinks = await fetch("/drinks", { headers: { cookie } });
    assert.match(drinks.text, /<html lang="fi">/);
    assert.match(drinks.text, /Olut, siideri ja muut/);
    assert.match(drinks.text, /Väkevät viinat/);
    assert.match(drinks.text, /Cocktailit/);
    assert.match(drinks.text, /Draft IPA/);
    assert.match(drinks.text, /Kaikenlaisia juomia\. Hanassa on Olvia, Sandelsia ja Westonsia\./);

    const djs = await fetch("/djs", { headers: { cookie } });
    assert.match(djs.text, /<html lang="fi">/);
    assert.match(djs.text, /Ohjelma/);
    assert.match(djs.text, /Tulossa/);
    assert.match(djs.text, /Ei tulevia settejä/);
    assert.match(djs.text, /Menneet setit/);
    assert.match(djs.text, /Ompun soundi\./);

    const art = await fetch("/art", { headers: { cookie } });
    assert.match(art.text, /<html lang="fi">/);
    assert.match(art.text, /Taiteilijat/);
    assert.match(art.text, /Teokset/);
    assert.match(art.text, /Elena Vos/);
    assert.match(art.text, /Om'pu galleria\./);
  });

  it("rejects open redirect targets in next", async () => {
    for (const target of ["/\\evil.com", "/\t/evil.com", "/\n/evil.com", "//evil.com", "https://evil.com", "/.//evil.com", "/..//evil.com", "/%2e//evil.com", "/a/..//evil.com?x=1"]) {
      const res = await fetch("/lang/fi?next=" + encodeURIComponent(target), { redirect: "manual" });
      assert.equal(res.status, 302);
      assert.equal(res.headers.get("location"), "/", JSON.stringify(target));
    }
    const ok = await fetch("/lang/fi?next=" + encodeURIComponent("/drinks?tab=1"), { redirect: "manual" });
    assert.equal(ok.headers.get("location"), "/drinks?tab=1");
  });

  it("opts language switcher links out of htmx boosting", async () => {
    const { text } = await fetch("/", { headers: fi });
    assert.match(text, /<a [^>]*href="\/lang\/en\?[^"]*"[^>]*hx-boost="false"/);
    assert.match(text, /<a [^>]*href="\/lang\/fi\?[^"]*"[^>]*hx-boost="false"/);
  });

  it("falls back to English for unknown language cookie", async () => {
    const { status, text } = await fetch("/", { headers: { cookie: "ompu_lang=sv" } });
    assert.equal(status, 200);
    assert.match(text, /<html lang="en">/);
    assert.match(text, /The Room/);
    assert.doesNotMatch(text, /Bingot/);
  });

  it("handles malformed language cookies without errors", async () => {
    for (const path of ["/", "/drinks", "/djs", "/art"]) {
      const { status, text } = await fetch(path, { headers: { cookie: "ompu_lang=%E0%A4%A" } });
      assert.equal(status, 200);
      assert.match(text, /<html lang="en">/);
    }
  });

  it("localizes htmx drink fragments via cookie", async () => {
    const en = await fetch("/drinks?tab=0");
    assert.equal(en.status, 200);
    assert.match(en.text, /Beer/);
    assert.match(en.text, /Cider/);
    assert.match(en.text, /Others/);
    assert.doesNotMatch(en.text, /<!DOCTYPE html>/);

    const finnish = await fetch("/drinks?tab=0", { headers: fi });
    assert.equal(finnish.status, 200);
    assert.match(finnish.text, /Olut/);
    assert.match(finnish.text, /Siideri/);
    assert.match(finnish.text, /Muut/);
    assert.match(finnish.text, /Draft IPA/);
    assert.doesNotMatch(finnish.text, /<!DOCTYPE html>/);

    const cocktails = await fetch("/drinks?tab=3", { headers: fi });
    assert.match(cocktails.text, /Cocktailit/);
    assert.match(cocktails.text, /Ompu Old Fashioned/);
  });

  it("keeps drink tab fragments in the rendered page language across cookie changes", async () => {
    const fiPage = await fetch("/drinks", { headers: fi });
    const fiTab = fiPage.text.match(/hx-get="(\/drinks\?tab=0[^"]*)"/);
    assert.ok(fiTab);
    const fiFragment = await fetch(fiTab[1], { headers: { cookie: "ompu_lang=en" } });
    assert.equal(fiFragment.status, 200);
    assert.match(fiFragment.text, /Olut/);
    assert.doesNotMatch(fiFragment.text, /Beer/);

    const enPage = await fetch("/drinks", { headers: { cookie: "ompu_lang=en" } });
    const enTab = enPage.text.match(/hx-get="(\/drinks\?tab=0[^"]*)"/);
    assert.ok(enTab);
    const enFragment = await fetch(enTab[1], { headers: fi });
    assert.equal(enFragment.status, 200);
    assert.match(enFragment.text, /Beer/);
    assert.doesNotMatch(enFragment.text, /Olut/);
  });

  it("renders empty site texts when both languages are explicitly blank", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    try {
      const site = JSON.parse(backup);
      const fields = [
        "hero_tagline",
        "hero_opening_hours",
        "home_content",
        "footer_hours",
        "footer_address",
        "footer_rule",
        "drinks_subtitle",
        "djs_subtitle",
        "art_subtitle",
      ];
      for (const key of fields) {
        site[key] = "";
        site[key + "_fi"] = "";
      }
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));

      for (const headers of [{}, fi]) {
        const lang = headers === fi ? "fi" : "en";
        const home = await fetch("/", { headers });
        assert.match(home.text, new RegExp(`<html lang="${lang}">`));
        assert.doesNotMatch(home.text, /Drinks\. Music\. After dark\.|Juomat\. Musiikki\. Taide\./);
        assert.doesNotMatch(home.text, /The Room|Me OM'PU/);
        assert.doesNotMatch(home.text, /42 Vinyl Lane/);
        assert.match(home.text, /<footer class="footer">\s*<p>\s*<\/p>/);

        const drinks = await fetch("/drinks", { headers });
        assert.doesNotMatch(drinks.text, /Crafted\. No shortcuts\.|Kaikenlaisia juomia/);
        const djs = await fetch("/djs", { headers });
        assert.doesNotMatch(djs.text, /The sound of ompu\.|Ompun soundi\./);
        const art = await fetch("/art", { headers });
        assert.doesNotMatch(art.text, /Work exhibited|Om'pu galleria\./);
      }
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });

  it("omits separators for blank optional footer fields", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    try {
      const site = JSON.parse(backup);
      site.footer_hours = "Hours";
      site.footer_hours_fi = "";
      site.footer_address = "Address";
      site.footer_address_fi = "";
      site.footer_rule = "Rule";
      site.footer_rule_fi = "";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      let home = await fetch("/");
      assert.match(home.text, /<p>Hours &nbsp;\|&nbsp; Address &nbsp;\|&nbsp; Rule<\/p>/);

      site.footer_address = "";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      home = await fetch("/");
      assert.match(home.text, /<p>Hours &nbsp;\|&nbsp; Rule<\/p>/);
      assert.doesNotMatch(home.text, /\|&nbsp;\s*&nbsp;\|/);

      site.footer_hours = "";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      home = await fetch("/");
      assert.match(home.text, /<p>Rule<\/p>/);

      site.footer_rule = "";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      home = await fetch("/");
      assert.match(home.text, /<footer class="footer">\s*<p>\s*<\/p>/);
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });

  it("shares a site text across languages when the other language is blank", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    try {
      const site = JSON.parse(backup);

      site.hero_tagline = "Only English";
      site.hero_tagline_fi = "";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      assert.match((await fetch("/")).text, /Only English/);
      assert.match((await fetch("/", { headers: fi })).text, /Only English/);

      site.hero_tagline = "";
      site.hero_tagline_fi = "Vain suomi";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      assert.match((await fetch("/")).text, /Vain suomi/);
      assert.match((await fetch("/", { headers: fi })).text, /Vain suomi/);

      site.hero_tagline = "English own";
      site.hero_tagline_fi = "Suomi oma";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      const en = await fetch("/");
      const finnish = await fetch("/", { headers: fi });
      assert.match(en.text, /English own/);
      assert.doesNotMatch(en.text, /Suomi oma/);
      assert.match(finnish.text, /Suomi oma/);
      assert.doesNotMatch(finnish.text, /English own/);
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });

  it("migrates legacy shared site values to both languages without rewriting data", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    try {
      const legacy = JSON.parse(backup);
      for (const key of Object.keys(legacy)) {
        if (key.endsWith("_fi")) delete legacy[key];
      }
      legacy.hero_tagline = "Legacy shared tagline";
      legacy.footer_address = "";
      const raw = JSON.stringify(legacy, null, 2);
      fs.writeFileSync(sitePath, raw);

      const en = await fetch("/");
      const finnish = await fetch("/", { headers: fi });
      assert.match(en.text, /Legacy shared tagline/);
      assert.match(finnish.text, /Legacy shared tagline/);
      // Blank legacy shared values fall back to the bundled data/site.json texts
      assert.match(en.text, /42 Vinyl Lane/);
      assert.match(finnish.text, /Siltasaarenkatu 15/);
      assert.equal(fs.readFileSync(sitePath, "utf-8"), raw, "GET must not rewrite legacy data");
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });

  it("renders record text per language with shared fallback", async () => {
    const backup = fs.readFileSync(drinksPath, "utf-8");
    try {
      const drinks = JSON.parse(backup);
      drinks[0] = {
        ...drinks[0],
        name: "Ompu Old Fashioned",
        name_fi: "",
        description: "Bourbon, bitters, orange twist, smoked",
        description_fi: "Bourbon, bitters, appelsiininkuori, savustettu",
      };
      fs.writeFileSync(drinksPath, JSON.stringify(drinks, null, 2));

      const en = await fetch("/drinks?tab=3");
      assert.match(en.text, /Ompu Old Fashioned/);
      assert.match(en.text, /Bourbon, bitters, orange twist, smoked/);
      assert.doesNotMatch(en.text, /appelsiininkuori/);

      const finnish = await fetch("/drinks?tab=3", { headers: fi });
      assert.match(finnish.text, /Ompu Old Fashioned/, "blank FI name inherits EN");
      assert.match(finnish.text, /appelsiininkuori/);
    } finally {
      fs.writeFileSync(drinksPath, backup);
    }
  });

  it("serves admin-only chrome in English and keeps editable defaults out of code", async () => {
    const login = await fetch("/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: "ompu_lang=fi" },
      body: "password=" + TEST_PW,
    });
    const adminCookie = login.headers.get("set-cookie").split(";")[0] + "; ompu_lang=fi";
    const res = await fetch("/admin/site", { headers: { cookie: adminCookie } });
    assert.match(res.text, /<html lang="en">/);
    assert.match(res.text, /Hero Text/);
  });

  it("leaves admin UI in English even with Finnish cookie", async () => {
    const login = await fetch("/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: "ompu_lang=fi" },
      body: "password=" + TEST_PW,
    });
    const adminCookie = login.headers.get("set-cookie").split(";")[0] + "; ompu_lang=fi";
    const res = await fetch("/admin/drinks", { headers: { cookie: adminCookie } });
    assert.equal(res.status, 200);
    assert.match(res.text, /<html lang="en">/);
    assert.match(res.text, /Manage Drinks/);
    assert.match(res.text, /Ompu Old Fashioned/);
    assert.doesNotMatch(res.text, /Juomat/);

    const loginPage = await fetch("/admin", { headers: { cookie: "ompu_lang=fi" } });
    assert.match(loginPage.text, /<html lang="en">/);
    assert.match(loginPage.text, /Password/);
  });
});

describe("Public DJ lineup date boundary", () => {
  const fixture = [
    { id: 101, name: "Yesterday DJ", genre: "Test", date: "2026-06-19", time: "21:00", bio: "x" },
    { id: 102, name: "Today DJ", genre: "Test", date: "2026-06-20", time: "21:00", bio: "x" },
    { id: 103, name: "Tomorrow DJ", genre: "Test", date: "2026-06-21", time: "21:00", bio: "x" },
  ];

  before(() => {
    fs.writeFileSync(djsPath, JSON.stringify(fixture));
  });

  after(() => {
    fs.writeFileSync(djsPath, djsBackup);
  });

  it("keeps today's DJ in Upcoming throughout the current local day", async () => {
    for (const [h, m, sec] of [[0, 0, 1], [12, 0, 0], [23, 59, 59]]) {
      mock.timers.enable({ apis: ["Date"], now: new Date(2026, 5, 20, h, m, sec) });
      try {
        const { status, text } = await fetch("/djs");
        assert.equal(status, 200);
        const pastIndex = text.indexOf("Past Sets");
        const todayIndex = text.indexOf("Today DJ");
        assert.notEqual(todayIndex, -1, "today's DJ is rendered");
        assert.ok(pastIndex !== -1, "past section is rendered");
        assert.ok(todayIndex < pastIndex, `today's DJ should be upcoming at ${h}:${m}:${sec}`);
        assert.ok(text.indexOf("Tomorrow DJ") < pastIndex, "tomorrow's DJ should be upcoming");
        assert.ok(text.indexOf("Yesterday DJ") > pastIndex, "yesterday's DJ should be past");
      } finally {
        mock.timers.reset();
      }
    }
  });
});

// --- Admin auth ---

describe("Admin auth", () => {
  let adminCookie;

  it("GET /admin returns login form", async () => {
    const { status, text } = await fetch("/admin");
    assert.equal(status, 200);
    assert.match(text, /password/i);
  });

  it("POST /admin/login with wrong password stays on login", async () => {
    const { status } = await fetch("/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=wrong",
    });
    assert.equal(status, 200);
  });

  it("POST /admin/login with correct password redirects to admin/drinks", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    assert.equal(res.status, 302);
    adminCookie = res.headers.get("set-cookie");
    assert.ok(adminCookie);
  });

  it("GET /admin/drinks is guarded (denied without session)", async () => {
    const { status } = await fetch("/admin/drinks");
    assert.equal(status, 302);
  });

  it("GET /admin/drinks works with session cookie", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/drinks", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.match(text, /Manage Drinks/);
  });

  it("GET /admin/djs works with session cookie", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.match(text, /Manage DJs/);
  });
});

// --- Admin roles ---

describe("Admin roles", () => {
  let djCookie, artCookie;

  before(async () => {
    const djRes = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + DJ_PW,
      redirect: "manual",
    });
    assert.equal(djRes.status, 302);
    djCookie = djRes.headers.get("set-cookie");

    const artRes = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + ART_PW,
      redirect: "manual",
    });
    assert.equal(artRes.status, 302);
    artCookie = artRes.headers.get("set-cookie");
  });

  it("DJ role redirects to /admin/djs on login", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + DJ_PW,
      redirect: "manual",
    });
    assert.equal(res.headers.get("location"), "/admin/djs");
  });

  it("art role redirects to /admin/art on login", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + ART_PW,
      redirect: "manual",
    });
    assert.equal(res.headers.get("location"), "/admin/art");
  });

  it("DJ role can access /admin/djs", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: djCookie },
    });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Manage DJs/);
  });

  it("DJ role is denied /admin/drinks", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/drinks", {
      headers: { cookie: djCookie },
      redirect: "manual",
    });
    assert.equal(res.status, 302);
  });

  it("DJ role is denied /admin/art", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: djCookie },
      redirect: "manual",
    });
    assert.equal(res.status, 302);
  });

  it("art role can access /admin/art", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: artCookie },
    });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Manage Art/);
  });

  it("art role is denied /admin/drinks", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/drinks", {
      headers: { cookie: artCookie },
      redirect: "manual",
    });
    assert.equal(res.status, 302);
  });

  it("art role is denied /admin/djs", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: artCookie },
      redirect: "manual",
    });
    assert.equal(res.status, 302);
  });

  it("DJ nav shows only Manage DJs and View Site", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: djCookie },
    });
    const text = await res.text();
    assert.match(text, /Manage DJs/);
    assert.doesNotMatch(text, /Manage Drinks/);
    assert.doesNotMatch(text, /Manage Art/);
    assert.doesNotMatch(text, /href="\/admin\/site"/);
  });

  it("art nav shows only Manage Art and View Site", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: artCookie },
    });
    const text = await res.text();
    assert.match(text, /Manage Art/);
    assert.doesNotMatch(text, /Manage Drinks/);
    assert.doesNotMatch(text, /Manage DJs/);
    assert.doesNotMatch(text, /href="\/admin\/site"/);
  });
});

// --- Admin Drink CRUD ---

describe("Admin drink CRUD", () => {
  let adminCookie;

  before(async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    adminCookie = res.headers.get("set-cookie");
  });

  it("drink list shows all drinks", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/drinks", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Ompu Old Fashioned/);
    assert.match(text, /Espresso Martini/);
  });

  it("adds a new drink", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/drinks", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: "id=0&name=Test+Gin&category=cocktails&description=Test+desc&price=10,5",
    });
    const text = await res.text();
    assert.match(text, /Test Gin/);
    assert.match(text, /€10,50/);
  });

  it("edits an existing drink", async () => {
    // First find the id of the drink we just added
    const listRes = await globalThis.fetch(baseURL + "/admin/drinks", {
      headers: { cookie: adminCookie },
    });
    const listText = await listRes.text();
    const match = listText.match(/Test Gin/);
    assert.ok(match);

    const id = findRowId(listText, "drink", "Test Gin");
    assert.ok(id, "Could not find Test Gin's id");

    const res = await globalThis.fetch(baseURL + "/admin/drinks", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: `id=${id}&name=Test+Gin+Edited&category=cocktails&description=Updated&price=11.5`,
    });
    const text = await res.text();
    assert.match(text, /Test Gin Edited/);
    assert.match(text, /€11,50/);
  });

  it("deletes a drink", async () => {
    const listRes = await globalThis.fetch(baseURL + "/admin/drinks", {
      headers: { cookie: adminCookie },
    });
    const listText = await listRes.text();
    const id = findRowId(listText, "drink", "Test Gin Edited");
    assert.ok(id, "Could not find Test Gin Edited's id");

    const res = await globalThis.fetch(baseURL + "/admin/drinks/" + id, {
      method: "DELETE",
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.doesNotMatch(text, /Test Gin Edited/);
  });

  it("edit endpoint returns edit form", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/drinks/edit/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Ompu Old Fashioned/);
    assert.match(text, /Save/);
    assert.match(text, /Cancel/);
    assert.match(text, /admin-row-edit/);
  });

  it("cancel endpoint returns display row", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/drinks/cancel/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Ompu Old Fashioned/);
    assert.match(text, /Edit/);
    assert.match(text, /Delete/);
  });
});

// --- Admin DJ CRUD ---

describe("Admin DJ CRUD", () => {
  let adminCookie;

  before(async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    adminCookie = res.headers.get("set-cookie");
  });

  it("DJ list shows DJs", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /DJ Solstice/);
    assert.match(text, /MIRA/);
  });

  it("adds a new DJ", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: "id=0&name=Test+DJ&genre=Test+Genre&date=25/12/2026&time=23:00&bio=Test+bio",
    });
    const text = await res.text();
    assert.match(text, /Test DJ/);
    assert.match(text, /Test Genre/);
  });

  it("rejects a DJ with an invalid date", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: "id=0&name=Bad+Date+DJ&genre=Test&date=31/02/2026&time=22:00&bio=x",
    });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /Invalid date/);
  });

  it("edits an existing DJ", async () => {
    const listRes = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: adminCookie },
    });
    const listText = await listRes.text();
    const id = findRowId(listText, "dj", "Test DJ");
    assert.ok(id, "Could not find Test DJ's id");

    const res = await globalThis.fetch(baseURL + "/admin/djs", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: `id=${id}&name=Test+DJ+Edited&genre=Edited+Genre&date=26/12/2026&time=22:00&bio=Edited+bio`,
    });
    const text = await res.text();
    assert.match(text, /Test DJ Edited/);
    assert.match(text, /Edited Genre/);
    assert.match(text, /26\/12\/2026/);
  });

  it("deletes the test DJ", async () => {
    const listRes = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: adminCookie },
    });
    const listText = await listRes.text();
    const id = findRowId(listText, "dj", "Test DJ Edited");
    assert.ok(id, "Could not find Test DJ Edited's id");

    const res = await globalThis.fetch(baseURL + "/admin/djs/" + id, {
      method: "DELETE",
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.doesNotMatch(text, /Test DJ Edited/);
  });

  it("edit endpoint returns edit form with EU date", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs/edit/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /DJ Solstice/);
    assert.match(text, /Save/);
    assert.match(text, /Cancel/);
    assert.match(text, /admin-row-edit/);
    assert.match(text, /dd\/mm\/yyyy/);
  });

  it("cancel endpoint returns display row", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/djs/cancel/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /DJ Solstice/);
    assert.match(text, /Edit/);
    assert.match(text, /Delete/);
  });

  it("bulk adds DJs, skipping invalid and duplicate lines", async () => {
    const bulk = [
      "Bulk Test | 15/01/2027 | 21:00 | Test Genre | Test bio",
      "No Date DJ",
      "DJ Solstice | 20/06/2026",
      "Bad Date | 31/02/2027",
    ].join("\n");
    const res = await globalThis.fetch(baseURL + "/admin/djs/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: new URLSearchParams({ dj_bulk: bulk }).toString(),
    });
    const text = await res.text();
    assert.match(text, /Bulk Test/);
    assert.match(text, /Test Genre/);
    assert.match(text, /Added 1, skipped 3\./);
  });

  it("bulk accepts rows with only name and date and keeps time, genre and bio optional", async () => {
    const backup = fs.readFileSync(djsPath, "utf-8");
    try {
      const res = await globalThis.fetch(baseURL + "/admin/djs/bulk", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          cookie: adminCookie,
        },
        body: new URLSearchParams({
          dj_bulk: [
            "Minimal Bulk DJ | 21/06/2027",
            "Blank Genre DJ | 22/06/2027 |   |   | Bio",
            " | 23/06/2027 | 22:00 | House | Bio",
          ].join("\n"),
        }).toString(),
      });
      const text = await res.text();
      assert.equal(res.status, 200);
      assert.match(text, /Added 2, skipped 1\./);
      assert.match(text, /Minimal Bulk DJ/);
      assert.match(text, /Blank Genre DJ/);
      const djs = JSON.parse(fs.readFileSync(djsPath, "utf-8"));
      const minimal = djs.find((d) => d.name === "Minimal Bulk DJ");
      assert.ok(minimal);
      assert.equal(minimal.date, "2027-06-21");
      assert.equal(minimal.time, "");
      assert.equal(minimal.genre, "");
      assert.equal(minimal.bio, "");
      const blankGenre = djs.find((d) => d.name === "Blank Genre DJ");
      assert.ok(blankGenre);
      assert.equal(blankGenre.time, "");
      assert.equal(blankGenre.genre, "");
      assert.equal(blankGenre.bio, "Bio");
    } finally {
      fs.writeFileSync(djsPath, backup);
    }
  });

  it("marks only DJ name and date as required in the add and edit forms", async () => {
    const addRes = await globalThis.fetch(baseURL + "/admin/djs", {
      headers: { cookie: adminCookie },
    });
    const addText = await addRes.text();
    assert.equal((addText.match(/data-required/g) || []).length, 1);
    assert.match(addText, /name="date"[^>]*required/);
    assert.doesNotMatch(addText, /name="time"[^>]*required/);

    const editRes = await globalThis.fetch(baseURL + "/admin/djs/edit/1", {
      headers: { cookie: adminCookie },
    });
    const editText = await editRes.text();
    assert.equal((editText.match(/data-required/g) || []).length, 1);
    assert.match(editText, /name="date"[^>]*required/);
    assert.doesNotMatch(editText, /name="time"[^>]*required/);
  });

  it("bulk adds a valid DJ row with its genre", async () => {
    const backup = fs.readFileSync(djsPath, "utf-8");
    try {
      const res = await globalThis.fetch(baseURL + "/admin/djs/bulk", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          cookie: adminCookie,
        },
        body: new URLSearchParams({
          dj_bulk: "Valid Bulk DJ | 21/06/2027 | 22:00 | House | Bio",
        }).toString(),
      });
      const text = await res.text();
      assert.equal(res.status, 200);
      assert.match(text, /Added 1, skipped 0\./);
      assert.match(text, /Valid Bulk DJ/);
      assert.match(text, /House/);
      const djs = JSON.parse(fs.readFileSync(djsPath, "utf-8"));
      const saved = djs.find((d) => d.name === "Valid Bulk DJ");
      assert.ok(saved);
      assert.equal(saved.genre, "House");
      assert.equal(saved.date, "2027-06-21");
    } finally {
      fs.writeFileSync(djsPath, backup);
    }
  });
});

// --- Admin Art CRUD ---

describe("Admin Art CRUD", () => {
  let adminCookie;

  before(async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    adminCookie = res.headers.get("set-cookie");
  });

  it("artwork list shows all artworks", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Emerge/);
    assert.match(text, /Low Light Series/);
    assert.match(text, /Manage Art/);
  });

  it("adds a new artwork", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: "id=0&name=Test+Artwork&description=Test+desc",
    });
    const text = await res.text();
    assert.match(text, /Test Artwork/);
    assert.match(text, /Test desc/);
  });

  it("edits an existing artwork", async () => {
    const listRes = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: adminCookie },
    });
    const listText = await listRes.text();
    const id = findRowId(listText, "artwork", "Test Artwork");
    assert.ok(id, "Could not find Test Artwork's id");

    const res = await globalThis.fetch(baseURL + "/admin/art", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: `id=${id}&name=Test+Artwork+Edited&description=Updated+desc`,
    });
    const text = await res.text();
    assert.match(text, /Test Artwork Edited/);
    assert.match(text, /Updated desc/);
  });

  it("deletes an artwork", async () => {
    const listRes = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: adminCookie },
    });
    const listText = await listRes.text();
    const id = findRowId(listText, "artwork", "Test Artwork Edited");
    assert.ok(id, "Could not find Test Artwork Edited's id");

    const res = await globalThis.fetch(baseURL + "/admin/art/" + id, {
      method: "DELETE",
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.doesNotMatch(text, /Test Artwork Edited/);
  });

  it("edit endpoint returns edit form", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art/edit/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Emerge/);
    assert.match(text, /Save/);
    assert.match(text, /Cancel/);
    assert.match(text, /admin-row-edit/);
  });

  it("cancel endpoint returns display row", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art/cancel/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Emerge/);
    assert.match(text, /Edit/);
    assert.match(text, /Delete/);
  });
});

// --- Admin Artist CRUD ---

describe("Admin Artist CRUD", () => {
  let adminCookie;

  before(async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    adminCookie = res.headers.get("set-cookie");
  });

  it("artist list shows artists on art admin page", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Elena Vos/);
    assert.match(text, /Marcus Berg/);
    assert.match(text, /Add Artist/);
  });

  it("adds a new artist", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/artists", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: "id=0&name=Test+Artist&bio=Test+bio",
    });
    const text = await res.text();
    assert.match(text, /Test Artist/);
    assert.match(text, /Test bio/);
  });

  it("deletes the test artist", async () => {
    const listRes = await globalThis.fetch(baseURL + "/admin/art", {
      headers: { cookie: adminCookie },
    });
    const listText = await listRes.text();
    const id = findRowId(listText, "artist", "Test Artist");
    assert.ok(id, "Could not find Test Artist's id");

    const res = await globalThis.fetch(baseURL + "/admin/artists/" + id, {
      method: "DELETE",
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.doesNotMatch(text, /Test Artist/);
  });

  it("edit endpoint returns edit form", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/artists/edit/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Elena Vos/);
    assert.match(text, /Save/);
    assert.match(text, /Cancel/);
    assert.match(text, /admin-row-edit/);
  });

  it("cancel endpoint returns display row", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/artists/cancel/1", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Elena Vos/);
    assert.match(text, /Edit/);
    assert.match(text, /Delete/);
  });
});

// --- Admin Site texts ---

describe("Admin Site texts", () => {
  let adminCookie;

  before(async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    adminCookie = res.headers.get("set-cookie");
  });

  it("GET /admin/site shows hero text form", async () => {
    const res = await globalThis.fetch(baseURL + "/admin/site", {
      headers: { cookie: adminCookie },
    });
    const text = await res.text();
    assert.match(text, /Hero Text/);
    assert.match(text, /hero_tagline/);
    assert.match(text, /hero_opening_hours/);
    assert.match(text, /Homepage Content/);
    assert.match(text, /home_content/);
    assert.match(text, /section headings/);
  });

  it("POST /admin/site/texts updates hero texts", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    await globalThis.fetch(baseURL + "/admin/site/texts", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: "hero_tagline=Test+tagline&hero_opening_hours=Thu+22%3A00-02%3A00%0AFri+22%3A00-04%3A00",
    });
    const { status, text } = await fetch("/");
    assert.equal(status, 200);
    assert.match(text, /Test tagline/);
    assert.match(text, /Thu 22:00-02:00/);
    assert.match(text, /Fri 22:00-04:00/);
    fs.writeFileSync(sitePath, backup);
  });

  it("POST /admin/site/home updates homepage content", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    const newContent = "## Welcome%0AThis is a test section.%0A%0AAnother paragraph.%0A%0A%5BGo to drinks%5D%28/drinks%29%0A%0A## Another Section%0AJust one paragraph here.";
    await globalThis.fetch(baseURL + "/admin/site/home", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: "home_content=" + newContent,
    });
    const { status, text } = await fetch("/");
    assert.equal(status, 200);
    assert.match(text, /Welcome/);
    assert.match(text, /This is a test section/);
    assert.match(text, /Another paragraph/);
    assert.match(text, /Go to drinks/);
    assert.match(text, /Another Section/);
    assert.match(text, /Just one paragraph here/);
    assert.doesNotMatch(text, /The Room/);
    assert.doesNotMatch(text, /The Drinks/);
    fs.writeFileSync(sitePath, backup);
  });
});

// --- Admin bilingual editing ---

describe("Admin bilingual editing", () => {
  let adminCookie;

  function postForm(path, body) {
    return fetch(path, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: new URLSearchParams(body).toString(),
    });
  }

  before(async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    adminCookie = res.headers.get("set-cookie");
  });

  it("GET /admin/site renders per-field EN/FI toggles, hidden language inputs, status and section targets", async () => {
    const { text } = await fetch("/admin/site", { headers: { cookie: adminCookie } });
    assert.match(text, /data-lang-field/);
    assert.match(text, /data-lang-btn="en"/);
    assert.match(text, /data-lang-btn="fi"/);
    assert.match(text, /name="hero_tagline"/);
    assert.match(text, /name="hero_tagline_fi"/);
    assert.match(text, /name="home_content_fi"/);
    assert.match(text, /EN and FI set separately/);
    assert.match(text, /hx-target="#site-hero"/);
    assert.match(text, /hx-target="#site-home"/);
    assert.match(text, /hx-target="#site-footer"/);
    assert.match(text, /src="\/admin\.js"/);
  });

  it("saves hero texts for both languages and returns only that section with Saved", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    const before = JSON.parse(backup);
    try {
      const res = await postForm("/admin/site/texts", {
        hero_tagline: "EN tagline",
        hero_tagline_fi: "FI tagline",
        hero_opening_hours: "EN hours",
        hero_opening_hours_fi: "FI hours",
      });
      const { text: html } = await res;
      assert.match(html, /id="site-hero"/);
      assert.match(html, /Saved/);
      assert.doesNotMatch(html, /<!DOCTYPE html>/);
      assert.doesNotMatch(html, /id="site-footer"/);
      assert.doesNotMatch(html, /id="site-home"/);

      const saved = JSON.parse(fs.readFileSync(sitePath, "utf-8"));
      assert.equal(saved.hero_tagline, "EN tagline");
      assert.equal(saved.hero_tagline_fi, "FI tagline");
      assert.equal(saved.hero_opening_hours, "EN hours");
      assert.equal(saved.hero_opening_hours_fi, "FI hours");
      assert.equal(saved.footer_address, before.footer_address);
      assert.equal(saved.home_content, before.home_content);

      const en = await fetch("/");
      assert.match(en.text, /EN tagline/);
      assert.match(en.text, /EN hours/);
      assert.doesNotMatch(en.text, /FI tagline/);
      const fi = await fetch("/", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(fi.text, /FI tagline/);
      assert.match(fi.text, /FI hours/);
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });

  it("clears a language to inherit the other and preserves absent language fields", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    try {
      const clearFi = await postForm("/admin/site/texts", {
        hero_tagline: "English only",
        hero_tagline_fi: "",
        hero_opening_hours: "Hours",
        hero_opening_hours_fi: "",
      });
      assert.match(clearFi.text, /Shared: FI inherits EN/);
      let saved = JSON.parse(fs.readFileSync(sitePath, "utf-8"));
      assert.equal(saved.hero_tagline_fi, "");
      let fi = await fetch("/", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(fi.text, /English only/);

      // Partial legacy post for EN leaves the stored FI value untouched
      await postForm("/admin/site/texts", {
        hero_tagline: "Changed EN",
        hero_opening_hours: "Hours",
      });
      saved = JSON.parse(fs.readFileSync(sitePath, "utf-8"));
      assert.equal(saved.hero_tagline, "Changed EN");
      assert.equal(saved.hero_tagline_fi, "");

      // Partial post for FI leaves EN untouched
      await postForm("/admin/site/texts", {
        hero_tagline_fi: "FI only",
        hero_opening_hours_fi: "FI hours",
      });
      saved = JSON.parse(fs.readFileSync(sitePath, "utf-8"));
      assert.equal(saved.hero_tagline, "Changed EN");
      assert.equal(saved.hero_tagline_fi, "FI only");

      // Clear EN only: EN inherits FI
      const clearEn = await postForm("/admin/site/texts", {
        hero_tagline: "",
        hero_opening_hours: "",
      });
      assert.match(clearEn.text, /Shared: EN inherits FI/);
      const en = await fetch("/");
      assert.match(en.text, /FI only/);
      saved = JSON.parse(fs.readFileSync(sitePath, "utf-8"));
      assert.equal(saved.hero_tagline, "");
      assert.equal(saved.hero_tagline_fi, "FI only");
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });

  it("saves footer and home sections independently with both languages", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    const before = JSON.parse(backup);
    try {
      const footerRes = await postForm("/admin/site/texts/footer", {
        footer_hours: "New hours",
        footer_hours_fi: "Uudet tunnit",
        footer_address: "New address",
        footer_address_fi: "Uusi osoite",
        footer_rule: "New rule",
        footer_rule_fi: "Uusi sääntö",
        drinks_subtitle: "New drinks sub",
        drinks_subtitle_fi: "Uusi juoma-alaotsikko",
        djs_subtitle: "New DJs sub",
        djs_subtitle_fi: "Uusi DJ-alaotsikko",
        art_subtitle: "New art sub",
        art_subtitle_fi: "Uusi taide-alaotsikko",
      });
      const footerHtml = footerRes.text;
      assert.match(footerHtml, /id="site-footer"/);
      assert.match(footerHtml, /Saved/);
      assert.doesNotMatch(footerHtml, /id="site-hero"/);

      let saved = JSON.parse(fs.readFileSync(sitePath, "utf-8"));
      assert.equal(saved.footer_address, "New address");
      assert.equal(saved.footer_address_fi, "Uusi osoite");
      assert.equal(saved.hero_tagline, before.hero_tagline);
      assert.equal(saved.home_content, before.home_content);

      const homeRes = await postForm("/admin/site/home", {
        home_content: "## EN Heading\nEnglish body.",
        home_content_fi: "## FI Otsikko\nSuomalainen teksti.",
      });
      const homeHtml = homeRes.text;
      assert.match(homeHtml, /id="site-home"/);
      assert.match(homeHtml, /Saved/);
      assert.doesNotMatch(homeHtml, /id="site-footer"/);

      saved = JSON.parse(fs.readFileSync(sitePath, "utf-8"));
      assert.equal(saved.footer_address, "New address");
      assert.equal(saved.home_content, "## EN Heading\nEnglish body.");
      assert.equal(saved.home_content_fi, "## FI Otsikko\nSuomalainen teksti.");

      const enHome = await fetch("/");
      assert.match(enHome.text, /EN Heading/);
      assert.match(enHome.text, /New address/);
      const fiHome = await fetch("/", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(fiHome.text, /FI Otsikko/);
      assert.match(fiHome.text, /Suomalainen teksti/);
      assert.match(fiHome.text, /Uusi osoite/);
      const fiDrinks = await fetch("/drinks", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(fiDrinks.text, /Uusi juoma-alaotsikko/);
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });

  it("does not prefill code fallback defaults when stored values are blank", async () => {
    const backup = fs.readFileSync(sitePath, "utf-8");
    try {
      const site = JSON.parse(backup);
      for (const key of [
        "hero_tagline",
        "hero_opening_hours",
        "home_content",
        "footer_hours",
        "footer_address",
        "footer_rule",
        "drinks_subtitle",
        "djs_subtitle",
        "art_subtitle",
      ]) {
        site[key] = "";
        site[key + "_fi"] = "";
      }
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));
      const res = await fetch("/admin/site", { headers: { cookie: adminCookie } });
      const text = res.text;
      assert.match(text, /Both empty/);
      assert.doesNotMatch(
        text,
        /Drinks\. Music\. After dark\.|The Room|42 Vinyl Lane|Crafted\. No shortcuts\.|The sound of ompu\.|Work exhibited/
      );
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
  });
});

describe("Admin bilingual record fields", () => {
  let adminCookie;

  function postForm(path, body) {
    return fetch(path, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: adminCookie,
      },
      body: new URLSearchParams(body).toString(),
    });
  }

  before(async () => {
    const res = await globalThis.fetch(baseURL + "/admin/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "password=" + TEST_PW,
      redirect: "manual",
    });
    adminCookie = res.headers.get("set-cookie");
  });

  it("renders language toggles and sharing status on record edit forms", async () => {
    for (const url of [
      "/admin/drinks/edit/1",
      "/admin/djs/edit/1",
      "/admin/art/edit/1",
      "/admin/artists/edit/1",
    ]) {
      const res = await fetch(url, { headers: { cookie: adminCookie } });
      const text = res.text;
      assert.match(text, /data-lang-field/, url);
      assert.match(text, /data-lang-btn="en"/, url);
      assert.match(text, /data-lang-btn="fi"/, url);
      assert.match(text, /lang-status/, url);
      assert.match(text, /Shared: FI inherits EN/, url);
    }
  });

  it("saves drink name and description per language, inherits on blank, and clears on empty", async () => {
    const backup = fs.readFileSync(drinksPath, "utf-8");
    try {
      const addRes = await postForm("/admin/drinks", {
        id: "0",
        name: "Bilingual Drink",
        name_fi: "Kaksikielinen juoma",
        description: "English description",
        description_fi: "Suomalainen kuvaus",
        category: "cocktails",
        price: "11",
      });
      assert.match(addRes.text, /Bilingual Drink/);

      const drinks = JSON.parse(fs.readFileSync(drinksPath, "utf-8"));
      const created = drinks.find((d) => d.name === "Bilingual Drink");
      assert.ok(created);
      assert.equal(created.name_fi, "Kaksikielinen juoma");

      const en = await fetch("/drinks?tab=3");
      assert.match(en.text, /Bilingual Drink/);
      assert.match(en.text, /English description/);
      assert.doesNotMatch(en.text, /Kaksikielinen juoma/);
      const fi = await fetch("/drinks?tab=3", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(fi.text, /Kaksikielinen juoma/);
      assert.match(fi.text, /Suomalainen kuvaus/);

      const editForm = await fetch("/admin/drinks/edit/" + created.id, { headers: { cookie: adminCookie } });
      assert.match(editForm.text, /EN and FI set separately/);

      // Clear FI -> FI inherits EN
      await postForm("/admin/drinks", {
        id: String(created.id),
        name: "Bilingual Drink Updated",
        name_fi: "",
        description: "English description updated",
        description_fi: "",
        category: "cocktails",
        price: "11",
      });
      const fiInherited = await fetch("/drinks?tab=3", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(fiInherited.text, /Bilingual Drink Updated/);
      assert.match(fiInherited.text, /English description updated/);
      assert.doesNotMatch(fiInherited.text, /Kaksikielinen/);

      // Clear EN -> EN inherits FI
      await postForm("/admin/drinks", {
        id: String(created.id),
        name: "",
        name_fi: "Vain suomi nimi",
        description: "",
        description_fi: "Vain suomi kuvaus",
        category: "cocktails",
        price: "11",
      });
      const enInherited = await fetch("/drinks?tab=3");
      assert.match(enInherited.text, /Vain suomi nimi/);
      assert.match(enInherited.text, /Vain suomi kuvaus/);

      await globalThis.fetch(baseURL + "/admin/drinks/" + created.id, {
        method: "DELETE",
        headers: { cookie: adminCookie },
      });
    } finally {
      fs.writeFileSync(drinksPath, backup);
    }
  });

  it("saves bilingual DJs, artists and artworks", async () => {
    const djsBackup = fs.readFileSync(djsPath, "utf-8");
    const artistsBackup = fs.readFileSync(artistsPath, "utf-8");
    const artworksBackup = fs.readFileSync(artworksPath, "utf-8");
    try {
      await postForm("/admin/djs", {
        id: "0",
        name: "Bilingual DJ",
        name_fi: "Kaksikielinen DJ",
        genre: "House",
        genre_fi: "Talo",
        date: "20/06/2027",
        time: "22:00",
        bio: "English bio",
        bio_fi: "Suomalainen bio",
      });
      const djs = JSON.parse(fs.readFileSync(djsPath, "utf-8"));
      const dj = djs.find((d) => d.name === "Bilingual DJ");
      assert.ok(dj);
      assert.equal(dj.genre_fi, "Talo");
      const djsFi = await fetch("/djs", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(djsFi.text, /Kaksikielinen DJ/);
      assert.match(djsFi.text, /Suomalainen bio/);

      await postForm("/admin/artists", {
        id: "0",
        name: "Bilingual Artist",
        name_fi: "Kaksikielinen taiteilija",
        bio: "Artist bio",
        bio_fi: "Taiteilijan bio",
      });
      let artists = JSON.parse(fs.readFileSync(artistsPath, "utf-8"));
      const artist = artists.find((a) => a.name === "Bilingual Artist");
      assert.ok(artist);
      assert.equal(artist.bio_fi, "Taiteilijan bio");

      await postForm("/admin/art", {
        id: "0",
        name: "Bilingual Artwork",
        name_fi: "Kaksikielinen teos",
        description: "Artwork description",
        description_fi: "Teoksen kuvaus",
      });
      const artworks = JSON.parse(fs.readFileSync(artworksPath, "utf-8"));
      const artwork = artworks.find((a) => a.name === "Bilingual Artwork");
      assert.ok(artwork);
      assert.equal(artwork.description_fi, "Teoksen kuvaus");

      const artFi = await fetch("/art", { headers: { cookie: "ompu_lang=fi" } });
      assert.match(artFi.text, /Kaksikielinen taiteilija/);
      assert.match(artFi.text, /Taiteilijan bio/);
      assert.match(artFi.text, /Kaksikielinen teos/);
      assert.match(artFi.text, /Teoksen kuvaus/);

      await globalThis.fetch(baseURL + "/admin/djs/" + dj.id, { method: "DELETE", headers: { cookie: adminCookie } });
      await globalThis.fetch(baseURL + "/admin/artists/" + artist.id, { method: "DELETE", headers: { cookie: adminCookie } });
      await globalThis.fetch(baseURL + "/admin/art/" + artwork.id, { method: "DELETE", headers: { cookie: adminCookie } });
    } finally {
      fs.writeFileSync(djsPath, djsBackup);
      fs.writeFileSync(artistsPath, artistsBackup);
      fs.writeFileSync(artworksPath, artworksBackup);
    }
  });

  it("rejects new records whose required name is blank in both languages", async () => {
    const before = {
      [drinksPath]: fs.readFileSync(drinksPath, "utf-8"),
      [djsPath]: fs.readFileSync(djsPath, "utf-8"),
      [artistsPath]: fs.readFileSync(artistsPath, "utf-8"),
      [artworksPath]: fs.readFileSync(artworksPath, "utf-8"),
    };
    try {
      const cases = [
        ["/admin/drinks", { id: "0", name: "", name_fi: "", category: "cocktails", price: "9" }, /Name is required/],
        ["/admin/djs", { id: "0", name: "", name_fi: "", genre: "House", date: "25/12/2027", time: "22:00" }, /Name is required/],
        ["/admin/artists", { id: "0", name: "", name_fi: "   ", bio: "Bio" }, /Name is required/],
        ["/admin/art", { id: "0", name: "", name_fi: "", description: "Desc" }, /Name is required/],
      ];
      for (const [path, body, expected] of cases) {
        const res = await postForm(path, body);
        assert.equal(res.status, 400, path);
        assert.match(res.text, expected, path);
      }
      for (const [file, content] of Object.entries(before)) {
        assert.equal(fs.readFileSync(file, "utf-8"), content, file);
      }
    } finally {
      for (const [file, content] of Object.entries(before)) {
        fs.writeFileSync(file, content);
      }
    }
  });

  it("rejects edits that clear a required name to blank in both languages", async () => {
    const before = {
      [drinksPath]: fs.readFileSync(drinksPath, "utf-8"),
      [djsPath]: fs.readFileSync(djsPath, "utf-8"),
      [artistsPath]: fs.readFileSync(artistsPath, "utf-8"),
      [artworksPath]: fs.readFileSync(artworksPath, "utf-8"),
    };
    try {
      const cases = [
        ["/admin/drinks", { id: "1", name: "", name_fi: "", description: "x", description_fi: "", category: "cocktails", price: "9" }, /Name is required/],
        ["/admin/djs", { id: "1", name: "", name_fi: "", genre: "House", genre_fi: "", date: "20/06/2026", time: "20:00" }, /Name is required/],
        ["/admin/artists", { id: "1", name: "", name_fi: "", bio: "x" }, /Name is required/],
        ["/admin/art", { id: "1", name: "", name_fi: "", description: "x" }, /Name is required/],
      ];
      for (const [path, body, expected] of cases) {
        const res = await postForm(path, body);
        assert.equal(res.status, 400, path);
        assert.match(res.text, expected, path);
      }
      for (const [file, content] of Object.entries(before)) {
        assert.equal(fs.readFileSync(file, "utf-8"), content, file);
      }
    } finally {
      for (const [file, content] of Object.entries(before)) {
        fs.writeFileSync(file, content);
      }
    }
  });

  it("creates and edits a DJ with only name and date, leaving time, genre and bio optional", async () => {
    const backup = fs.readFileSync(djsPath, "utf-8");
    try {
      const addRes = await postForm("/admin/djs", {
        id: "0",
        name: "Minimal DJ",
        date: "21/06/2027",
      });
      assert.equal(addRes.status, 200);
      assert.match(addRes.text, /Minimal DJ/);
      let djs = JSON.parse(fs.readFileSync(djsPath, "utf-8"));
      const created = djs.find((d) => d.name === "Minimal DJ");
      assert.ok(created);
      assert.equal(created.date, "2027-06-21");
      assert.equal(created.genre || "", "");
      assert.equal(created.time, "");
      assert.equal(created.bio || "", "");

      const publicDjs = await fetch("/djs");
      assert.match(publicDjs.text, /Minimal DJ/);
      assert.doesNotMatch(publicDjs.text, /undefined/);
      const adminDjs = await fetch("/admin/djs", { headers: { cookie: adminCookie } });
      assert.doesNotMatch(adminDjs.text, /undefined/);
      const adminEdit = await fetch(`/admin/djs/edit/${created.id}`, { headers: { cookie: adminCookie } });
      assert.doesNotMatch(adminEdit.text, /undefined/);

      const editRes = await postForm("/admin/djs", {
        id: String(created.id),
        name: "Minimal DJ Edited",
        name_fi: "",
        genre: "",
        genre_fi: "",
        date: "22/06/2027",
        time: "",
        bio: "",
        bio_fi: "",
      });
      assert.equal(editRes.status, 200);
      assert.match(editRes.text, /Minimal DJ Edited/);
      djs = JSON.parse(fs.readFileSync(djsPath, "utf-8"));
      const edited = djs.find((d) => d.id === created.id);
      assert.equal(edited.name, "Minimal DJ Edited");
      assert.equal(edited.date, "2027-06-22");
      assert.equal(edited.genre, "");
      assert.equal(edited.time, "");
      assert.equal(edited.bio, "");
    } finally {
      fs.writeFileSync(djsPath, backup);
    }
  });

  it("bulk DJ import dedups against a Finnish-only DJ's displayed name", async () => {
    const backup = fs.readFileSync(djsPath, "utf-8");
    try {
      const addRes = await postForm("/admin/djs", {
        id: "0",
        name: "",
        name_fi: "Vain suomi DJ",
        genre: "",
        genre_fi: "Talo",
        date: "21/06/2027",
        time: "22:00",
        bio: "",
      });
      assert.equal(addRes.status, 200);
      const bulkRes = await postForm("/admin/djs/bulk", {
        dj_bulk: "Vain suomi DJ | 21/06/2027 | 22:00 | House |",
      });
      assert.equal(bulkRes.status, 200);
      assert.match(bulkRes.text, /Added 0, skipped 1\./);
      const djs = JSON.parse(fs.readFileSync(djsPath, "utf-8"));
      const matches = djs.filter((d) => d.date === "2027-06-21" && (d.name_fi || d.name) === "Vain suomi DJ");
      assert.equal(matches.length, 1);
    } finally {
      fs.writeFileSync(djsPath, backup);
    }
  });

  it("bulk DJ import dedups against a DJ's Finnish name when both languages are set", async () => {
    const backup = fs.readFileSync(djsPath, "utf-8");
    try {
      const addRes = await postForm("/admin/djs", {
        id: "0",
        name: "DJ Alpha",
        name_fi: "DJ Beta",
        genre: "",
        genre_fi: "",
        date: "21/06/2027",
        time: "22:00",
        bio: "",
      });
      assert.equal(addRes.status, 200);
      const bulkRes = await postForm("/admin/djs/bulk", {
        dj_bulk: "DJ Beta | 21/06/2027 | 22:00 | House |",
      });
      assert.equal(bulkRes.status, 200);
      assert.match(bulkRes.text, /Added 0, skipped 1\./);
      const djs = JSON.parse(fs.readFileSync(djsPath, "utf-8"));
      const matches = djs.filter((d) => d.date === "2027-06-21" && d.name === "DJ Alpha");
      assert.equal(matches.length, 1);
      assert.equal(matches[0].name_fi, "DJ Beta");
    } finally {
      fs.writeFileSync(djsPath, backup);
    }
  });
});
