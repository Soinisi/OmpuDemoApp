(function () {
  function statusText(en, fi) {
    var e = (en || "").trim() !== "";
    var f = (fi || "").trim() !== "";
    if (e && f) return "EN and FI set separately — each language shows its own text.";
    if (e) return "Shared: FI inherits EN — Finnish visitors see the English text while FI is blank.";
    if (f) return "Shared: EN inherits FI — English visitors see the Finnish text while EN is blank.";
    return "Both empty — nothing is shown for this field.";
  }

  function placeholderFor(field, lang, en, fi) {
    var other = lang === "fi" ? en : fi;
    var fallback = field.dataset[lang === "fi" ? "placeholderFi" : "placeholderEn"] || "";
    if ((other || "").trim()) {
      var s = other.trim().replace(/\s+/g, " ");
      if (s.length > 60) s = s.slice(0, 60) + "…";
      return "Inherits " + (lang === "fi" ? "English" : "Finnish") + ": " + s;
    }
    return fallback;
  }

  function parts(field) {
    return {
      en: field.querySelector('[data-lang-hidden="en"]'),
      fi: field.querySelector('[data-lang-hidden="fi"]'),
      box: field.querySelector("[data-lang-box]"),
      status: field.querySelector("[data-lang-status]"),
      buttons: Array.prototype.slice.call(field.querySelectorAll("[data-lang-btn]")),
    };
  }

  function setRequiredValidity(field) {
    var p = parts(field);
    if (!p.box || !field.hasAttribute("data-required")) return true;
    var ok = !!((p.en && p.en.value.trim()) || (p.fi && p.fi.value.trim()));
    var label = field.querySelector(".lang-field-label");
    var msg = (label ? label.textContent : "This field") + " is required in English or Finnish.";
    p.box.setCustomValidity(ok ? "" : msg);
    return ok;
  }

  function validateRequired(form) {
    var firstInvalid = null;
    form.querySelectorAll("[data-lang-field][data-required]").forEach(function (field) {
      if (!setRequiredValidity(field) && !firstInvalid) {
        var p = parts(field);
        firstInvalid = p.box;
      }
    });
    if (firstInvalid && firstInvalid.reportValidity) firstInvalid.reportValidity();
    return !firstInvalid;
  }

  function refresh(field) {
    var p = parts(field);
    if (!p.en || !p.fi || !p.box) return;
    var active = field.dataset.active === "fi" ? "fi" : "en";
    var en = p.en.value;
    var fi = p.fi.value;
    if (p.status) p.status.textContent = statusText(en, fi);
    p.box.placeholder = placeholderFor(field, active, en, fi);
    var label = field.querySelector(".lang-field-label");
    p.box.setAttribute("aria-label", (label ? label.textContent : "Field") + (active === "fi" ? " Finnish" : " English"));
    p.buttons.forEach(function (btn) {
      var on = btn.dataset.langBtn === active;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    setRequiredValidity(field);
  }

  function commit(field) {
    var p = parts(field);
    if (!p.box) return;
    var active = field.dataset.active === "fi" ? "fi" : "en";
    if (active === "fi") p.fi.value = p.box.value;
    else p.en.value = p.box.value;
  }

  function syncForm(form) {
    if (!form) return;
    form.querySelectorAll("[data-lang-field]").forEach(commit);
  }

  function resetForm(form) {
    if (!form) return;
    form.querySelectorAll("[data-lang-field]").forEach(function (field) {
      field.dataset.active = "en";
      var p = parts(field);
      if (p.box) p.box.value = p.en ? p.en.value : "";
      refresh(field);
    });
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest("[data-lang-btn]");
    if (!btn) return;
    var field = btn.closest("[data-lang-field]");
    if (!field) return;
    commit(field);
    field.dataset.active = btn.dataset.langBtn === "fi" ? "fi" : "en";
    var p = parts(field);
    if (p.box) p.box.value = field.dataset.active === "fi" ? p.fi.value : p.en.value;
    refresh(field);
  });

  document.addEventListener("input", function (e) {
    if (!e.target.matches || !e.target.matches("[data-lang-box]")) return;
    var field = e.target.closest("[data-lang-field]");
    if (!field) return;
    commit(field);
    refresh(field);
  });

  document.addEventListener("submit", function (e) {
    if (!(e.target && e.target.matches && e.target.matches("form"))) return;
    syncForm(e.target);
    if (!validateRequired(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  document.addEventListener("htmx:configRequest", function (e) {
    var elt = e.detail && e.detail.elt;
    if (!elt || !elt.matches || !elt.matches("form")) return;
    syncForm(elt);
    if (!validateRequired(elt)) e.preventDefault();
  });

  document.addEventListener("reset", function (e) {
    if (e.target && e.target.matches && e.target.matches("form")) {
      var form = e.target;
      setTimeout(function () { resetForm(form); }, 0);
    }
  });
})();
