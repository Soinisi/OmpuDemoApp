const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.ADMIN_PASSWORD = "test-password";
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
const sizes = [[320, 740], [360, 740], [390, 844], [430, 932], [600, 800], [601, 800], [640, 800], [700, 800], [768, 800], [1024, 768]];
const pages = ['/', '/drinks', '/djs', '/art'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let loadSeq = 0;
function loadSrc(src) {
  return new Promise((resolve, reject) => {
    const previous = f.contentDocument;
    f.onerror = reject;
    f.src = src + (src.includes('?') ? '&' : '?') + '__mobile_nav=' + (++loadSeq);
    const poll = () => {
      const d = f.contentDocument;
      if (d && d !== previous && d.readyState !== 'loading' && d.body) return resolve();
      setTimeout(poll, 10);
    };
    poll();
  });
}
function measure() {
  const d = f.contentDocument;
  const win = f.contentWindow;
  const box = (el) => {
    const b = el.getBoundingClientRect();
    return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height };
  };
  const navLinks = [...d.querySelectorAll('.nav-links .nav-link')];
  const langLinks = [...d.querySelectorAll('.lang-switch a')];
  const langSwitch = d.querySelector('.lang-switch');
  const nav = box(d.querySelector('.nav'));
  const logo = box(d.querySelector('.nav-logo'));
  const linkBoxes = navLinks.map(box);
  const langBoxes = langLinks.map(box);
  const boxes = [logo, ...linkBoxes, ...langBoxes];
  const vw = d.documentElement.clientWidth;
  const allIn = boxes.every((b) => b.l >= 0 && b.r <= vw && b.t >= 0 && b.b <= win.innerHeight);
  const allInNav = boxes.every((b) => b.l >= nav.l && b.r <= nav.r && b.t >= nav.t && b.b <= nav.b);
  const overlap = boxes.some((a, i) => boxes.some((b, j) => i < j && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t));
  const dividerStyle = getComputedStyle(langSwitch, '::before');
  const dividerLeft = langSwitch.getBoundingClientRect().left + parseFloat(dividerStyle.left);
  const activeLang = langLinks.find((a) => a.classList.contains('active'));
  const inactiveLang = langLinks.find((a) => !a.classList.contains('active'));
  const activeNav = navLinks.filter((a) => a.classList.contains('active'));
  return {
    vw,
    lang: d.documentElement.lang,
    docSW: d.documentElement.scrollWidth,
    allIn,
    allInNav,
    overlap,
    langRight: langBoxes[langBoxes.length - 1].r,
    langMinW: Math.min(...langBoxes.map((b) => b.w)),
    langH: Math.min(...langBoxes.map((b) => b.h)),
    logoH: logo.h,
    linkMinW: Math.min(...linkBoxes.map((b) => b.w)),
    linkH: Math.min(...linkBoxes.map((b) => b.h)),
    linkFont: parseFloat(getComputedStyle(navLinks[0]).fontSize),
    langFont: parseFloat(getComputedStyle(langSwitch).fontSize),
    gapLogoLinks: linkBoxes[0].l - logo.r,
    gapLinksLang: langBoxes[0].l - linkBoxes[linkBoxes.length - 1].r,
    divider: {
      content: dividerStyle.content,
      gapLeft: dividerLeft - linkBoxes[linkBoxes.length - 1].r,
      gapRight: langBoxes[0].l - dividerLeft,
      width: parseFloat(dividerStyle.width),
    },
    activeLang: activeLang ? activeLang.textContent.trim() : '',
    activeLangColor: activeLang ? getComputedStyle(activeLang).color : '',
    inactiveLangColor: inactiveLang ? getComputedStyle(inactiveLang).color : '',
    activeNav: activeNav.map((a) => a.textContent.trim()),
  };
}
(async () => {
  const result = {};
  for (const lang of ['en', 'fi']) {
    result[lang] = {};
    for (const [index, page] of pages.entries()) {
      await loadSrc(lang === 'fi' && index === 0 ? '/lang/fi?next=%2F' : page);
      result[lang][page] = [];
      for (const [w, h] of sizes) {
        f.style.width = w + 'px';
        f.style.height = h + 'px';
        await sleep(30);
        result[lang][page].push(measure());
      }
    }
  }
  const login = await fetch('/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'password=test-password',
    credentials: 'same-origin',
  });
  if (!login.ok) throw new Error('admin login failed');
  await loadSrc('/admin/drinks');
  result.admin = [];
  for (const [w, h] of sizes) {
    f.style.width = w + 'px';
    f.style.height = h + 'px';
    await sleep(30);
    const d = f.contentDocument;
    const nav = d.querySelector('.nav.admin-nav');
    const link = nav.querySelector('.nav-link');
    const ncs = getComputedStyle(nav);
    const lcs = getComputedStyle(link);
    result.admin.push({
      vw: d.documentElement.clientWidth,
      paddingLeft: parseFloat(ncs.paddingLeft),
      paddingRight: parseFloat(ncs.paddingRight),
      paddingTop: parseFloat(ncs.paddingTop),
      gap: parseFloat(ncs.gap),
      linkFont: parseFloat(lcs.fontSize),
      linkPadTop: parseFloat(lcs.paddingTop),
      linkPadLeft: parseFloat(lcs.paddingLeft),
      linkMarginLeft: parseFloat(lcs.marginLeft),
      linkLetterSpacing: parseFloat(lcs.letterSpacing),
    });
  }
  await loadSrc('/admin/site');
  result.adminSite = [];
  for (const [w, h] of sizes) {
    f.style.width = w + 'px';
    f.style.height = h + 'px';
    await sleep(30);
    const d = f.contentDocument;
    const vw = d.documentElement.clientWidth;
    const toggles = [...d.querySelectorAll('.lang-btn')];
    const boxes = toggles.map((el) => el.getBoundingClientRect());
    const overflow = [...d.querySelectorAll('main, .lang-field, .lang-field-head, .lang-toggle, .lang-box, .admin-help, .lang-status')]
      .filter((el) => {
        const b = el.getBoundingClientRect();
        return b.left < -0.5 || b.right > vw + 0.5;
      }).length;
    const helpStyle = getComputedStyle(d.querySelector('.admin-help'));
    const statusStyle = getComputedStyle(d.querySelector('.lang-status'));
    const boxStyle = getComputedStyle(d.querySelector('.lang-box'));
    result.adminSite.push({
      vw,
      docSW: d.documentElement.scrollWidth,
      toggleCount: toggles.length,
      toggleMinH: Math.min(...boxes.map((b) => b.height)),
      toggleMinW: Math.min(...boxes.map((b) => b.width)),
      overflow,
      helpBg: helpStyle.backgroundColor,
      helpAccent: parseFloat(helpStyle.borderLeftWidth),
      statusBg: statusStyle.backgroundColor,
      statusAccent: parseFloat(statusStyle.borderLeftWidth),
      boxBg: boxStyle.backgroundColor,
      boxBorder: parseFloat(boxStyle.borderTopWidth),
      boxRadius: parseFloat(boxStyle.borderTopLeftRadius),
    });
  }
  await sleep(50);
  {
    const d = f.contentDocument;
    const field = d.querySelector('[data-lang-field]');
    const enHidden = field.querySelector('[data-lang-hidden="en"]');
    const fiHidden = field.querySelector('[data-lang-hidden="fi"]');
    const box = field.querySelector('[data-lang-box]');
    const status = field.querySelector('[data-lang-status]');
    const btns = [...field.querySelectorAll('[data-lang-btn]')];
    const enValue = box.value;
    const enLabel = box.getAttribute('aria-label');
    btns.find((b) => b.dataset.langBtn === 'fi').click();
    const fiValue = box.value;
    const fiLabel = box.getAttribute('aria-label');
    box.value = '';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    const clearedStatus = status.textContent;
    const clearedPlaceholder = box.placeholder;
    box.value = 'Uusi fi';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    const fiHiddenAfter = fiHidden.value;
    const typedStatus = status.textContent;
    btns.find((b) => b.dataset.langBtn === 'en').click();
    result.adminToggle = {
      enValue,
      fiValue,
      enLabel,
      fiLabel,
      enLabelAfter: box.getAttribute('aria-label'),
      clearedStatus,
      clearedPlaceholder,
      fiHiddenAfter,
      typedStatus,
      enAfter: box.value,
      enHidden: enHidden.value,
    };
  }
  await loadSrc('/admin/drinks/edit/1');
  result.adminEdit = [];
  for (const [w, h] of sizes) {
    f.style.width = w + 'px';
    f.style.height = h + 'px';
    await sleep(30);
    const d = f.contentDocument;
    const vw = d.documentElement.clientWidth;
    const toggles = [...d.querySelectorAll('.lang-btn')];
    const overflow = [...d.querySelectorAll('.admin-row-edit, .lang-field, .lang-box')]
      .filter((el) => {
        const b = el.getBoundingClientRect();
        return b.left < -0.5 || b.right > vw + 0.5;
      }).length;
    result.adminEdit.push({
      vw,
      docSW: d.documentElement.scrollWidth,
      toggleCount: toggles.length,
      overflow,
    });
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
  delete process.env.ADMIN_PASSWORD;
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
      { timeout: 30000, maxBuffer: 5 * 1024 * 1024 },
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

const WIDTHS = [320, 360, 390, 430, 600, 601, 640, 700, 768, 1024];

describe("Responsive nav layout", { skip: !CHROME && "no Chrome executable available" }, () => {
  it("separates page links from the language switcher without overflow on all public pages", async () => {
    const result = await measureLayout();
    for (const lang of ["en", "fi"]) {
      for (const page of ["/", "/drinks", "/djs", "/art"]) {
        for (const [index, width] of WIDTHS.entries()) {
          const m = result[lang][page][index];
          const label = `${lang} ${page} @ ${width}px`;
          assert.equal(m.lang, lang, `${label}: active language`);
          assert.equal(m.vw, width, `${label}: viewport width`);
          assert.equal(m.docSW, width, `${label}: no horizontal overflow`);
          assert.equal(m.allIn, true, `${label}: nav controls within viewport`);
          assert.equal(m.allInNav, true, `${label}: nav controls within nav`);
          assert.equal(m.overlap, false, `${label}: nav controls do not overlap`);
          assert.ok(m.langRight <= width, `${label}: language switcher right edge ${m.langRight}`);
          assert.ok(m.gapLinksLang >= 12, `${label}: gap between page links and switcher ${m.gapLinksLang}`);
          assert.notEqual(m.divider.content, "none", `${label}: divider pseudo-element`);
          assert.ok(m.divider.width >= 1, `${label}: divider width ${m.divider.width}`);
          assert.ok(m.divider.gapLeft >= 4, `${label}: divider clears page links ${m.divider.gapLeft}`);
          assert.ok(m.divider.gapRight >= 4, `${label}: divider clears language switcher ${m.divider.gapRight}`);
          assert.ok(m.gapLogoLinks >= 6, `${label}: page links not attached to logo ${m.gapLogoLinks}`);

          assert.equal(m.activeLang, lang === "en" ? "EN" : "FI", `${label}: active language label`);
          assert.notEqual(m.activeLangColor, m.inactiveLangColor, `${label}: active language styled`);
          if (page === "/") {
            assert.deepEqual(m.activeNav, [], `${label}: no active page link on home`);
          } else {
            assert.equal(m.activeNav.length, 1, `${label}: one active page link`);
          }

          assert.ok(m.langH >= 44, `${label}: language switcher touch height ${m.langH}`);
          assert.ok(m.langMinW >= 24, `${label}: language switcher tap width ${m.langMinW}`);
          assert.ok(m.linkMinW >= 24, `${label}: nav link tap width ${m.linkMinW}`);

          if (width <= 720) {
            assert.ok(m.logoH >= 44, `${label}: logo touch height ${m.logoH}`);
            assert.ok(m.linkH >= 44, `${label}: nav touch height ${m.linkH}`);
          }

          if (width <= 430) {
            assert.ok(m.langFont >= 12, `${label}: language switcher font ${m.langFont}`);
            assert.ok(Math.abs(m.linkFont - m.langFont) < 0.1, `${label}: matching link and language font sizes`);
            assert.ok(m.gapLinksLang <= 20, `${label}: page links grouped with switcher ${m.gapLinksLang}`);
            assert.ok(width - m.langRight <= 16, `${label}: switcher on far right`);
          }
        }
      }
    }
  });

  it("leaves admin navigation sizing unchanged across viewports", async () => {
    const result = await measureLayout();
    const reference = result.admin[WIDTHS.indexOf(1024)];
    for (const [index, width] of WIDTHS.entries()) {
      const a = result.admin[index];
      assert.equal(a.vw, width, `admin @ ${width}px: viewport width`);
      for (const key of ["paddingLeft", "paddingRight", "paddingTop", "gap", "linkFont", "linkPadTop", "linkPadLeft", "linkMarginLeft", "linkLetterSpacing"]) {
        assert.ok(Math.abs(a[key] - reference[key]) < 0.01, `admin @ ${width}px: ${key} ${a[key]} !== desktop ${reference[key]}`);
      }
    }
  });

  it("toggles languages in the same text box and updates inherited status live", async () => {
    const result = await measureLayout();
    const t = result.adminToggle;
    assert.equal(t.enValue, "Drinks. Music. After dark.");
    assert.equal(t.fiValue, "Juomat. Musiikki. Taide.");
    assert.equal(t.clearedStatus, "Shared: FI inherits EN — Finnish visitors see the English text while FI is blank.");
    assert.match(t.clearedPlaceholder, /^Inherits English: Drinks\. Music\. After dark\./);
    assert.equal(t.fiHiddenAfter, "Uusi fi");
    assert.equal(t.typedStatus, "EN and FI set separately — each language shows its own text.");
    assert.equal(t.enAfter, "Drinks. Music. After dark.");
    assert.equal(t.enHidden, "Drinks. Music. After dark.");
    assert.match(t.enLabel, / English$/);
    assert.match(t.fiLabel, / Finnish$/);
    assert.equal(t.enLabelAfter, t.enLabel);
  });

  it("keeps bilingual admin forms within mobile viewports without overflow", async () => {
    const result = await measureLayout();
    for (const [index, width] of WIDTHS.entries()) {
      const site = result.adminSite[index];
      const label = `admin site @ ${width}px`;
      assert.equal(site.vw, width, `${label}: viewport width`);
      assert.equal(site.docSW, width, `${label}: no horizontal overflow`);
      assert.equal(site.overflow, 0, `${label}: controls within viewport`);
      assert.equal(site.toggleCount, 18, `${label}: EN/FI toggles for 9 site fields`);
      assert.ok(site.toggleMinH >= 28, `${label}: toggle touch height ${site.toggleMinH}`);
      assert.ok(site.toggleMinW >= 32, `${label}: toggle touch width ${site.toggleMinW}`);
      assert.notEqual(site.helpBg, "rgba(0, 0, 0, 0)", `${label}: help panel background`);
      assert.ok(site.helpAccent >= 2, `${label}: help panel accent ${site.helpAccent}`);
      assert.notEqual(site.statusBg, "rgba(0, 0, 0, 0)", `${label}: language status panel background`);
      assert.ok(site.statusAccent >= 1, `${label}: language status border ${site.statusAccent}`);
      assert.notEqual(site.boxBg, "rgba(0, 0, 0, 0)", `${label}: input background distinct from page`);
      assert.ok(site.boxBorder >= 1, `${label}: input outline width ${site.boxBorder}`);
      assert.ok(site.boxRadius >= 4, `${label}: input corner radius ${site.boxRadius}`);

      const edit = result.adminEdit[index];
      const editLabel = `admin drink edit @ ${width}px`;
      assert.equal(edit.vw, width, `${editLabel}: viewport width`);
      assert.equal(edit.docSW, width, `${editLabel}: no horizontal overflow`);
      assert.equal(edit.overflow, 0, `${editLabel}: controls within viewport`);
      assert.equal(edit.toggleCount, 4, `${editLabel}: EN/FI toggles for name and description`);
    }
  });
});
