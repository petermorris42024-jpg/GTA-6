const NAV_LINKS = [
  ["Shorts", "shorts.html"],
  ["Daily Games", "daily-games.html"],
  ["Entertainment", "entertainment.html"],
  ["Reviews", "reviews.html"],
  ["Guides", "guides.html"],
  ["Gift Generator", "gift-generator.html"],
  ["GTA 6", "gta6.html"],
];

const filename = window.location.pathname.split("/").pop() || "index.html";

function navMarkup(mapPage = false) {
  const navLinks = NAV_LINKS.map(([label, href]) => {
    const active = href === filename || (filename === "map.html" && href === "gta6.html") ? " active" : "";
    return `<a class="${mapPage ? "map-nav-link" : "nav-link"}${active}" href="${href}">${label}</a>`;
  }).join("");

  const drawerLinks = NAV_LINKS.map(([label, href]) =>
    `<a class="${href === filename || (filename === "map.html" && href === "gta6.html") ? "active" : ""}" href="${href}">${label}</a>`
  ).join("");

  return `
    <header class="${mapPage ? "map-topbar" : "site-header"} vault-nav">
      <button class="${mapPage ? "sidebar-toggle" : "icon-button"} vault-drawer-toggle" type="button" aria-controls="vault-drawer" aria-expanded="false" aria-label="Open GamingVault menu">☰</button>
      <a class="${mapPage ? "map-brand" : "wordmark"}" href="index.html" aria-label="GamingVault home">
        ${mapPage
          ? '<span class="brand-mark">G<span>V</span></span><span class="brand-type">GAMING<span>VAULT.COM</span></span>'
          : '<span class="wordmark-icon" aria-hidden="true">G<span>V</span></span><span class="wordmark-name">GAMING<span>VAULT.COM</span></span>'}
      </a>
      <nav class="${mapPage ? "map-main-nav" : "main-nav"}" aria-label="Main navigation">${navLinks}</nav>
      <div class="${mapPage ? "topbar-actions" : "header-actions"}">
        <button class="${mapPage ? "map-search-toggle" : "icon-button search-toggle"}" type="button" aria-label="Open search" aria-expanded="false" aria-controls="vault-search-overlay">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>
        </button>
        <button class="vault-user-button" type="button" aria-label="Open vault account">GV</button>
      </div>
    </header>
    <div class="${mapPage ? "map-search-overlay" : "search-panel"}" id="vault-search-overlay" hidden>
      ${mapPage ? "" : '<label for="site-search">Search GamingVault</label><div class="search-field">'}
      <input id="site-search" type="search" placeholder="Search GamingVault" autocomplete="off" />
      ${mapPage ? '<button type="button" id="vault-search-close" aria-label="Close search">×</button>' : "<span>↵</span></div>"}
    </div>
    <aside class="vault-drawer" id="vault-drawer" aria-label="GamingVault navigation" aria-hidden="true">
      <div class="vault-drawer-head"><strong>GamingVault</strong><button type="button" id="vault-drawer-close" aria-label="Close menu">×</button></div>
      <nav>${drawerLinks}</nav>
    </aside>
    <div class="vault-drawer-backdrop" id="vault-drawer-backdrop" hidden></div>
  `;
}

function installSharedNavigation() {
  const mapPage = Boolean(document.querySelector("#leaflet-map"));
  const oldHeader = document.querySelector(mapPage ? ".map-topbar" : ".site-header");
  const oldDrawer = document.querySelector(".vault-drawer");
  const oldBackdrop = document.querySelector(".vault-drawer-backdrop");
  const oldSearch = document.querySelector("#vault-search-overlay");

  if (mapPage) {
    oldHeader?.remove();
    oldSearch?.remove();
    oldDrawer?.remove();
    oldBackdrop?.remove();
    document.querySelector("#map-shell")?.insertAdjacentHTML("afterbegin", navMarkup(true));
  } else {
    if (oldHeader) {
      oldHeader.insertAdjacentHTML("beforebegin", navMarkup(false));
    } else {
      document.body.insertAdjacentHTML("afterbegin", navMarkup(false));
    }
    oldHeader?.remove();
    oldSearch?.remove();
    oldDrawer?.remove();
    oldBackdrop?.remove();
  }

  const drawer = document.querySelector("#vault-drawer");
  const backdrop = document.querySelector("#vault-drawer-backdrop");
  const drawerToggle = document.querySelector(".vault-drawer-toggle");
  const drawerClose = document.querySelector("#vault-drawer-close");

  function closeDrawer() {
    drawer?.classList.remove("is-open");
    drawer?.setAttribute("aria-hidden", "true");
    if (backdrop) backdrop.hidden = true;
    drawerToggle?.setAttribute("aria-expanded", "false");
  }

  drawerToggle?.addEventListener("click", () => {
    if (!drawer) return;
    const isOpening = !drawer.classList.contains("is-open");
    drawer.classList.toggle("is-open", isOpening);
    drawer.setAttribute("aria-hidden", String(!isOpening));
    if (backdrop) backdrop.hidden = !isOpening;
    drawerToggle.setAttribute("aria-expanded", String(isOpening));
  });
  drawerClose?.addEventListener("click", closeDrawer);
  backdrop?.addEventListener("click", closeDrawer);
  drawer?.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeDrawer));

  const searchToggle = document.querySelector(".search-toggle, .map-search-toggle");
  const searchOverlay = document.querySelector("#vault-search-overlay");
  const searchInput = searchOverlay?.querySelector("input");
  const searchClose = document.querySelector("#vault-search-close");

  searchToggle?.addEventListener("click", () => {
    if (!searchOverlay) return;
    const isOpening = searchOverlay.hidden;
    searchOverlay.hidden = !isOpening;
    searchToggle.setAttribute("aria-expanded", String(isOpening));
    if (isOpening) searchInput?.focus();
  });
  searchClose?.addEventListener("click", () => {
    if (searchOverlay) searchOverlay.hidden = true;
    searchToggle?.setAttribute("aria-expanded", "false");
  });
  searchInput?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (searchOverlay) searchOverlay.hidden = true;
      searchToggle?.setAttribute("aria-expanded", "false");
    }
  });
}

installSharedNavigation();

const storyCards = [...document.querySelectorAll(".story-card")];
const categoryButtons = [...document.querySelectorAll(".category-button")];
let activeCategory = "all";

function filterStories() {
  if (!storyCards.length) return;
  const query = document.querySelector("#site-search")?.value.trim().toLowerCase() || "";
  let visible = 0;
  storyCards.forEach((card) => {
    const categoryMatches = activeCategory === "all" || card.dataset.category === activeCategory;
    const searchMatches = !query || card.textContent.toLowerCase().includes(query);
    const show = categoryMatches && searchMatches;
    card.hidden = !show;
    if (show) visible += 1;
  });
  const count = document.querySelector("#story-count");
  if (count) count.textContent = String(visible).padStart(2, "0");
  const empty = document.querySelector(".empty-state");
  if (empty) empty.hidden = visible > 0;
  const grid = document.querySelector(".story-grid");
  if (grid) grid.hidden = visible === 0;
}

categoryButtons.forEach((button) => {
  button.addEventListener("click", () => {
    activeCategory = button.dataset.category || "all";
    categoryButtons.forEach((item) => item.classList.toggle("selected", item === button));
    filterStories();
  });
});
document.querySelector("#site-search")?.addEventListener("input", filterStories);

document.querySelector(".newsletter-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  const message = document.querySelector(".form-message");
  if (message) message.textContent = "Thanks! Sign-up is a demo and isn't connected yet.";
  event.currentTarget.reset();
});

// GTA 6 guide table of contents and checklist persistence
const guideSearch = document.querySelector("#guide-toc-search");
guideSearch?.addEventListener("input", () => {
  const query = guideSearch.value.trim().toLowerCase();
  document.querySelectorAll("[data-toc-section]").forEach((section) => {
    const matches = !query || section.textContent.toLowerCase().includes(query);
    section.hidden = !matches;
  });
});

document.querySelectorAll("[data-toc-section]").forEach((section) => {
  section.addEventListener("toggle", () => {
    const symbol = section.querySelector("summary span");
    if (symbol) symbol.textContent = section.open ? "−" : "+";
  });
});

const guideCards = [...document.querySelectorAll(".guide-location-card[data-checklist-id]")];
const guideStorageKey = "gamingvault-gta6-guide-progress";

function readGuideProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(guideStorageKey) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function updateGuideProgress() {
  const progress = readGuideProgress();
  let completeCount = 0;
  guideCards.forEach((card) => {
    const id = card.dataset.checklistId;
    const checkbox = card.querySelector(".guide-complete input");
    const complete = Boolean(progress[id]);
    if (checkbox) checkbox.checked = complete;
    card.classList.toggle("is-complete", complete);
    if (complete) completeCount += 1;
  });
  const total = guideCards.length;
  const count = document.querySelector("#guide-progress-count");
  const bar = document.querySelector("#guide-progress-bar");
  if (count) count.textContent = `${completeCount} / ${total}`;
  if (bar) bar.style.width = `${total ? (completeCount / total) * 100 : 0}%`;
}

guideCards.forEach((card) => {
  const checkbox = card.querySelector(".guide-complete input");
  checkbox?.addEventListener("change", () => {
    const progress = readGuideProgress();
    progress[card.dataset.checklistId] = checkbox.checked;
    localStorage.setItem(guideStorageKey, JSON.stringify(progress));
    updateGuideProgress();
  });
});
updateGuideProgress();
