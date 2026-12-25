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
    // Values stored in data/site.json render as entered
    assert.match(home.text, /Drinks\. Music\. After dark\./);
    assert.match(home.text, /42 Vinyl Lane/);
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
    assert.match(drinks.text, /Crafted\. No shortcuts\./);

    const djs = await fetch("/djs", { headers: { cookie } });
    assert.match(djs.text, /<html lang="fi">/);
    assert.match(djs.text, /Ohjelma/);
    assert.match(djs.text, /Tulossa/);
    assert.match(djs.text, /Ei tulevia settejä/);
    assert.match(djs.text, /Menneet setit/);
    assert.match(djs.text, /The sound of ompu\./);

    const art = await fetch("/art", { headers: { cookie } });
    assert.match(art.text, /<html lang="fi">/);
    assert.match(art.text, /Taiteilijat/);
    assert.match(art.text, /Teokset/);
    assert.match(art.text, /Elena Vos/);
    assert.match(art.text, /Work exhibited inside the room\. Rotating monthly\./);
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

  it("localizes code-owned fallback texts in Finnish", async () => {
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
      ]) site[key] = "";
      fs.writeFileSync(sitePath, JSON.stringify(site, null, 2));

      const home = await fetch("/", { headers: fi });
      assert.match(home.text, /Juomat\. Musiikki\. Taide\./);
      assert.match(home.text, /Ma–To 12–02, Pe 12–03, La 11–03, Su 11–02/);
      assert.match(home.text, /Om&#39;pu/);
      assert.match(home.text, /Me OM'PU olemme baari/);
      assert.match(home.text, /Bingot/);
      assert.match(home.text, /Yhteystiedot/);
      assert.equal((home.text.match(/<p class="section-text">/g) || []).length, 3);
      assert.match(home.text, /Siltasaarenkatu 15/);
      assert.match(home.text, /Vain 18\+/);

      const drinks = await fetch("/drinks", { headers: fi });
      assert.match(drinks.text, /Kaikenlaisia juomia\. Hanassa on Olvia, Sandelsia ja Westonsia\./);
      const djs = await fetch("/djs", { headers: fi });
      assert.match(djs.text, /Ompun soundi\./);
      const art = await fetch("/art", { headers: fi });
      assert.match(art.text, /Om'pu galleria\./);

      const en = await fetch("/");
      assert.match(en.text, /Drinks\. Music\. After dark\./);
      assert.match(en.text, /The Room/);
      const enDrinks = await fetch("/drinks");
      assert.match(enDrinks.text, /Crafted\. No shortcuts\./);
    } finally {
      fs.writeFileSync(sitePath, backup);
    }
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
