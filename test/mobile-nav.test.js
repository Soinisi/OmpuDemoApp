const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const app = require("../server");

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROME_DEVTOOLS_AXI_EXECUTABLE_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);

  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  if (fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
      candidates.push(
        path.join(cache, dir, "chrome-linux64", "chrome"),
        path.join(cache, dir, "chrome-linux", "chrome")
      );
    }
  }
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

const CHROME = findChrome();

const FIXTURE_HTML = `<!DOCTYPE html>
<html><body><div id="out">pending</div><iframe id="f" scrolling="no" style="border:0"></iframe>
<script>
const f = document.getElementById('f');
const sizes = [[320, 740], [360, 740], [390, 844], [430, 932]];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function loadSrc(src) {
  return new Promise((resolve, reject) => {
    f.onload = () => resolve();
    f.onerror = reject;
    f.src = src;
  });
}
function measure() {
  const d = f.contentDocument;
  const win = f.contentWindow;
  const boxes = [...d.querySelectorAll('.nav-logo, .nav-links .nav-link, .lang-switch a')].map((el) => {
    const b = el.getBoundingClientRect();
    return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height };
  });
  const langLinks = [...d.querySelectorAll('.lang-switch a')].map((el) => el.getBoundingClientRect());
  const nav = d.querySelector('.nav').getBoundingClientRect();
  const vw = d.documentElement.clientWidth;
  const allIn = boxes.every((b) => b.l >= 0 && b.r <= vw && b.t >= 0 && b.b <= win.innerHeight);
  const allInNav = boxes.every((b) => b.l >= nav.left && b.r <= nav.right && b.t >= nav.top && b.b <= nav.bottom);
  const overlap = boxes.some((a, i) => boxes.some((b, j) => i < j && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t));
  return {
    vw,
    lang: d.documentElement.lang,
    docSW: d.documentElement.scrollWidth,
    allIn,
    allInNav,
    overlap,
    langRight: boxes[boxes.length - 1].r,
    langMinW: Math.min(...langLinks.map((b) => b.width)),
    linkH: boxes[1].h,
    langFont: parseFloat(getComputedStyle(d.querySelector('.lang-switch')).fontSize),
  };
}
(async () => {
  const result = {};
  for (const lang of ['en', 'fi']) {
    await loadSrc('/lang/' + lang + '?next=%2F');
    result[lang] = [];
    for (const [w, h] of sizes) {
      f.style.width = w + 'px';
      f.style.height = h + 'px';
      await sleep(30);
      result[lang].push(measure());
    }
  }
  document.getElementById('out').textContent = JSON.stringify(result);
})().catch((e) => {
  document.getElementById('out').textContent = 'ERR:' + e.message;
});
</script></body></html>`;

app.get("/__mobile_nav_fixture", (_req, res) => res.send(FIXTURE_HTML));

let server, baseURL;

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
});

function measureLayout() {
  return new Promise((resolve, reject) => {
    execFile(
      CHROME,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--virtual-time-budget=4000",
        "--dump-dom",
        `${baseURL}/__mobile_nav_fixture`,
      ],
      { timeout: 20000, maxBuffer: 5 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(err);
        const match = stdout.match(/<div id="out">([^<]*)<\/div>/);
        try {
          resolve(JSON.parse(match[1]));
        } catch (e) {
          reject(new Error(`No layout fixture result: ${e.message}`));
        }
      }
    );
  });
}

describe("Mobile nav layout", { skip: !CHROME && "no Chrome executable available" }, () => {
  it("keeps nav and language switcher visible and touch-friendly at phone widths", async () => {
    const result = await measureLayout();
    for (const lang of ["en", "fi"]) {
      for (const [index, width] of [320, 360, 390, 430].entries()) {
        const m = result[lang][index];
        const label = `${lang} @ ${width}px`;
        assert.equal(m.lang, lang, `${label}: active language`);
        assert.equal(m.vw, width, `${label}: viewport width`);
        assert.equal(m.docSW, width, `${label}: no horizontal overflow`);
        assert.equal(m.allIn, true, `${label}: nav controls within viewport`);
        assert.equal(m.allInNav, true, `${label}: nav controls within nav`);
        assert.equal(m.overlap, false, `${label}: nav controls do not overlap`);
        assert.ok(m.langRight <= width, `${label}: language switcher right edge ${m.langRight}`);
        assert.ok(m.langMinW >= 24, `${label}: language switcher tap width ${m.langMinW}`);
        assert.ok(m.linkH >= 44, `${label}: nav touch height ${m.linkH}`);
        assert.ok(m.langFont >= 12, `${label}: language switcher font ${m.langFont}`);
      }
    }
  });
});
