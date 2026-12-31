const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");

const TEST_PW = "test-password";
process.env.ADMIN_PASSWORD = TEST_PW;
process.env.USE_NETLIFY_BLOBS = "true";
delete process.env.AWS_LAMBDA_FUNCTION_NAME;
delete process.env.IS_PRODUCTION;

// In-memory replacement for @netlify/blobs so backup/restore can be tested.
const prodStores = new Map();
const deployStores = new Map();

function makeStore(map, name) {
  if (!map.has(name)) map.set(name, new Map());
  const store = map.get(name);
  return {
    async get(key, opts = {}) {
      if (!store.has(key)) return null;
      const value = store.get(key);
      if (opts.type === "json") return JSON.parse(value);
      return value;
    },
    async set(key, value) {
      store.set(key, value);
    },
    async setJSON(key, value) {
      store.set(key, JSON.stringify(value));
    },
    async delete(key) {
      store.delete(key);
    },
    async list() {
      return { blobs: [...store.keys()].map((key) => ({ key })) };
    },
  };
}

const blobsPath = require.resolve("@netlify/blobs");
require.cache[blobsPath] = {
  id: blobsPath,
  filename: blobsPath,
  loaded: true,
  exports: {
    getStore: (name) => makeStore(prodStores, name),
    getDeployStore: (name) => makeStore(deployStores, name),
    connectLambda: () => {},
  },
};

const app = require(path.join(__dirname, "..", "server"));

let server, baseURL;

async function request(urlPath, opts = {}) {
  const res = await globalThis.fetch(baseURL + urlPath, { redirect: "manual", ...opts });
  const text = await res.text();
  return { status: res.status, text, headers: res.headers };
}

async function loginCookie() {
  const res = await globalThis.fetch(baseURL + "/admin/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "password=" + TEST_PW,
    redirect: "manual",
  });
  assert.equal(res.status, 302);
  return res.headers.get("set-cookie").split(";")[0];
}

function readStore(map, storeName, key) {
  const store = map.get(storeName);
  if (!store || !store.has(key)) return null;
  return JSON.parse(store.get(key));
}

async function waitFor(fn, timeout = 1000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("timed out waiting");
}

before(() => {
  return new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, () => {
      baseURL = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(() => {
  server.close();
  delete process.env.ADMIN_PASSWORD;
  delete process.env.USE_NETLIFY_BLOBS;
  delete process.env.IS_PRODUCTION;
});

describe("Bilingual data backups and restore", () => {
  it("snapshots bilingual fields and restores legacy shared backups compatibly", async () => {
    const cookie = await loginCookie();
    const backupStore = prodStores.get("ompu-backups");
    await waitFor(() => backupStore && backupStore.size >= 1);

    const firstKey = [...backupStore.keys()].sort().pop();
    const firstSnapshot = JSON.parse(backupStore.get(firstKey));
    assert.equal(firstSnapshot.site.hero_tagline_fi, "Juomaa, Musiikkia, Taidetta.");
    assert.ok(firstSnapshot.site.home_content_fi.includes("Me OM'PU olemme baari"));

    // Seed an old-format backup with no *_fi fields
    const legacyKey = "2025-01-01T00-00-00.json";
    backupStore.set(
      legacyKey,
      JSON.stringify({
        timestamp: "2025-01-01T00:00:00.000Z",
        site: {
          hero_image: "",
          hero_tagline: "Old shared tagline",
          hero_opening_hours: "OLD HOURS",
          home_content: "## Old Home\nOld body",
          footer_hours: "Old hours",
          footer_address: "Old address",
          footer_rule: "Old rule",
          drinks_subtitle: "Old drinks sub",
          djs_subtitle: "Old DJs sub",
          art_subtitle: "Old art sub",
        },
        drinks: [
          {
            id: 1,
            name: "Old Drink",
            category: "cocktails",
            description: "Old drink description",
            price: 5,
          },
        ],
        djs: [],
        artists: [],
        artworks: [],
      })
    );

    const restore = await request("/admin/backups/2025-01-01T00-00-00.json/restore", {
      method: "POST",
      headers: { cookie },
    });
    assert.equal(restore.status, 200);
    assert.match(restore.text, /Restored from 2025-01-01T00-00-00/);

    const restoredSite = readStore(prodStores, "ompu-data", "site.json");
    assert.equal(restoredSite.hero_tagline, "Old shared tagline");
    assert.equal(restoredSite.hero_tagline_fi, undefined);

    for (const headers of [{}, { cookie: "ompu_lang=fi" }]) {
      const home = await request("/", { headers });
      assert.match(home.text, /Old shared tagline/);
      assert.match(home.text, /Old body/);
      const drinks = await request("/drinks?tab=0", { headers });
      assert.match(drinks.text, /Old Drink/);
      assert.match(drinks.text, /Old drink description/);
    }

    // Admin sees legacy shared value in EN and inheritance on FI
    const adminSite = await request("/admin/site", { headers: { cookie } });
    assert.match(adminSite.text, /name="hero_tagline" value="Old shared tagline"/);
    assert.match(adminSite.text, /Shared: FI inherits EN/);

    // Saving a bilingual override keeps legacy shared values and creates a bilingual snapshot
    const save = await request("/admin/site/texts", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie },
      body: new URLSearchParams({
        hero_tagline: "New shared EN",
        hero_tagline_fi: "Uusi suomi",
        hero_opening_hours: "OLD HOURS",
        hero_opening_hours_fi: "",
      }).toString(),
    });
    assert.match(save.text, /Saved/);
    const savedSite = readStore(prodStores, "ompu-data", "site.json");
    assert.equal(savedSite.hero_tagline, "New shared EN");
    assert.equal(savedSite.hero_tagline_fi, "Uusi suomi");
    assert.equal(savedSite.footer_address, "Old address");

    await loginCookie();
    await waitFor(() =>
      [...backupStore.values()].some((raw) => JSON.parse(raw).site.hero_tagline === "New shared EN")
    );
    const newestKey = [...backupStore.keys()]
      .filter((key) => JSON.parse(backupStore.get(key)).site.hero_tagline === "New shared EN")
      .sort()
      .pop();
    const newest = JSON.parse(backupStore.get(newestKey));
    assert.equal(newest.site.hero_tagline, "New shared EN");
    assert.equal(newest.site.hero_tagline_fi, "Uusi suomi");

    // Restoring the bilingual snapshot keeps both languages
    const restoreNew = await request(`/admin/backups/${encodeURIComponent(newestKey)}/restore`, {
      method: "POST",
      headers: { cookie },
    });
    assert.equal(restoreNew.status, 200);
    const restoredAgain = readStore(prodStores, "ompu-data", "site.json");
    assert.equal(restoredAgain.hero_tagline_fi, "Uusi suomi");
  });

  it("keeps preview deploy stores isolated from production blobs", async () => {
    process.env.IS_PRODUCTION = "false";
    try {
      const cookie = await loginCookie();
      await waitFor(() => deployStores.has("ompu-data") && deployStores.get("ompu-data").has("site.json"));
      const prodBefore = prodStores.get("ompu-data").get("site.json");

      await request("/admin/site/home", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie },
        body: new URLSearchParams({
          home_content: "## Preview only\nPreview body",
          home_content_fi: "## Esikatselu\nEsikatselun teksti",
        }).toString(),
      });

      const deploySite = readStore(deployStores, "ompu-data", "site.json");
      assert.match(deploySite.home_content, /Preview only/);
      assert.equal(prodStores.get("ompu-data").get("site.json"), prodBefore);
    } finally {
      delete process.env.IS_PRODUCTION;
    }
  });
});
