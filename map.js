let MAP_WIDTH = 5313;
let MAP_HEIGHT = 7397;
const MASTER_WIDTH = 5313;
const MASTER_HEIGHT = 7397;
function toTileWorld(x, y) {
  return {
    x: Math.round((x / 988) * MAP_WIDTH),
    y: Math.round((y / 1240) * MAP_HEIGHT),
  };
}
const STORAGE_KEY = "gamingvault-gta6-map-found";
const CUSTOM_MARKERS_STORAGE_KEY = "gamingvault-gta6-custom-markers";
const NOTES_STORAGE_KEY = "gamingvault-gta6-map-notes";
const GROUPS_STORAGE_KEY = "gamingvault-gta6-marker-groups";
const MAP_QUERY = new URLSearchParams(window.location.search);
let MAP_BOUNDS = window.L ? L.latLngBounds([0, 0], [MAP_HEIGHT, MAP_WIDTH]) : null;

const CATEGORIES = [
  { name: "Locations & Safehouses", icon: "⌂", color: "#518bff" },
  { name: "Main Missions", icon: "M", color: "#ff5b83" },
  { name: "Side Quests", icon: "K", color: "#00d9e8" },
  { name: "Collectibles", icon: "✦", color: "#ffc94d" },
  { name: "Weapons & Gear", icon: "⚒", color: "#ff8b4d" },
  { name: "Vehicles", icon: "V", color: "#7f8cff" },
  { name: "Shops & Services", icon: "$", color: "#62ca8a" },
  { name: "Easter Eggs", icon: "?", color: "#b06dea" },
];

const FILE_PREVIEW_LOCATIONS = [
  { id: "skunk-ape", title: "Skunk Ape encounter area (approximate)", category: "Easter Eggs", x: 484, y: 889, description: "Approximate community-reported area near the southern swamp lands.", image: "leonida-map.svg", videoUrl: "" },
  { id: "kirk-meetup", title: "Kirk's meetup (sample)", category: "Side Quests", x: 387, y: 807, description: "Sample side-quest pin in the southern Leonida wetlands.", image: "leonida-map.svg", videoUrl: "" },
  { id: "effigy-pelican", title: "Pelican Valley tree effigy (sample)", category: "Easter Eggs", x: 625, y: 533, description: "Sample tree-effigy marker in northern Leonida.", image: "leonida-map.svg", videoUrl: "" },
  { id: "safehouse-vice-city", title: "Vice City safehouse (sample)", category: "Locations & Safehouses", x: 775, y: 662, description: "Sample safehouse marker near Vice City.", image: "leonida-map.svg", videoUrl: "" },
  { id: "mission-welcome", title: "Main mission marker (sample)", category: "Main Missions", x: 713, y: 694, description: "Placeholder mission marker near the Vice City metro area.", image: "leonida-map.svg", videoUrl: "" },
  { id: "collectible-coast", title: "Coastal collectible (sample)", category: "Collectibles", x: 838, y: 607, description: "Placeholder collectible on the eastern coast.", image: "leonida-map.svg", videoUrl: "" },
  { id: "gear-dock", title: "Dockside gear (sample)", category: "Weapons & Gear", x: 740, y: 760, description: "Placeholder equipment pickup near the southern waterfront.", image: "leonida-map.svg", videoUrl: "" },
  { id: "vehicle-garage", title: "Vice City garage (sample)", category: "Vehicles", x: 768, y: 723, description: "Placeholder vehicle location near Vice City.", image: "leonida-map.svg", videoUrl: "" },
  { id: "shop-hamlet", title: "Port Gellhorn market (sample)", category: "Shops & Services", x: 440, y: 516, description: "Placeholder shop location near Port Gellhorn.", image: "leonida-map.svg", videoUrl: "" },
];

const CATEGORY_BY_NAME = new Map(CATEGORIES.map((category) => [category.name, category]));
const mapShell = document.querySelector("#map-shell");
const mapSidebar = document.querySelector("#map-sidebar");
const sidebarToggle = document.querySelector("#vault-drawer-toggle");
const mapLoading = document.querySelector("#map-loading");
const mapError = document.querySelector("#map-error");
const sidebarMessage = document.querySelector("#sidebar-message");
const categoryList = document.querySelector("#category-list");
const markerSearch = document.querySelector("#marker-search");
const clearSearchButton = document.querySelector("#clear-search");
const sidebarPanelTitle = document.querySelector("#sidebar-panel-title");
const mapToolStatus = document.querySelector("#map-tool-status");
const locations = [];
const customMarkers = [];
const notes = [];
const groups = [];
const markersById = new Map();
const noteMarkersById = new Map();
const categoryVisibility = new Map(CATEGORIES.map((category) => [category.name, true]));
let foundIds = new Set();
let activeMap;
let markerCluster;
let activeGroupId = null;
let activeTool = "";
let pendingCustomMarker = null;
let notesVisible = true;
let quickFilter = "";
let addPinMode = false;
let regionLabelsEnabled = true;
let regionLabelsLayer = null;
let placeRegionTagMode = false;
let masterFallbackLayer = null;
let activeTileLayer = null;
const CUSTOM_REGION_LABELS_KEY = "gamingvault-region-tags";

CATEGORIES.forEach((category) => {
  const option = document.createElement("option");
  option.value = category.name;
  option.textContent = category.name;
  document.querySelector("#custom-marker-category").append(option);
});

function showSidebarMessage(message) {
  sidebarMessage.textContent = message;
}

function showMapToast(message) {
  const toast = document.querySelector("#map-toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(showMapToast.timeoutId);
  showMapToast.timeoutId = window.setTimeout(() => toast.classList.remove("is-visible"), 2200);
}

function updateSidebarToggle() {
  const isClosed = mapShell.classList.contains("sidebar-closed");
  sidebarToggle.setAttribute("aria-expanded", String(!isClosed));
  sidebarToggle.setAttribute("aria-label", isClosed ? "Open map filters" : "Collapse map sidebar");
}

function setSidebarClosed(isClosed) {
  mapShell.classList.toggle("sidebar-closed", isClosed);
  updateSidebarToggle();
  if (activeMap) window.setTimeout(() => activeMap.invalidateSize({ pan: false }), 270);
}

function readFoundLocations() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return;

    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed) || parsed.some((id) => typeof id !== "string")) {
      showSidebarMessage("Saved progress was invalid and has been reset.");
      return;
    }

    foundIds = new Set(parsed);
  } catch {
    showSidebarMessage("This browser could not read saved progress; starting with a fresh checklist.");
  }
}

function persistFoundLocations() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...foundIds]));
    showSidebarMessage("Progress saved on this device.");
  } catch {
    showSidebarMessage("Progress changed, but this browser could not save it locally.");
  }
  updateProgress();
}

function updateProgress() {
  const foundCount = locations.filter((location) => foundIds.has(location.id)).length;
  const totalCount = locations.length;
  const percent = totalCount ? Math.round((foundCount / totalCount) * 100) : 0;
  document.querySelector("#found-count").textContent = String(foundCount);
  document.querySelector("#total-count").textContent = String(totalCount);
  document.querySelector("#incomplete-count").textContent = String(totalCount - foundCount);
  document.querySelector("#progress-percent").textContent = `${percent}% COMPLETE`;
  const progressFill = document.querySelector(".progress-fill");
  const progressTrack = document.querySelector(".progress-track");
  if (progressFill) progressFill.style.width = `${percent}%`;
  if (progressTrack) progressTrack.setAttribute("aria-valuenow", String(percent));
}

function validateLocations(data) {
  if (!Array.isArray(data)) throw new TypeError("locations.json must contain an array.");

  const ids = new Set();
  return data.map((item, index) => {
    if (!item || typeof item !== "object") throw new TypeError(`Location ${index + 1} must be an object.`);
    if (typeof item.id !== "string" || !/^[a-z0-9-]+$/i.test(item.id) || ids.has(item.id)) {
      throw new TypeError(`Location ${index + 1} needs a unique, URL-safe id.`);
    }
    if (typeof item.title !== "string" || !item.title.trim()) throw new TypeError(`Location ${item.id} needs a title.`);
    if (!CATEGORY_BY_NAME.has(item.category)) throw new TypeError(`Location ${item.id} has an unknown category.`);
    if (!Number.isFinite(item.x) || !Number.isFinite(item.y) || item.x < 0 || item.x > MAP_WIDTH || item.y < 0 || item.y > MAP_HEIGHT) {
      throw new TypeError(`Location ${item.id} needs x/y coordinates within the map bounds.`);
    }
    if (typeof item.description !== "string" || typeof item.image !== "string" || typeof item.videoUrl !== "string") {
      throw new TypeError(`Location ${item.id} needs description, image, and videoUrl string fields.`);
    }
    ids.add(item.id);
    return item;
  });
}

function readStoredArray(key, label) {
  try {
    const stored = window.localStorage.getItem(key);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) throw new TypeError("Saved data must be an array.");
    return parsed;
  } catch (error) {
    showSidebarMessage(`Could not load saved ${label}: ${error.message}`);
    return [];
  }
}

function persistStoredArray(key, values, label) {
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch (error) {
    showSidebarMessage(`Could not save ${label}: ${error.message}`);
  }
}

function createId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadSavedMapData() {
  const savedMarkers = readStoredArray(CUSTOM_MARKERS_STORAGE_KEY, "custom markers");
  try {
    const validatedMarkers = validateLocations(savedMarkers);
    const existingIds = new Set(locations.map((location) => location.id));
    if (validatedMarkers.some((location) => existingIds.has(location.id))) {
      throw new TypeError("A saved custom marker duplicates a map pin id.");
    }
    customMarkers.push(...validatedMarkers);
    locations.push(...validatedMarkers);
  } catch (error) {
    showSidebarMessage(`Saved custom markers were not loaded: ${error.message}`);
  }

  const savedNotes = readStoredArray(NOTES_STORAGE_KEY, "notes");
  const noteIds = new Set();
  for (const note of savedNotes) {
    if (!note || typeof note.id !== "string" || !/^[a-z0-9-]+$/i.test(note.id)
      || noteIds.has(note.id) || typeof note.text !== "string" || !note.text.trim()
      || !Number.isFinite(note.x) || note.x < 0 || note.x > MAP_WIDTH
      || !Number.isFinite(note.y) || note.y < 0 || note.y > MAP_HEIGHT) {
      showSidebarMessage("Saved notes contain invalid data and were not loaded.");
      notes.length = 0;
      break;
    }
    noteIds.add(note.id);
    notes.push(note);
  }

  const savedGroups = readStoredArray(GROUPS_STORAGE_KEY, "groups");
  const locationIds = new Set(locations.map((location) => location.id));
  const groupIds = new Set();
  for (const group of savedGroups) {
    if (!group || typeof group.id !== "string" || !/^[a-z0-9-]+$/i.test(group.id)
      || groupIds.has(group.id) || typeof group.name !== "string" || !group.name.trim()
      || !Array.isArray(group.markerIds) || group.markerIds.some((id) => !locationIds.has(id))) {
      showSidebarMessage("Saved groups contain invalid data and were not loaded.");
      groups.length = 0;
      break;
    }
    groupIds.add(group.id);
    groups.push(group);
  }
}

async function loadLocations() {
  if (window.location.protocol === "file:") {
    const notice = document.querySelector("#data-source-note");
    notice.hidden = false;
    notice.textContent = "File preview is using built-in sample pins. Serve this folder over HTTP to load locations.json.";
    return FILE_PREVIEW_LOCATIONS.map((location) => {
      const point = toTileWorld(location.x, location.y);
      return { ...location, x: point.x, y: point.y };
    });
  }

  const response = await fetch("locations.json");
  if (!response.ok) throw new Error(`Could not load locations.json (HTTP ${response.status}).`);
  return response.json();
}

function createCategoryFilters(data) {
  categoryList.replaceChildren();
  const groups = [
    { name: "Locations", categories: ["Locations & Safehouses", "Shops & Services", "Vehicles"] },
    { name: "Points of Interest", categories: ["Collectibles", "Easter Eggs", "Side Quests"] },
    { name: "Robberies", categories: ["Main Missions", "Weapons & Gear"] },
  ];

  groups.forEach((group, groupIndex) => {
    const section = document.createElement("section");
    section.className = "category-section";
    const header = document.createElement("div");
    header.className = "category-section-header";
    const collapseButton = document.createElement("button");
    collapseButton.type = "button";
    collapseButton.className = "category-collapse";
    collapseButton.setAttribute("aria-expanded", "true");
    collapseButton.innerHTML = `<span>${group.name.toUpperCase()}</span><b aria-hidden="true">^</b>`;
    const groupToggle = document.createElement("button");
    groupToggle.type = "button";
    groupToggle.className = "group-show-toggle";
    groupToggle.dataset.group = group.name;
    groupToggle.textContent = "HIDE";
    header.append(collapseButton, groupToggle);

    const grid = document.createElement("div");
    grid.className = "category-grid";
    group.categories.forEach((categoryName) => {
      const category = CATEGORY_BY_NAME.get(categoryName);
      if (!category) return;
      const count = data.filter((location) => location.category === categoryName).length;
      const isVisible = categoryVisibility.get(categoryName) !== false;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "category-item";
      button.dataset.category = categoryName;
      button.setAttribute("aria-pressed", String(isVisible));
      button.setAttribute("aria-label", `${isVisible ? "Hide" : "Show"} ${categoryName}, ${count} locations`);
      button.innerHTML = `<span class="category-icon" style="background:${category.color}">${category.icon}</span><span class="category-name">${categoryName}</span><span class="category-count">${count}</span>`;
      button.addEventListener("click", () => {
        const nextVisible = categoryVisibility.get(categoryName) === false;
        categoryVisibility.set(categoryName, nextVisible);
        button.setAttribute("aria-pressed", String(nextVisible));
        button.classList.toggle("is-hidden", !nextVisible);
        applyFilters();
      });
      button.classList.toggle("is-hidden", !isVisible);
      grid.append(button);
    });

    collapseButton.addEventListener("click", () => {
      const collapsed = grid.hidden;
      grid.hidden = collapsed ? false : true;
      collapseButton.setAttribute("aria-expanded", String(collapsed));
      collapseButton.querySelector("b").textContent = collapsed ? "^" : "v";
    });
    groupToggle.addEventListener("click", () => {
      const shouldShow = groupToggle.textContent === "HIDE";
      groupToggle.textContent = shouldShow ? "SHOW" : "HIDE";
      group.categories.forEach((categoryName) => categoryVisibility.set(categoryName, !shouldShow));
      grid.querySelectorAll(".category-item").forEach((button) => {
        button.setAttribute("aria-pressed", String(!shouldShow));
        button.classList.toggle("is-hidden", shouldShow);
      });
      applyFilters();
    });
    section.append(header, grid);
    categoryList.append(section);
  });
}

function updateVisibleCount(visibleCount) {
  document.querySelector("#visible-count").textContent = `${visibleCount} SHOWN`;
}

function applyFilters() {
  const query = markerSearch.value.trim().toLowerCase();
  const activeGroup = groups.find((group) => group.id === activeGroupId);
  let visibleCount = 0;

  locations.forEach((location) => {
    const marker = markersById.get(location.id);
    const categoryMatches = categoryVisibility.get(location.category);
    const groupMatches = !activeGroup || activeGroup.markerIds.includes(location.id);
    const searchText = `${location.title} ${location.description} ${location.category}`.toLowerCase();
    const searchMatches = !query || searchText.includes(query);
    const quickMatches = !quickFilter
      || (quickFilter === "complete" && foundIds.has(location.id))
      || (quickFilter === "incomplete" && !foundIds.has(location.id));
    const isVisible = categoryMatches && groupMatches && searchMatches && quickMatches;

    if (isVisible) {
      if (markerCluster) {
        if (!markerCluster.hasLayer(marker)) markerCluster.addLayer(marker);
      } else if (!activeMap.hasLayer(marker)) {
        marker.addTo(activeMap);
      }
      visibleCount += 1;
    } else if (markerCluster) {
      if (markerCluster.hasLayer(marker)) markerCluster.removeLayer(marker);
    } else if (activeMap.hasLayer(marker)) {
      activeMap.removeLayer(marker);
    }
  });

  clearSearchButton.hidden = query.length === 0;
  updateVisibleCount(visibleCount);
}

function safeVideoUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value, window.location.href);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

async function copyText(text, successMessage, failureMessage) {
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      throw new Error("Clipboard API unavailable.");
    }
    await navigator.clipboard.writeText(text);
    showSidebarMessage(successMessage);
    showMapToast(successMessage);
  } catch {
    showSidebarMessage(`${failureMessage}: ${text}`);
    showMapToast(`${failureMessage}. Text: ${text}`);
  }
}

function createPopup(location) {
  const root = document.createElement("article");
  root.className = "map-popup";

  const preview = document.createElement("div");
  preview.className = "popup-preview";
  const image = document.createElement("img");
  image.src = location.image || "leonida-map.svg";
  image.alt = "Illustrative map preview, not in-game footage";
  image.addEventListener("error", () => {
    image.hidden = true;
    preview.classList.add("preview-unavailable");
  }, { once: true });
  const previewLabel = document.createElement("span");
  previewLabel.className = "popup-preview-label";
  previewLabel.textContent = "ILLUSTRATIVE PREVIEW";
  preview.append(image, previewLabel);

  const content = document.createElement("div");
  content.className = "popup-content";
  const badge = document.createElement("span");
  badge.className = "popup-category";
  badge.textContent = location.category;
  const title = document.createElement("h2");
  title.textContent = location.title;
  const description = document.createElement("p");
  description.textContent = location.description;

  const actions = document.createElement("div");
  actions.className = "popup-actions";
  const shareButton = document.createElement("button");
  shareButton.type = "button";
  shareButton.className = "popup-share";
  shareButton.textContent = "Copy share link";
  actions.append(shareButton);

  const videoUrl = safeVideoUrl(location.videoUrl);
  if (videoUrl) {
    const videoLink = document.createElement("a");
    videoLink.className = "popup-video";
    videoLink.href = videoUrl;
    videoLink.target = "_blank";
    videoLink.rel = "noopener noreferrer";
    videoLink.textContent = "Watch clip ↗";
    actions.append(videoLink);
  }

  const foundLabel = document.createElement("label");
  foundLabel.className = "popup-found";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = foundIds.has(location.id);
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) foundIds.add(location.id);
    else foundIds.delete(location.id);
    const marker = markersById.get(location.id);
    marker.setOpacity(checkbox.checked ? 0.48 : 1);
    persistFoundLocations();
  });
  const foundText = document.createElement("span");
  foundText.textContent = "Mark as found";
  foundLabel.append(checkbox, foundText);

  const feedback = document.createElement("p");
  feedback.className = "popup-feedback";
  content.append(badge, title, description, actions, foundLabel, feedback);
  root.append(preview, content);

  shareButton.addEventListener("click", async () => {
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.set("pin", location.id);
    const originalText = shareButton.textContent;
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        throw new Error("Clipboard API unavailable.");
      }
      await navigator.clipboard.writeText(shareUrl.href);
      feedback.textContent = "Share link copied.";
      shareButton.textContent = "Copied!";
    } catch {
      feedback.textContent = "Clipboard unavailable. The share link is shown in the address-bar format.";
      showSidebarMessage(`Copy this share URL: ${shareUrl.href}`);
    }
    window.setTimeout(() => { shareButton.textContent = originalText; }, 1800);
  });

  return root;
}


function createCoordinatePopup(point) {
  const x = Math.max(0, Math.min(MAP_WIDTH, Math.round(point.lng)));
  const y = Math.max(0, Math.min(MAP_HEIGHT, Math.round(MAP_HEIGHT - point.lat)));
  const pin = {
    id: `new-location-${x}-${y}`,
    title: "New location",
    category: "Locations & Safehouses",
    x,
    y,
    description: "",
    image: "",
    videoUrl: "",
  };
  const root = document.createElement("div");
  root.className = "coord-popup";
  const title = document.createElement("strong");
  title.textContent = "Map coordinates [y, x]";
  const coordinates = document.createElement("code");
  coordinates.textContent = `[${y}, ${x}]`;
  const copyCoordinatesButton = document.createElement("button");
  copyCoordinatesButton.type = "button";
  copyCoordinatesButton.textContent = "Copy coordinates";
  copyCoordinatesButton.addEventListener("click", () => {
    copyText(`[${y}, ${x}]`, "Coordinates copied.", "Could not copy coordinates");
  });
  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.textContent = "Copy JSON";
  copyButton.addEventListener("click", () => {
    copyText(JSON.stringify(pin, null, 2), "Pin JSON copied.", "Could not copy JSON. Copy this object");
  });
  const hint = document.createElement("small");
  hint.textContent = "Add this object to locations.json and replace the sample details.";
  root.append(title, coordinates, copyCoordinatesButton, copyButton, hint);
  return root;
}

function categoryIcon(categoryName) {
  return CATEGORY_BY_NAME.get(categoryName);
}

function createMapMarker(location) {
  const category = categoryIcon(location.category);
  const pinBody = document.createElement("span");
  pinBody.className = `custom-location-pin${location.id === "skunk-ape" ? " skunk-ape-pin" : ""}`;
  pinBody.style.backgroundColor = location.id === "skunk-ape" ? "#dc2744" : category.color;
  const pinText = document.createElement("span");
  pinText.textContent = category.icon;
  pinBody.append(pinText);

  const icon = L.divIcon({
    className: "custom-icon-shell",
    html: pinBody.outerHTML,
    iconSize: [27, 27],
    iconAnchor: [13, 25],
    popupAnchor: [0, -23],
  });
  const marker = L.marker([MAP_HEIGHT - location.y, location.x], {
    icon,
    title: location.title,
    keyboard: true,
    riseOnHover: true,
  });

  marker.bindPopup(createPopup(location), { maxWidth: 320, closeButton: true });
  marker.setOpacity(foundIds.has(location.id) ? 0.48 : 1);
  marker.on("click", () => {
    const queryPin = new URL(window.location.href);
    queryPin.searchParams.set("pin", location.id);
    window.history.replaceState(null, "", queryPin);
  });
  markersById.set(location.id, marker);
  return marker;
}

function setSidebarPanel(panelId) {
  const isLeavingPlacementPanel = (activeTool === "note" && panelId !== "notes-panel")
    || (activeTool === "custom-marker" && panelId !== "custom-markers-panel");
  if (isLeavingPlacementPanel) {
    activeTool = "";
    pendingCustomMarker = null;
    setMapToolStatus("");
    document.querySelector("#add-note-button").setAttribute("aria-pressed", "false");
    document.querySelector("#custom-marker-submit").textContent = "Choose map location";
    if (activeMap) activeMap.closePopup();
  }
  const panelNames = {
    "map-content-panel": "Map content",
    "notes-panel": "Notes",
    "custom-markers-panel": "Custom markers",
    "groups-panel": "Groups",
  };
  document.querySelectorAll(".sidebar-panel").forEach((panel) => {
    panel.hidden = panel.id !== panelId;
  });
  document.querySelectorAll(".sidebar-tab").forEach((tab) => {
    const isActive = tab.dataset.panel === panelId;
    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  });
  sidebarPanelTitle.textContent = "LEONIDA FIELD GUIDE";
  if (mapShell.classList.contains("sidebar-closed")) setSidebarClosed(false);
  if (activeMap) window.setTimeout(() => activeMap.invalidateSize({ pan: false }), 270);
}

function setMapToolStatus(message) {
  mapToolStatus.textContent = message;
  mapToolStatus.hidden = !message;
}

function focusLocation(id) {
  const location = locations.find((item) => item.id === id);
  const marker = markersById.get(id);
  if (!location || !marker) return;
  activeGroupId = null;
  markerSearch.value = "";
  clearSearchButton.hidden = true;
  categoryVisibility.set(location.category, true);
  createCategoryFilters(locations);
  renderGroupsPanel();
  applyFilters();
  activeMap.setView([MAP_HEIGHT - location.y, location.x], Math.min(activeMap.getMaxZoom(), activeMap.getZoom() + 0.5));
  marker.openPopup();
}

function saveNoteText(note, text) {
  const value = text.trim();
  if (!value) return false;
  note.text = value;
  if (!notes.some((item) => item.id === note.id)) notes.push(note);
  persistStoredArray(NOTES_STORAGE_KEY, notes, "notes");
  renderNotesPanel();
  return true;
}

function createNotePopup(note, point) {
  const root = document.createElement("form");
  root.className = "note-popup";
  const heading = document.createElement("strong");
  heading.textContent = note ? "Edit map note" : "Add map note";
  const textarea = document.createElement("textarea");
  textarea.maxLength = 500;
  textarea.rows = 4;
  textarea.required = true;
  textarea.placeholder = "Write a note for this spot…";
  if (note) textarea.value = note.text;
  const actions = document.createElement("div");
  actions.className = "note-popup-actions";
  const saveButton = document.createElement("button");
  saveButton.type = "submit";
  saveButton.textContent = note ? "Save note" : "Place note";
  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.textContent = "Cancel";
  cancelButton.addEventListener("click", () => {
    activeTool = "";
    setMapToolStatus("");
    document.querySelector("#add-note-button").setAttribute("aria-pressed", "false");
    activeMap.closePopup();
  });
  actions.append(saveButton, cancelButton);
  root.append(heading, textarea, actions);
  root.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = textarea.value.trim();
    if (!value) {
      textarea.focus();
      return;
    }
    const savedNote = note || {
      id: createId("note"),
      x: Math.round(point.lng),
      y: Math.round(MAP_HEIGHT - point.lat),
      text: "",
    };
    saveNoteText(savedNote, value);
    if (!note) createNoteMarker(savedNote);
    activeTool = "";
    setMapToolStatus("");
    document.querySelector("#add-note-button").setAttribute("aria-pressed", "false");
    activeMap.closePopup();
  });
  return root;
}

function createNoteMarker(note) {
  const marker = L.marker([MAP_HEIGHT - note.y, note.x], {
    icon: L.divIcon({
      className: "note-icon-shell",
      html: '<span class="note-location-pin" aria-hidden="true">N</span>',
      iconSize: [27, 27],
      iconAnchor: [13, 25],
      popupAnchor: [0, -23],
    }),
    title: "Map note",
    keyboard: true,
  });
  marker.bindPopup(createNotePopup(note), { maxWidth: 280 });
  if (notesVisible) marker.addTo(activeMap);
  noteMarkersById.set(note.id, marker);
}

function renderNotesPanel() {
  const list = document.querySelector("#notes-list");
  list.replaceChildren();
  document.querySelector("#toggle-notes-button").textContent = notesVisible ? "Hide notes" : "Show notes";
  if (!notes.length) {
    const empty = document.createElement("p");
    empty.className = "panel-empty";
    empty.textContent = "No notes yet. Add one, then click the map to place it.";
    list.append(empty);
    return;
  }
  notes.forEach((note) => {
    const item = document.createElement("article");
    item.className = "panel-list-item";
    const text = document.createElement("p");
    text.textContent = note.text;
    const actions = document.createElement("div");
    actions.className = "panel-list-actions";
    const focusButton = document.createElement("button");
    focusButton.type = "button";
    focusButton.textContent = "Locate";
    focusButton.addEventListener("click", () => {
      notesVisible = true;
      renderNotesPanel();
      const marker = noteMarkersById.get(note.id);
      marker.addTo(activeMap);
      activeMap.setView([MAP_HEIGHT - note.y, note.x], Math.min(activeMap.getMaxZoom(), activeMap.getZoom() + 0.5));
      marker.openPopup();
    });
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => {
      const index = notes.findIndex((item) => item.id === note.id);
      if (index >= 0) notes.splice(index, 1);
      const marker = noteMarkersById.get(note.id);
      if (marker) activeMap.removeLayer(marker);
      noteMarkersById.delete(note.id);
      persistStoredArray(NOTES_STORAGE_KEY, notes, "notes");
      renderNotesPanel();
    });
    actions.append(focusButton, deleteButton);
    item.append(text, actions);
    list.append(item);
  });
}

function renderCustomMarkers() {
  const list = document.querySelector("#custom-marker-list");
  list.replaceChildren();
  if (!customMarkers.length) {
    const empty = document.createElement("p");
    empty.className = "panel-empty";
    empty.textContent = "You haven’t added custom markers yet.";
    list.append(empty);
    return;
  }
  customMarkers.forEach((location) => {
    const item = document.createElement("article");
    item.className = "panel-list-item";
    const title = document.createElement("strong");
    title.textContent = location.title;
    const description = document.createElement("p");
    description.textContent = location.category;
    const actions = document.createElement("div");
    actions.className = "panel-list-actions";
    const focusButton = document.createElement("button");
    focusButton.type = "button";
    focusButton.textContent = "Locate";
    focusButton.addEventListener("click", () => focusLocation(location.id));
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => deleteCustomMarker(location.id));
    actions.append(focusButton, deleteButton);
    item.append(title, description, actions);
    list.append(item);
  });
}

function renderGroupMarkerOptions() {
  const options = document.querySelector("#group-marker-options");
  options.replaceChildren();
  locations.forEach((location) => {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = location.id;
    const text = document.createElement("span");
    text.textContent = location.title;
    label.append(checkbox, text);
    options.append(label);
  });
}

function renderGroupsPanel() {
  renderGroupMarkerOptions();
  const list = document.querySelector("#groups-list");
  list.replaceChildren();
  if (!groups.length) {
    const empty = document.createElement("p");
    empty.className = "panel-empty";
    empty.textContent = "No groups yet. Select pins above to create a checklist.";
    list.append(empty);
    return;
  }
  groups.forEach((group) => {
    const item = document.createElement("article");
    item.className = "panel-list-item";
    const title = document.createElement("strong");
    title.textContent = group.name;
    const description = document.createElement("p");
    description.textContent = `${group.markerIds.length} pins`;
    const actions = document.createElement("div");
    actions.className = "panel-list-actions";
    const showButton = document.createElement("button");
    showButton.type = "button";
    showButton.textContent = activeGroupId === group.id ? "Showing" : "Show group";
    showButton.setAttribute("aria-pressed", String(activeGroupId === group.id));
    showButton.addEventListener("click", () => {
      activeGroupId = activeGroupId === group.id ? null : group.id;
      if (activeGroupId) {
        group.markerIds.forEach((id) => {
          const location = locations.find((item) => item.id === id);
          if (location) categoryVisibility.set(location.category, true);
        });
        createCategoryFilters(locations);
      }
      applyFilters();
      renderGroupsPanel();
    });
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => {
      const index = groups.findIndex((item) => item.id === group.id);
      if (index >= 0) groups.splice(index, 1);
      if (activeGroupId === group.id) activeGroupId = null;
      persistStoredArray(GROUPS_STORAGE_KEY, groups, "groups");
      renderGroupsPanel();
      applyFilters();
    });
    actions.append(showButton, deleteButton);
    item.append(title, description, actions);
    list.append(item);
  });
}

function deleteCustomMarker(id) {
  const index = customMarkers.findIndex((location) => location.id === id);
  if (index < 0) return;
  customMarkers.splice(index, 1);
  const locationIndex = locations.findIndex((location) => location.id === id);
  if (locationIndex >= 0) locations.splice(locationIndex, 1);
  const marker = markersById.get(id);
  if (marker) {
    if (markerCluster) markerCluster.removeLayer(marker);
    else activeMap.removeLayer(marker);
  }
  markersById.delete(id);
  foundIds.delete(id);
  groups.forEach((group) => {
    group.markerIds = group.markerIds.filter((markerId) => markerId !== id);
  });
  persistStoredArray(CUSTOM_MARKERS_STORAGE_KEY, customMarkers, "custom markers");
  persistStoredArray(GROUPS_STORAGE_KEY, groups, "groups");
  persistFoundLocations();
  createCategoryFilters(locations);
  renderCustomMarkers();
  renderGroupsPanel();
  updateProgress();
  applyFilters();

  const categoryParam = new URLSearchParams(window.location.search).get("category");
  if (categoryParam) {
    CATEGORIES.forEach((category) => {
      categoryVisibility.set(category.name, category.name === categoryParam);
    });
    createCategoryFilters(locations);
    applyFilters();
  }
}

function placeCustomMarker(point) {
  if (!pendingCustomMarker) return;
  const location = {
    ...pendingCustomMarker,
    id: createId("custom"),
    x: Math.max(0, Math.min(MAP_WIDTH, Math.round(point.lng))),
    y: Math.max(0, Math.min(MAP_HEIGHT, Math.round(MAP_HEIGHT - point.lat))),
    image: "leonida-map.svg",
    videoUrl: "",
  };
  customMarkers.push(location);
  locations.push(location);
  createMapMarker(location);
  pendingCustomMarker = null;
  activeTool = "";
  persistStoredArray(CUSTOM_MARKERS_STORAGE_KEY, customMarkers, "custom markers");
  createCategoryFilters(locations);
  renderCustomMarkers();
  renderGroupMarkerOptions();
  updateProgress();
  applyFilters();
  setMapToolStatus("");
  showSidebarMessage("Custom marker added and saved on this device.");
}

function addBaseLayers(map) {
  activeTileLayer = L.tileLayer("tiles/{z}/{x}/{y}.png", {
    noWrap: true,
    bounds: MAP_BOUNDS,
    minZoom: -4,
    minNativeZoom: 0,
    maxNativeZoom: 6,
    maxZoom: 6,
    tileSize: 256,
    keepBuffer: 3,
    errorTileUrl: "tiles/ocean.png",
  });
  activeTileLayer.getTileUrl = function (coords) {
    if (coords.z < 0) return "tiles/0/0/0.png";
    const z = this._clampZoom(coords.z);
    const columns = 2 ** z;
    if (coords.x < 0 || coords.y < 0 || coords.x >= columns || coords.y >= columns) return "tiles/ocean.png";
    return `tiles/${z}/${coords.y}/${coords.x}.png`;
  };
  activeTileLayer.once("load", () => { mapLoading.hidden = true; });
  activeTileLayer.once("tileload", () => { mapLoading.hidden = true; });
  activeTileLayer.addTo(map);

  masterFallbackLayer = L.imageOverlay("leonida-hd.png", L.latLngBounds([0, 0], [7680, 7770]), {
    alt: "Leonida full map",
    interactive: false,
  });
}

function syncMapBaseLayer() {
  if (!activeMap) return;
  if (activeMap.getZoom() < 0) {
    if (activeTileLayer && activeMap.hasLayer(activeTileLayer)) {
      try { activeMap.removeLayer(activeTileLayer); } catch {}
    }
    if (masterFallbackLayer && !activeMap.hasLayer(masterFallbackLayer)) {
      try { masterFallbackLayer.addTo(activeMap); } catch {}
    }
  } else {
    if (masterFallbackLayer && activeMap.hasLayer(masterFallbackLayer)) {
      try { activeMap.removeLayer(masterFallbackLayer); } catch {}
    }
    if (activeTileLayer && !activeMap.hasLayer(activeTileLayer)) {
      try { activeTileLayer.addTo(activeMap); } catch {}
    }
  }
}

function updateRegionLabelScale() {
  if (!activeMap) return;
  const zoom = activeMap.getZoom();
  document.querySelectorAll(".map-region-label").forEach((label) => {
    const kind = label.dataset.kind;
    if (kind === "county") {
      label.style.opacity = zoom < -1 ? "0.55" : zoom < 0 ? "0.72" : "1";
    } else if (kind === "city") {
      label.style.opacity = zoom < -1.5 ? "0.28" : zoom < -0.5 ? "0.58" : "1";
    } else {
      const visible = zoom >= -0.25;
      label.style.opacity = visible ? "1" : "0";
    }
  });
}

function createRegionLabelsLayer() {
  regionLabelsLayer = L.layerGroup();
  const regionLabels = [
    ["Vice City", "city", 760, 633],
    ["VCIA", "city", 700, 609],
    ["Lake Leonida", "region", 500, 402],
    ["Port Gellhorn", "city", 265, 512],
    ["Ambrosia", "city", 520, 572],
    ["Grassrivers", "city", 460, 743],
    ["Leonida Keys", "region", 560, 1121],
    ["Mount Kalaga", "region", 510, 152],
  ];

  regionLabels.forEach(([text, kind, x, y]) => {
    const tilePoint = toTileWorld(x, y);
    const icon = L.divIcon({
      className: "map-region-label-shell",
      html: `<div class="map-region-label label-${kind}" data-kind="${kind}">${text.toUpperCase()}</div>`,
      iconSize: null,
      iconAnchor: [0, 0],
    });
    L.marker([MAP_HEIGHT - tilePoint.y, tilePoint.x], { icon, interactive: false, keyboard: false }).addTo(regionLabelsLayer);
  });

  let customLabels = [];
  try {
    customLabels = JSON.parse(window.localStorage.getItem(CUSTOM_REGION_LABELS_KEY) || "[]");
  } catch {
    customLabels = [];
  }
  if (!Array.isArray(customLabels)) customLabels = [];
  customLabels.forEach((tag) => addCustomRegionTag(tag));
  return regionLabelsLayer;
}

function addCustomRegionTag(tag) {
  if (!tag || typeof tag.name !== "string" || !tag.name.trim()) return;
  const size = ["region", "city", "district"].includes(tag.size) ? tag.size : "city";
  const x = Math.max(0, Math.min(MAP_WIDTH, Number(tag.x)));
  const y = Math.max(0, Math.min(MAP_HEIGHT, Number(tag.y)));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const icon = L.divIcon({
    className: "map-region-label-shell",
    html: `<div class="map-region-label label-${size}" data-kind="${size}">${tag.name.trim().toUpperCase()}</div>`,
    iconSize: null,
    iconAnchor: [0, 0],
  });
  L.marker([MAP_HEIGHT - y, x], { icon, interactive: false, keyboard: false }).addTo(regionLabelsLayer);
}

function readCustomRegionTags() {
  try {
    const tags = JSON.parse(window.localStorage.getItem(CUSTOM_REGION_LABELS_KEY) || "[]");
    return Array.isArray(tags) ? tags : [];
  } catch {
    return [];
  }
}

function saveCustomRegionTag(tag) {
  const tags = readCustomRegionTags();
  tags.push(tag);
  window.localStorage.setItem(CUSTOM_REGION_LABELS_KEY, JSON.stringify(tags));
  addCustomRegionTag(tag);
  showMapToast(`Saved region tag: ${tag.name}`);
}

function createRegionTagPopup(point) {
  const x = Math.round(point.lng);
  const y = Math.round(MAP_HEIGHT - point.lat);
  const form = document.createElement("form");
  form.className = "region-tag-popup";
  form.innerHTML = `
    <strong>Place Region Tag</strong>
    <label>Area name<input name="name" maxlength="60" required placeholder="Region name"></label>
    <label>Label size<select name="size"><option value="region">Region</option><option value="city">City</option><option value="district">District</option></select></label>
    <button type="submit">Save Tag</button>
  `;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    if (!name) return;
    saveCustomRegionTag({ name, size: String(data.get("size") || "city"), x, y });
    activeMap.closePopup();
  });
  return form;
}

function setRegionLabelsEnabled(enabled) {
  regionLabelsEnabled = enabled;
  try {
    window.localStorage.setItem("gamingvault-region-labels", enabled ? "1" : "0");
  } catch {
    showSidebarMessage("Label preference could not be saved in this browser.");
  }
  const toggle = document.querySelector("#region-label-toggle");
  if (toggle) toggle.setAttribute("aria-checked", String(enabled));
  if (!activeMap || !regionLabelsLayer) return;
  if (enabled && !activeMap.hasLayer(regionLabelsLayer)) regionLabelsLayer.addTo(activeMap);
  if (!enabled && activeMap.hasLayer(regionLabelsLayer)) activeMap.removeLayer(regionLabelsLayer);
  showMapToast(enabled ? "Region labels shown" : "Region labels hidden");
}

async function initializeMap() {
  if (!window.L || !MAP_BOUNDS) {
    mapLoading.hidden = true;
    mapError.hidden = false;
    mapError.textContent = "Leaflet did not load. Check your internet connection and reload the map.";
    return;
  }

  activeMap = L.map("leaflet-map", {
    crs: L.CRS.Simple,
    minZoom: -4,
    maxZoom: 6,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    worldCopyJump: false,
    zoomControl: false,
    attributionControl: true,
  });
  const paddedBounds = L.latLngBounds(
    [-MAP_HEIGHT * 0.22, -MAP_WIDTH * 0.22],
    [MAP_HEIGHT * 1.22, MAP_WIDTH * 1.22],
  );
  activeMap.setMaxBounds(paddedBounds);
  activeMap.options.maxBoundsViscosity = 0.5;
  L.control.zoom({ position: "topright" }).addTo(activeMap);
  if (window.L.MarkerClusterGroup) {
    markerCluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 46,
      spiderfyOnMaxZoom: true,
      disableClusteringAtZoom: 4,
      iconCreateFunction(cluster) {
        const count = cluster.getChildCount();
        return L.divIcon({
          className: "vault-cluster-shell",
          html: `<div class="vault-cluster"><span>${count}</span></div>`,
          iconSize: [42, 42],
        });
      },
    });
    activeMap.addLayer(markerCluster);
  }
  const resetControl = L.control({ position: "topright" });
  resetControl.onAdd = function () {
    const button = L.DomUtil.create("button", "map-reset-view");
    button.type = "button";
    button.title = "Reset map view";
    button.setAttribute("aria-label", "Reset map view");
    button.textContent = "⌂";
    L.DomEvent.disableClickPropagation(button);
    button.addEventListener("click", () => activeMap.fitBounds(
      MAP_BOUNDS,
      { padding: [20, 20], animate: true },
    ));
    return button;
  };
  resetControl.addTo(activeMap);
  addBaseLayers(activeMap);
  window.setTimeout(() => { mapLoading.hidden = true; }, 900);
  createRegionLabelsLayer();
  try {
    regionLabelsEnabled = window.localStorage.getItem("gamingvault-region-labels") !== "0";
  } catch {
    regionLabelsEnabled = true;
  }
  if (regionLabelsEnabled) regionLabelsLayer.addTo(activeMap);
  const regionToggle = document.querySelector("#region-label-toggle");
  if (regionToggle) regionToggle.setAttribute("aria-checked", String(regionLabelsEnabled));
  activeMap.on("zoomend", updateRegionLabelScale);
  activeMap.on("zoomend", syncMapBaseLayer);
  window.requestAnimationFrame(updateRegionLabelScale);

  activeMap.fitBounds(MAP_BOUNDS, { padding: [20, 20], animate: false });
  syncMapBaseLayer();

  activeMap.on("click", (event) => {
    if (placeRegionTagMode) {
      L.popup({ className: "coordinate-popup", maxWidth: 290 })
        .setLatLng(event.latlng)
        .setContent(createRegionTagPopup(event.latlng))
        .openOn(activeMap);
      return;
    }
    if (addPinMode || event.originalEvent.shiftKey) {
      const x = Math.max(0, Math.min(MAP_WIDTH, Math.round(event.latlng.lng)));
      const y = Math.max(0, Math.min(MAP_HEIGHT, Math.round(MAP_HEIGHT - event.latlng.lat)));
      void copyText(`[${y}, ${x}]`, `Copied pin coordinates [${y}, ${x}]`, "Could not copy pin coordinates");
      L.popup({ className: "coordinate-popup", maxWidth: 290 })
        .setLatLng(event.latlng)
        .setContent(createCoordinatePopup(event.latlng))
        .openOn(activeMap);
      return;
    }
    if (activeTool === "note") {
      L.popup({ className: "coordinate-popup", maxWidth: 290 })
        .setLatLng(event.latlng)
        .setContent(createNotePopup(null, event.latlng))
        .openOn(activeMap);
      setMapToolStatus("Write your note and choose Place note.");
      return;
    }
    if (activeTool === "custom-marker") {
      placeCustomMarker(event.latlng);
      return;
    }
    if (!event.originalEvent.shiftKey) return;
    L.popup({ className: "coordinate-popup", maxWidth: 290 })
      .setLatLng(event.latlng)
      .setContent(createCoordinatePopup(event.latlng))
      .openOn(activeMap);
  });
  activeMap.on("popupclose", () => {
    if (activeTool !== "note") return;
    activeTool = "";
    setMapToolStatus("");
    document.querySelector("#add-note-button").setAttribute("aria-pressed", "false");
  });
}

async function startMap() {
  readFoundLocations();
  await initializeMap();
  if (!activeMap) return;

  try {
    const loadedLocations = validateLocations(await loadLocations());
    locations.push(...loadedLocations);
    loadSavedMapData();
  } catch (error) {
    mapLoading.hidden = true;
    mapError.hidden = false;
    mapError.textContent = `Unable to load map locations: ${error.message}`;
    return;
  }

  locations.forEach(createMapMarker);
  notes.forEach(createNoteMarker);
  createCategoryFilters(locations);
  renderNotesPanel();
  renderCustomMarkers();
  renderGroupsPanel();
  updateProgress();
  applyFilters();

  const sharedPin = new URLSearchParams(window.location.search).get("pin");
  if (sharedPin && markersById.has(sharedPin)) {
    const location = locations.find((item) => item.id === sharedPin);
    const marker = markersById.get(sharedPin);
    activeMap.setView([MAP_HEIGHT - location.y, location.x], Math.min(activeMap.getMaxZoom(), activeMap.getZoom() + 0.5));
    marker.openPopup();
  } else if (sharedPin) {
    showSidebarMessage(`No map pin exists with id "${sharedPin}".`);
  }
}

sidebarToggle.addEventListener("click", () => {
  const drawer = document.querySelector("#vault-drawer");
  const backdrop = document.querySelector("#vault-drawer-backdrop");
  const isOpening = !drawer.classList.contains("is-open");
  drawer.classList.toggle("is-open", isOpening);
  drawer.setAttribute("aria-hidden", String(!isOpening));
  backdrop.hidden = !isOpening;
  sidebarToggle.setAttribute("aria-expanded", String(isOpening));
});
document.querySelector("#sidebar-close").addEventListener("click", () => setSidebarClosed(true));
document.querySelectorAll(".sidebar-tab").forEach((tab) => {
  tab.addEventListener("click", () => setSidebarPanel(tab.dataset.panel));
});
document.querySelector("#add-note-button").addEventListener("click", () => {
  if (activeTool === "note") {
    activeTool = "";
    setMapToolStatus("");
    document.querySelector("#add-note-button").setAttribute("aria-pressed", "false");
    activeMap.closePopup();
    return;
  }
  activeTool = "note";
  setMapToolStatus("Click the map where you want to add a note.");
  document.querySelector("#add-note-button").setAttribute("aria-pressed", "true");
});
document.querySelector("#toggle-notes-button").addEventListener("click", () => {
  notesVisible = !notesVisible;
  noteMarkersById.forEach((marker) => {
    if (notesVisible) marker.addTo(activeMap);
    else activeMap.removeLayer(marker);
  });
  renderNotesPanel();
});
document.querySelector("#custom-marker-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const submitButton = document.querySelector("#custom-marker-submit");
  if (activeTool === "custom-marker") {
    activeTool = "";
    pendingCustomMarker = null;
    submitButton.textContent = "Choose map location";
    setMapToolStatus("");
    return;
  }
  pendingCustomMarker = {
    title: document.querySelector("#custom-marker-title").value.trim(),
    category: document.querySelector("#custom-marker-category").value,
    description: document.querySelector("#custom-marker-description").value.trim(),
  };
  activeTool = "custom-marker";
  submitButton.textContent = "Cancel placement";
  setMapToolStatus("Click the map to place your custom marker.");
});
document.querySelector("#group-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.querySelector("#group-name").value.trim();
  const markerIds = [...document.querySelectorAll("#group-marker-options input:checked")].map((checkbox) => checkbox.value);
  const status = document.querySelector("#group-status");
  if (!name) {
    status.textContent = "Enter a name for this group.";
    return;
  }
  if (!markerIds.length) {
    status.textContent = "Choose at least one map pin.";
    return;
  }
  groups.push({ id: createId("group"), name, markerIds });
  persistStoredArray(GROUPS_STORAGE_KEY, groups, "groups");
  event.currentTarget.reset();
  status.textContent = "Group created and saved on this device.";
  renderGroupsPanel();
});
document.querySelector("#show-all").addEventListener("click", () => {
  activeGroupId = null;
  CATEGORIES.forEach((category) => categoryVisibility.set(category.name, true));
  categoryList.querySelectorAll(".category-item").forEach((button) => {
    button.setAttribute("aria-pressed", "true");
    button.classList.remove("is-hidden");
  });
  categoryList.querySelectorAll(".group-show-toggle").forEach((button) => {
    button.textContent = "HIDE";
  });
  renderGroupsPanel();
  applyFilters();
});
document.querySelector("#hide-all").addEventListener("click", () => {
  CATEGORIES.forEach((category) => categoryVisibility.set(category.name, false));
  categoryList.querySelectorAll(".category-item").forEach((button) => {
    button.setAttribute("aria-pressed", "false");
    button.classList.add("is-hidden");
  });
  categoryList.querySelectorAll(".group-show-toggle").forEach((button) => {
    button.textContent = "SHOW";
  });
  applyFilters();
});
markerSearch.addEventListener("input", applyFilters);
clearSearchButton.addEventListener("click", () => {
  markerSearch.value = "";
  applyFilters();
  markerSearch.focus();
});

document.querySelector("#quick-filters-toggle").addEventListener("click", (event) => {
  const body = document.querySelector("#quick-filters-body");
  const expanded = event.currentTarget.getAttribute("aria-expanded") === "true";
  event.currentTarget.setAttribute("aria-expanded", String(!expanded));
  body.hidden = expanded;
});
document.querySelectorAll("[data-quick-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    quickFilter = button.dataset.quickFilter === "clear" ? "" : button.dataset.quickFilter;
    applyFilters();
    showSidebarMessage(quickFilter ? `Showing ${quickFilter} markers.` : "Quick filter cleared.");
  });
});
document.querySelector("#create-filter-button").addEventListener("click", () => {
  setSidebarPanel("groups-panel");
  showSidebarMessage("Build a new marker group below.");
});

document.querySelector("#add-pin-mode").addEventListener("click", (event) => {
  addPinMode = !addPinMode;
  event.currentTarget.setAttribute("aria-pressed", String(addPinMode));
  event.currentTarget.textContent = addPinMode ? "Pin Mode Active" : "＋ Add Pin Mode";
  setMapToolStatus(addPinMode ? "Click the map to copy exact [y, x] marker coordinates." : "");
  showMapToast(addPinMode ? "Add Pin Mode enabled" : "Add Pin Mode disabled");
});

document.querySelector("#region-label-toggle").addEventListener("click", (event) => {
  const isEnabled = event.currentTarget.getAttribute("aria-checked") !== "true";
  setRegionLabelsEnabled(isEnabled);
});

document.querySelector("#place-region-tag").addEventListener("click", (event) => {
  placeRegionTagMode = !placeRegionTagMode;
  event.currentTarget.setAttribute("aria-pressed", String(placeRegionTagMode));
  event.currentTarget.textContent = placeRegionTagMode ? "Click the Map..." : "＋ Place Region Tag";
  setMapToolStatus(placeRegionTagMode ? "Click a location to name and save a region tag." : "");
  showMapToast(placeRegionTagMode ? "Region tag placement enabled" : "Region tag placement disabled");
});

document.querySelector("#export-region-tags").addEventListener("click", () => {
  const tags = readCustomRegionTags();
  const blob = new Blob([JSON.stringify(tags, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "region-tags.json";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showMapToast(`Exported ${tags.length} region tag${tags.length === 1 ? "" : "s"}`);
});

const progressDrawer = document.querySelector(".map-progress-drawer");
document.querySelector(".progress-drawer-title button")?.addEventListener("click", () => {
  if (progressDrawer) progressDrawer.classList.add("is-collapsed");
});
document.querySelector(".progress-drawer-toggle")?.addEventListener("click", () => {
  if (progressDrawer) progressDrawer.classList.toggle("is-collapsed");
});

const vaultDrawer = document.querySelector("#vault-drawer");
const vaultDrawerBackdrop = document.querySelector("#vault-drawer-backdrop");

function closeVaultDrawer() {
  vaultDrawer.classList.remove("is-open");
  vaultDrawer.setAttribute("aria-hidden", "true");
  vaultDrawerBackdrop.hidden = true;
  sidebarToggle.setAttribute("aria-expanded", "false");
}

document.querySelector("#vault-drawer-close")?.addEventListener("click", closeVaultDrawer);
vaultDrawerBackdrop?.addEventListener("click", closeVaultDrawer);
vaultDrawer?.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeVaultDrawer));

const mapSearchToggle = document.querySelector(".map-search-toggle");
const mapSearchOverlay = document.querySelector("#vault-search-overlay");
mapSearchToggle?.addEventListener("click", () => {
  const isOpening = mapSearchOverlay.hidden;
  mapSearchOverlay.hidden = !isOpening;
  mapSearchToggle.setAttribute("aria-expanded", String(isOpening));
  if (isOpening) mapSearchOverlay.querySelector("input").focus();
});
document.querySelector("#map-search-close")?.addEventListener("click", () => {
  mapSearchOverlay.hidden = true;
  mapSearchToggle.setAttribute("aria-expanded", "false");
  mapSearchToggle.focus();
});

const mapMore = document.querySelector(".map-nav-more");
const mapMoreToggle = mapMore?.querySelector("button");
mapMoreToggle?.addEventListener("click", (event) => {
  event.stopPropagation();
  const isOpen = mapMore.classList.toggle("is-open");
  mapMoreToggle.setAttribute("aria-expanded", String(isOpen));
});
document.addEventListener("click", (event) => {
  if (mapMore && !mapMore.contains(event.target)) {
    mapMore.classList.remove("is-open");
    mapMoreToggle?.setAttribute("aria-expanded", "false");
  }
});

let wasMobile = window.matchMedia("(max-width: 760px)").matches;
if (!wasMobile) setSidebarClosed(false);
else updateSidebarToggle();
window.addEventListener("resize", () => {
  const isMobile = window.matchMedia("(max-width: 760px)").matches;
  if (isMobile !== wasMobile) setSidebarClosed(isMobile);
  wasMobile = isMobile;
  if (activeMap) activeMap.invalidateSize({ pan: false });
});

void startMap();
