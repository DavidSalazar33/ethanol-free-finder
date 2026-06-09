import express from "express";
import JSZip from "jszip";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = process.env.PORT || 3000;

const KMZ_URL = "https://www.pure-gas.org/temp/pure-gas.kmz";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// In-memory cache
let cache = {
  stations: null,
  fetchedAt: 0,
};

// Serve the static frontend
app.use(express.static(join(__dirname, "public")));

/**
 * Strip CDATA wrappers and collapse whitespace from a KML text node.
 */
function cleanText(raw) {
  if (!raw) return "";
  return raw
    .replace(/<!\[CDATA\[/g, "")
    .replace(/\]\]>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse a KML document string into an array of station objects.
 * Each <Placemark> has a <name>, optional <description>, and a
 * <Point><coordinates>lon,lat[,alt]</coordinates>.
 */
function parsePlacemarks(kml) {
  const stations = [];
  const placemarkRe = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/g;
  let match;

  while ((match = placemarkRe.exec(kml)) !== null) {
    const block = match[1];

    const nameMatch = block.match(/<name>([\s\S]*?)<\/name>/);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/);
    const coordMatch = block.match(/<coordinates>([\s\S]*?)<\/coordinates>/);

    if (!coordMatch) continue;

    const coordText = cleanText(coordMatch[1]);
    const parts = coordText.split(",").map((p) => parseFloat(p.trim()));
    const lon = parts[0];
    const lat = parts[1];

    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;

    stations.push({
      name: cleanText(nameMatch ? nameMatch[1] : "Unknown station"),
      description: cleanText(descMatch ? descMatch[1] : ""),
      lat,
      lon,
    });
  }

  return stations;
}

/**
 * Download the KMZ, unzip it, find the KML entry, and parse placemarks.
 */
async function fetchStations() {
  const res = await fetch(KMZ_URL, {
    headers: { "User-Agent": "ethanol-free-finder/1.0" },
  });
  if (!res.ok) {
    throw new Error(`Failed to download KMZ: ${res.status} ${res.statusText}`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  const zip = await JSZip.loadAsync(buf);

  // A KMZ is a zip; the map data is in a .kml entry (usually doc.kml).
  const kmlEntryName = Object.keys(zip.files).find((n) =>
    n.toLowerCase().endsWith(".kml")
  );
  if (!kmlEntryName) {
    throw new Error("No .kml file found inside the KMZ archive");
  }

  const kml = await zip.files[kmlEntryName].async("string");
  const stations = parsePlacemarks(kml);

  if (stations.length === 0) {
    throw new Error("Parsed 0 stations — KML format may have changed");
  }

  return stations;
}

/**
 * Return cached stations, refreshing if the cache is empty or stale.
 */
async function getStations() {
  const age = Date.now() - cache.fetchedAt;
  if (cache.stations && age < CACHE_TTL_MS) {
    return { stations: cache.stations, cached: true, age };
  }

  const stations = await fetchStations();
  cache = { stations, fetchedAt: Date.now() };
  return { stations, cached: false, age: 0 };
}

app.get("/stations", async (req, res) => {
  try {
    const { stations, cached, age } = await getStations();
    res.set("Cache-Control", "public, max-age=3600");
    res.json({
      count: stations.length,
      cached,
      ageSeconds: Math.round(age / 1000),
      source: "pure-gas.org (CC)",
      stations,
    });
  } catch (err) {
    console.error("Error serving /stations:", err);
    // If we have any stale cache, serve it rather than failing outright.
    if (cache.stations) {
      res.set("X-Served-Stale", "true");
      res.json({
        count: cache.stations.length,
        cached: true,
        stale: true,
        source: "pure-gas.org (CC)",
        stations: cache.stations,
      });
      return;
    }
    res.status(502).json({ error: err.message });
  }
});

/**
 * Geocode a free-text place (city or ZIP) into coordinates.
 * Proxies OpenStreetMap's Nominatim server-side so the browser
 * isn't blocked by CORS and we can send a proper User-Agent.
 */
app.get("/geocode", async (req, res) => {
  const q = (req.query.q || "").trim();
  if (!q) {
    res.status(400).json({ error: "Missing query (?q=)" });
    return;
  }
  try {
    const url =
      "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1" +
      "&countrycodes=us,ca&q=" +
      encodeURIComponent(q);
    const r = await fetch(url, {
      headers: { "User-Agent": "ethanol-free-finder/1.0 (local app)" },
    });
    if (!r.ok) throw new Error(`Geocoder returned ${r.status}`);
    const data = await r.json();
    if (!Array.isArray(data) || data.length === 0) {
      res.status(404).json({ error: `Could not find "${q}"` });
      return;
    }
    const hit = data[0];
    res.json({
      lat: parseFloat(hit.lat),
      lon: parseFloat(hit.lon),
      label: hit.display_name,
    });
  } catch (err) {
    console.error("Error serving /geocode:", err);
    res.status(502).json({ error: err.message });
  }
});

app.get("/health", (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Ethanol-free finder running at http://localhost:${PORT}`);
});
