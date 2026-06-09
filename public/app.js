"use strict";

const locateBtn = document.getElementById("locateBtn");
const placeForm = document.getElementById("placeForm");
const placeInput = document.getElementById("place");
const filterInput = document.getElementById("filter");
const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");

let allStations = []; // raw stations from the API
let sorted = []; // stations with distance, sorted nearest-first
let userPos = null; // { lat, lon }

const MAX_RESULTS = 100;

/**
 * Great-circle distance between two lat/lon points, in miles.
 */
function haversineMiles(lat1, lon1, lat2, lon2) {
  const R = 3958.8; // Earth radius in miles
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", isError);
}

/**
 * Load station data from the backend.
 */
async function loadStations() {
  if (allStations.length) return;
  setStatus("Loading station data…");
  const res = await fetch("/stations");
  if (!res.ok) throw new Error(`Server returned ${res.status}`);
  const data = await res.json();
  allStations = data.stations || [];
  setStatus(`Loaded ${allStations.length} stations.`);
}

/**
 * Compute distances from the user and sort nearest-first.
 */
function computeSorted() {
  sorted = allStations
    .map((s) => ({
      ...s,
      distance: haversineMiles(userPos.lat, userPos.lon, s.lat, s.lon),
    }))
    .sort((a, b) => a.distance - b.distance);
}

/**
 * Render the current list, applying the text filter.
 */
function render() {
  const q = filterInput.value.trim().toLowerCase();
  const list = sorted.filter((s) => {
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
    );
  });

  resultsEl.innerHTML = "";

  if (!userPos) return;

  if (list.length === 0) {
    setStatus("No stations match your filter.");
    return;
  }

  setStatus(
    `Showing ${Math.min(list.length, MAX_RESULTS)} of ${list.length} matching stations, nearest first.`
  );

  const fragment = document.createDocumentFragment();
  for (const s of list.slice(0, MAX_RESULTS)) {
    const a = document.createElement("a");
    a.className = "station";
    a.href = `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lon}`;
    a.target = "_blank";
    a.rel = "noopener";

    const info = document.createElement("div");
    info.className = "station-info";

    const h3 = document.createElement("h3");
    h3.textContent = s.name;
    info.appendChild(h3);

    if (s.description) {
      const p = document.createElement("p");
      p.textContent = s.description;
      info.appendChild(p);
    }

    const dist = document.createElement("div");
    dist.className = "station-distance";
    dist.innerHTML = `${s.distance.toFixed(1)} mi<small>open in maps</small>`;

    a.appendChild(info);
    a.appendChild(dist);
    fragment.appendChild(a);
  }
  resultsEl.appendChild(fragment);
}

/**
 * Shared path: set the origin point, then load + sort + render.
 */
async function useLocation(lat, lon, label) {
  userPos = { lat, lon };
  try {
    await loadStations();
    computeSorted();
    render();
    if (label) setStatus(`Nearest stations to ${label}.`);
  } catch (err) {
    setStatus(`Error: ${err.message}`, true);
  }
}

/**
 * Geolocate the user via the browser, then hand off to useLocation.
 */
function locate() {
  if (!("geolocation" in navigator)) {
    setStatus("Geolocation isn't supported here — type a city or ZIP instead.", true);
    return;
  }

  locateBtn.disabled = true;
  setStatus("Requesting your location…");

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      await useLocation(pos.coords.latitude, pos.coords.longitude);
      locateBtn.disabled = false;
    },
    (err) => {
      setStatus(
        `Couldn't get your location (${err.message}). Try typing a city or ZIP above.`,
        true
      );
      locateBtn.disabled = false;
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
  );
}

/**
 * Geocode a typed city/ZIP via the backend, then hand off to useLocation.
 */
async function searchPlace(e) {
  e.preventDefault();
  const q = placeInput.value.trim();
  if (!q) return;

  setStatus(`Looking up "${q}"…`);
  try {
    const res = await fetch(`/geocode?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
    await useLocation(data.lat, data.lon, data.label.split(",").slice(0, 2).join(","));
  } catch (err) {
    setStatus(`${err.message}`, true);
  }
}

locateBtn.addEventListener("click", locate);
placeForm.addEventListener("submit", searchPlace);
filterInput.addEventListener("input", () => {
  if (userPos) render();
});
