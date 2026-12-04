// REST Countries (v3.1) was shut down and its replacement needs an API key,
// so we use countries.dev: same data, free, no key, CORS-enabled.
const COUNTRY_API = "https://countries.dev/name/";
const GEO_API = "https://geocoding-api.open-meteo.com/v1/search";
const WEATHER_API = "https://api.open-meteo.com/v1/forecast";

const form = document.getElementById("searchForm");
const input = document.getElementById("searchInput");
const grid = document.getElementById("grid");
const statusEl = document.getElementById("status");
const modal = document.getElementById("modal");
const modalBody = document.getElementById("modalBody");

let countries = [];

document.getElementById("year").textContent = new Date().getFullYear();

// WMO weather codes -> [emoji, description]
const WMO = {
  0: ["☀️", "Clear sky"], 1: ["🌤️", "Mainly clear"], 2: ["⛅", "Partly cloudy"], 3: ["☁️", "Overcast"],
  45: ["🌫️", "Fog"], 48: ["🌫️", "Rime fog"],
  51: ["🌦️", "Light drizzle"], 53: ["🌦️", "Drizzle"], 55: ["🌧️", "Heavy drizzle"],
  61: ["🌧️", "Light rain"], 63: ["🌧️", "Rain"], 65: ["🌧️", "Heavy rain"],
  71: ["🌨️", "Light snow"], 73: ["🌨️", "Snow"], 75: ["❄️", "Heavy snow"],
  80: ["🌦️", "Rain showers"], 81: ["🌧️", "Heavy showers"], 82: ["⛈️", "Violent showers"],
  95: ["⛈️", "Thunderstorm"], 96: ["⛈️", "Thunderstorm + hail"], 99: ["⛈️", "Severe thunderstorm"],
};
const theme = (c) => c === 0 || c === 1 ? "sunny" : c <= 3 ? "cloudy" : c <= 48 ? "fog" : c <= 82 ? "rain" : c >= 95 ? "storm" : "cloudy";
const wmo = (c) => WMO[c] || ["🌡️", "Unknown"];
const fmt = (n) => Number(n).toLocaleString("en-US");

function showStatus(html, isError = false) {
  statusEl.className = "status" + (isError ? " error" : "");
  statusEl.innerHTML = html;
}

// Map countries.dev fields to the shape the UI uses
function normalize(c) {
  const official = c.name;
  const common = (c.altSpellings && c.altSpellings.find(a => a.length > 3)) || c.name;
  return {
    name: { common: c.name.length > 28 && common !== c.name ? common : c.name, official },
    flag: c.flag,
    flags: c.flags || {},
    capital: c.capital ? [c.capital] : null,
    population: c.population || 0,
    region: c.region || "—",
    subregion: c.subregion,
    area: c.area,
    currencies: c.currencies ? Object.fromEntries(c.currencies.map(x => [x.code, x])) : null,
    languages: c.languages ? Object.fromEntries(c.languages.map(x => [x.iso639_2 || x.name, x.name])) : null,
    latlng: c.latlng,
  };
}

async function searchCountry(query) {
  query = query.trim();
  if (!query) return;
  grid.innerHTML = "";
  showStatus('<div class="spinner"></div>Searching…');
  grid.innerHTML = Array.from({ length: 3 }, () => '<div class="card skeleton"><div class="flag"></div><div class="card-body"><i></i><i></i><i></i><i></i></div></div>').join("");
  try {
    const res = await fetch(COUNTRY_API + encodeURIComponent(query));
    if (!res.ok) throw new Error("not-found");
    countries = (await res.json()).map(normalize);
    countries.sort((a, b) => b.population - a.population);
    showStatus(`Found <b>${countries.length}</b> result${countries.length > 1 ? "s" : ""} for “${query}”`);
    renderCountries();
    animateCounts();
  } catch (e) {
    countries = [];
    showStatus(`<div class="empty">🧭</div>No country found for “${query}”.<br><small>Check the spelling or try another name.</small>`, true);
  }
}

function renderCountries() {
  grid.innerHTML = countries.map((c, i) => {
    const capital = c.capital ? c.capital.join(", ") : "—";
    const currency = c.currencies ? Object.values(c.currencies).map(x => x.name).join(", ") : "—";
    const lang = c.languages ? Object.values(c.languages).slice(0, 3).join(", ") : "—";
    return `
      <article class="card" style="animation-delay:${i * 60}ms">
        <div class="flag-wrap">
          <img class="flag" src="${c.flags.svg || c.flags.png}" alt="Flag of ${c.name.common}" loading="lazy" />
          <span class="badge">${c.region}</span>
        </div>
        <div class="card-body">
          <h3>${c.name.common} ${c.flag || ""}</h3>
          <div class="official">${c.name.official}</div>
          <ul class="facts">
            <li><span><em>🏛️</em>Capital</span><span>${capital}</span></li>
            <li><span><em>👥</em>Population</span><span class="count" data-n="${c.population}">${fmt(c.population)}</span></li>
            <li><span><em>🧭</em>Region</span><span>${c.region}${c.subregion ? " · " + c.subregion : ""}</span></li>
            <li><span><em>📐</em>Area</span><span>${c.area ? fmt(c.area) + " km²" : "—"}</span></li>
            <li><span><em>💰</em>Currency</span><span>${currency}</span></li>
            <li><span><em>🗣️</em>Languages</span><span>${lang}</span></li>
          </ul>
          <button class="btn" data-i="${i}">More details · Weather</button>
        </div>
      </article>`;
  }).join("");
}

async function openWeather(i) {
  const c = countries[i];
  const capital = c.capital ? c.capital[0] : c.name.common;
  let [lat, lon] = c.latlng || [];

  modal.classList.add("open");
  document.getElementById("modalClose").focus();
  document.body.style.overflow = "hidden";
  modalBody.innerHTML = `<div class="status"><div class="spinner"></div>Loading weather for ${capital}…</div>`;

  try {
    // Prefer the capital city's coordinates, fall back to the country centre
    if (c.capital) {
      try {
        const g = await (await fetch(`${GEO_API}?name=${encodeURIComponent(capital)}&count=5`)).json();
        const hit = (g.results || []).find(r => r.feature_code === "PPLC") || (g.results || [])[0];
        if (hit) { lat = hit.latitude; lon = hit.longitude; }
      } catch (_) {}
    }
    if (lat == null) throw new Error();
    const url = `${WEATHER_API}?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,surface_pressure,precipitation` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max` +
      `&timezone=auto&forecast_days=6`;
    const res = await fetch(url);
    if (!res.ok) throw new Error();
    const w = await res.json();
    const cur = w.current, d = w.daily;
    const [icon, desc] = wmo(cur.weather_code);
    const time = (iso) => iso.split("T")[1];

    const lo = Math.min(...d.temperature_2m_min), hi = Math.max(...d.temperature_2m_max), span = Math.max(hi - lo, 1);
    const days = d.time.slice(1).map((t, k) => {
      const dt = new Date(t + "T00:00");
      const a = ((d.temperature_2m_min[k + 1] - lo) / span) * 100, b = ((d.temperature_2m_max[k + 1] - lo) / span) * 100;
      return `<div class="day" style="--d:${k * 80}ms">
        <div>${dt.toLocaleDateString("en-US", { weekday: "short" })}</div>
        <div class="e">${wmo(d.weather_code[k + 1])[0]}</div>
        <div class="hi">${Math.round(d.temperature_2m_max[k + 1])}°</div>
        <div class="lo">${Math.round(d.temperature_2m_min[k + 1])}°</div>
        <div class="range"><i style="bottom:${a}%;height:${Math.max(b - a, 8)}%"></i></div>
      </div>`;
    }).join("");

    modalBody.innerHTML = `
      <div class="w-head">
        <img src="${c.flags.svg}" alt="" />
        <div><h2>${capital}, ${c.name.common}</h2><p>Current weather · local time zone ${w.timezone_abbreviation}</p></div>
      </div>
      <div class="w-main ${theme(cur.weather_code)}">
        <div><div class="temp">${Math.round(cur.temperature_2m)}°C</div><div class="desc">${desc} · feels like ${Math.round(cur.apparent_temperature)}°C</div></div>
        <div class="icon">${icon}</div>
      </div>
      <div class="w-stats">
        <div class="stat" style="--d:${0}ms"><small>💧 Humidity</small><b>${cur.relative_humidity_2m}%</b></div>
        <div class="stat" style="--d:${0}ms"><small>💨 Wind</small><b>${cur.wind_speed_10m} km/h</b></div>
        <div class="stat" style="--d:${0}ms"><small>🧭 Pressure</small><b>${Math.round(cur.surface_pressure)} hPa</b></div>
        <div class="stat" style="--d:${0}ms"><small>🌧️ Precipitation</small><b>${cur.precipitation} mm</b></div>
        <div class="stat" style="--d:${0}ms"><small>🌅 Sunrise</small><b>${time(d.sunrise[0])}</b></div>
        <div class="stat" style="--d:${0}ms"><small>🌇 Sunset</small><b>${time(d.sunset[0])}</b></div>
        <div class="stat" style="--d:${0}ms"><small>🕶️ UV index (max)</small><b>${d.uv_index_max[0]}</b></div>
        <div class="stat" style="--d:${0}ms"><small>🌡️ Today H / L</small><b>${Math.round(d.temperature_2m_max[0])}° / ${Math.round(d.temperature_2m_min[0])}°</b></div>
      </div>
      <h4>5-day forecast</h4>
      <div class="forecast">${days}</div>`;
    modalBody.querySelectorAll(".stat").forEach((el, i) => el.style.setProperty("--d", i * 50 + "ms"));
  } catch (e) {
    modalBody.innerHTML = `<div class="status error">Could not load weather data. Please try again.</div>`;
  }
}

// Events
form.addEventListener("submit", (e) => { e.preventDefault(); searchCountry(input.value); });
grid.addEventListener("click", (e) => {
  const btn = e.target.closest(".btn");
  if (btn) openWeather(+btn.dataset.i);
});
document.querySelectorAll("[data-q]").forEach((el) =>
  el.addEventListener("click", (e) => {
    e.preventDefault();
    input.value = el.dataset.q;
    searchCountry(el.dataset.q);
    document.getElementById("navLinks").classList.remove("open");
    if (el.closest(".nav-links")) window.scrollTo({ top: 0, behavior: "smooth" });
  })
);
const closeModal = () => { modal.classList.remove("open"); document.body.style.overflow = ""; };
document.getElementById("modalClose").onclick = closeModal;
modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
document.getElementById("burger").onclick = () => document.getElementById("navLinks").classList.toggle("open");
document.querySelectorAll(".nav-links a").forEach((a) => a.addEventListener("click", () => document.getElementById("navLinks").classList.remove("open")));

// Initial load
searchCountry("bangladesh");

// Step 2: navbar scroll state + active link
const navbar = document.querySelector(".navbar");
const sections = ["results", "about", "footer"].map((id) => document.getElementById(id));
const navAs = document.querySelectorAll(".nav-links a");
window.addEventListener("scroll", () => {
  navbar.classList.toggle("scrolled", window.scrollY > 10);
  let idx = 0;
  sections.forEach((s, i) => { if (s && s.getBoundingClientRect().top < window.innerHeight * 0.45) idx = i + 1; });
  navAs.forEach((a, i) => a.classList.toggle("active", i === idx));
}, { passive: true });

// Step 3: typing placeholder
(function () {
  const names = ["Japan", "Brazil", "Canada", "Egypt", "Germany", "Australia", "Bangladesh"];
  let n = 0, ch = 0, del = false;
  (function tick() {
    if (document.activeElement !== input && !input.value) {
      const w = names[n];
      input.placeholder = "Try: " + w.slice(0, ch) + (ch % 2 ? "▏" : "");
      if (!del && ++ch > w.length) { del = true; return setTimeout(tick, 1100); }
      if (del && --ch < 0) { del = false; ch = 0; n = (n + 1) % names.length; }
    }
    setTimeout(tick, del ? 45 : 90);
  })();
})();

// Step 5: count-up numbers + 3D tilt
function animateCounts() {
  document.querySelectorAll(".count").forEach((el) => {
    const end = +el.dataset.n, t0 = performance.now(), dur = 1100;
    (function step(t) {
      const p = Math.min((t - t0) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(Math.round(end * e));
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  });
}
if (matchMedia("(hover: hover)").matches) {
  grid.addEventListener("mousemove", (e) => {
    const card = e.target.closest(".card:not(.skeleton)");
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(900px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg) translateY(-6px)`;
  });
  grid.addEventListener("mouseout", (e) => {
    const card = e.target.closest(".card");
    if (card && !card.contains(e.relatedTarget)) card.style.transform = "";
  });
}

// Step 8: scroll reveal + back to top
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.15 });
document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
const toTop = document.getElementById("toTop");
window.addEventListener("scroll", () => toTop.classList.toggle("show", window.scrollY > 500), { passive: true });
toTop.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });

// Step 9: dark mode
(function () {
  const btn = document.getElementById("themeBtn");
  const apply = (t) => { document.documentElement.dataset.theme = t; btn.textContent = t === "dark" ? "☀️" : "🌙"; };
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch (_) {}
  apply(saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  btn.onclick = () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    apply(t);
    try { localStorage.setItem("theme", t); } catch (_) {}
  };
})();
