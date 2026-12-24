// Scroll reveal
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.01, rootMargin: "0px 0px 80px 0px" }
);

function observeReveal() {
  document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
}

// Price counter animation
function animatePrices() {
  document.querySelectorAll(".drink-price[data-price]").forEach((el) => {
    const target = parseFloat(el.dataset.price);
    if (el.dataset.animated === "true") return;
    el.dataset.animated = "true";

    let current = 0;
    const duration = 400;
    const start = performance.now();

    function step(now) {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      current = target * eased;
      el.textContent = "€" + (current % 1 === 0 ? String(current) : current.toFixed(2)).replace(".", ",");
      if (progress < 1) requestAnimationFrame(step);
      else {
        const s = target % 1 === 0 ? String(target) : target.toFixed(2);
        el.textContent = "€" + s.replace(".", ",");
      }
    }

    requestAnimationFrame(step);
  });
}

// Run on page load
observeReveal();
animatePrices();

function syncHtmlLang() {
  const nav = document.querySelector(".nav[data-lang]");
  if (nav) document.documentElement.lang = nav.dataset.lang;
}

// Re-run after htmx content swaps
document.body.addEventListener("htmx:afterSwap", () => {
  syncHtmlLang();
  observeReveal();
  animatePrices();
});

document.body.addEventListener("htmx:historyRestore", syncHtmlLang);
