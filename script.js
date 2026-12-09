/* ==========================================================================
   SkyWatch — Atmospheric Weather Intelligence Dashboard (Case Study No. 24)
   Pure Vanilla ES6+ Unidirectional State Architecture
   ========================================================================== */

'use strict';

/* ==========================================================================
   1. STATE & CONSTANTS
   ========================================================================== */

const prefersReducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const desktopPointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

const state = {
  weatherRecords: Object.freeze([]),
  searchQuery: '',
  activeCondition: 'All',
  sortMode: 'temp-desc',
  selectedCityId: null,
  fahrenheitCityIds: new Set(),
  comparedCityIds: [],
  fxEnabled: !prefersReducedMotionQuery.matches,
  audioEnabled: false,
  activeLiveCityKey: 'mumbai',
  hasInitialCardsRendered: false
};

const MAX_COMPARE_CITIES = 3;
const HOURLY_LABELS = Object.freeze(['06:00', '09:00', '12:00', '15:00', '18:00', '21:00', '00:00', '03:00']);

const LIVE_CITIES = Object.freeze({
  mumbai: { name: 'Mumbai', lat: 19.076, lon: 72.8777 },
  delhi: { name: 'Delhi', lat: 28.6139, lon: 77.209 },
  london: { name: 'London', lat: 51.5072, lon: -0.1276 }
});

const AURA_THEMES = Object.freeze({
  default: { primary: '#1e40af', secondary: '#0e7490' },
  cold: { primary: '#0284c7', secondary: '#22d3ee' },
  cool: { primary: '#1d4ed8', secondary: '#14b8a6' },
  mild: { primary: '#059669', secondary: '#2dd4bf' },
  warm: { primary: '#d97706', secondary: '#f59e0b' },
  hot: { primary: '#e11d48', secondary: '#f97316' }
});

const DOM = {
  canvas: document.getElementById('weather-canvas'),
  hudClock: document.getElementById('hud-clock'),
  toggleFxBtn: document.getElementById('toggle-fx-btn'),
  fxStateLabel: document.getElementById('fx-state-label'),
  toggleAudioBtn: document.getElementById('toggle-audio-btn'),
  audioStateLabel: document.getElementById('audio-state-label'),
  liveBeacon: document.getElementById('live-beacon'),
  liveStatusTag: document.getElementById('live-status-tag'),
  liveReadout: document.getElementById('live-telemetry-readout'),
  liveRefreshBtn: document.getElementById('live-refresh-btn'),
  liveCitySwitcher: document.querySelector('.live-city-switcher'),
  kpiActiveCities: document.getElementById('kpi-active-cities'),
  kpiActiveSub: document.getElementById('kpi-active-sub'),
  kpiHottest: document.getElementById('kpi-hottest'),
  kpiHottestCity: document.getElementById('kpi-hottest-city'),
  kpiCoolest: document.getElementById('kpi-coolest'),
  kpiCoolestCity: document.getElementById('kpi-coolest-city'),
  kpiMeanTemp: document.getElementById('kpi-mean-temp'),
  kpiFahrenheitCount: document.getElementById('kpi-fahrenheit-count'),
  resetUnitsBtn: document.getElementById('reset-units-btn'),
  searchInput: document.getElementById('search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  sortSelect: document.getElementById('sort-select'),
  quickSortPills: document.querySelector('.quick-sort-pills'),
  conditionFilters: document.getElementById('condition-filters'),
  cityDetails: document.getElementById('city-details'),
  comparisonDock: document.getElementById('comparison-dock'),
  cardsStatusCaption: document.getElementById('cards-status-caption'),
  cardsContainer: document.getElementById('weather-cards-container')
};

let svgUidCounter = 0;
function nextSvgUid(prefix = 'sw') {
  svgUidCounter += 1;
  return `${prefix}-${svgUidCounter}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightSearchMatch(text, query) {
  const raw = String(text);
  const trimmed = query.trim();
  if (!trimmed) return escapeHtml(raw);

  const regex = new RegExp(escapeRegExp(trimmed), 'gi');
  let result = '';
  let lastIndex = 0;
  let match = regex.exec(raw);

  while (match !== null) {
    result += escapeHtml(raw.slice(lastIndex, match.index));
    result += `<mark class="search-hit">${escapeHtml(match[0])}</mark>`;
    lastIndex = regex.lastIndex;
    if (match[0].length === 0) break;
    match = regex.exec(raw);
  }

  result += escapeHtml(raw.slice(lastIndex));
  return result;
}

function getThermalTier(celsius) {
  if (celsius < 10) return { className: 'temp-cold', label: 'Cold', tierKey: 'cold', accent: '#67e8f9' };
  if (celsius <= 19) return { className: 'temp-cool', label: 'Cool', tierKey: 'cool', accent: '#38bdf8' };
  if (celsius <= 27) return { className: 'temp-mild', label: 'Mild', tierKey: 'mild', accent: '#34d399' };
  if (celsius <= 34) return { className: 'temp-warm', label: 'Warm', tierKey: 'warm', accent: '#fbbf24' };
  return { className: 'temp-hot', label: 'Hot', tierKey: 'hot', accent: '#fb7185' };
}

function getCommuteStatusClass(status) {
  if (status === 'Optimal') return 'status-optimal';
  if (status === 'Caution') return 'status-caution';
  return 'status-advisory';
}

/* ==========================================================================
   2. TASK 1: ASYNC FETCH & ERROR RESILIENCE
   ========================================================================== */

function renderLoadingSkeleton(count = 8) {
  const skeletons = Array.from({ length: count }, () => `
    <div class="skeleton-card" aria-hidden="true">
      <div class="skel-line w-55"></div>
      <div class="skel-line w-35"></div>
      <div class="skel-line w-45"></div>
      <div class="skel-line w-80"></div>
    </div>
  `).join('');

  DOM.cardsContainer.innerHTML = skeletons;
  DOM.cardsStatusCaption.textContent = 'Loading atmospheric telemetry...';
}

function renderErrorState(errorMessage) {
  DOM.cardsStatusCaption.textContent = 'Telemetry stream unavailable';
  DOM.cardsContainer.innerHTML = `
    <div class="state-panel glass-panel error-panel" role="alert">
      <svg viewBox="0 0 48 48" width="44" height="44" fill="none" aria-hidden="true">
        <circle cx="24" cy="24" r="20" stroke="#fb7185" stroke-width="2" stroke-opacity="0.6" />
        <path d="M24 14V26" stroke="#fda4af" stroke-width="2.6" stroke-linecap="round" />
        <circle cx="24" cy="33" r="1.8" fill="#fda4af" />
      </svg>
      <h3 class="state-panel-title">Weather Telemetry Feed Could Not Be Loaded</h3>
      <p class="state-panel-copy">
        SkyWatch could not fetch <code>./weather.json</code> (${escapeHtml(errorMessage)}).
        Ensure this project is served over HTTP such as <strong>VS Code Live Server</strong> rather than opened directly via <code>file://</code>.
      </p>
      <button type="button" id="retry-fetch-btn" class="state-action-btn">Retry Connection</button>
    </div>
  `;
}

function freezeRecords(rawData) {
  const frozenList = rawData.map((item) => {
    const hourly = Array.isArray(item.hourlyTemps) ? item.hourlyTemps : [];
    return Object.freeze({
      ...item,
      hourlyTemps: Object.freeze([...hourly])
    });
  });
  return Object.freeze(frozenList);
}

async function loadWeatherData() {
  renderLoadingSkeleton(8);

  try {
    const response = await fetch('./weather.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || 'Error'}`);
    }

    const payload = await response.json();
    if (!Array.isArray(payload) || payload.length === 0) {
      throw new Error('Invalid weather dataset structure');
    }

    state.weatherRecords = freezeRecords(payload);
    refreshDashboard();
  } catch (error) {
    state.weatherRecords = Object.freeze([]);
    renderKpiRibbon([]);
    renderCitySpotlight(null);
    renderErrorState(error instanceof Error ? error.message : 'Network error');
  }
}

/* ==========================================================================
   3. BONUS: OPEN-METEO REAL-TIME LIVE PULSE
   ========================================================================== */

function mapWmoWeatherCode(code) {
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rainy';
  if (code >= 71 && code <= 77) return 'Snowy';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code >= 85 && code <= 86) return 'Snow Showers';
  if (code >= 95 && code <= 99) return 'Thunderstorm';
  return 'Variable Sky';
}

async function fetchLivePulse(cityKey = state.activeLiveCityKey) {
  const target = LIVE_CITIES[cityKey] || LIVE_CITIES.mumbai;
  state.activeLiveCityKey = cityKey;

  DOM.liveCitySwitcher.querySelectorAll('.live-city-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.liveCity === cityKey);
  });

  DOM.liveRefreshBtn.classList.add('is-spinning');
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 6500);

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${target.lat}&longitude=${target.lon}` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code`;

    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }

    const data = await response.json();
    const current = data && data.current;
    if (!current || typeof current.temperature_2m !== 'number') {
      throw new Error('Malformed Open-Meteo payload');
    }

    const tempStr = `${current.temperature_2m.toFixed(1)} °C`;
    const humidityStr = `${Math.round(current.relative_humidity_2m)}%`;
    const windStr = `${Math.round(current.wind_speed_10m)} km/h`;
    const conditionStr = mapWmoWeatherCode(current.weather_code);
    const syncTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });

    DOM.liveBeacon.classList.remove('is-offline');
    DOM.liveStatusTag.classList.remove('is-offline');
    DOM.liveStatusTag.textContent = 'LIVE';

    DOM.liveReadout.innerHTML = `
      <span class="live-metric-chip"><strong>${escapeHtml(target.name)}</strong> <span class="live-temp-value">${escapeHtml(tempStr)}</span></span>
      <span class="live-metric-chip">${escapeHtml(conditionStr)}</span>
      <span class="live-metric-chip">Humidity <span class="tabular-nums">${escapeHtml(humidityStr)}</span></span>
      <span class="live-metric-chip">Wind <span class="tabular-nums">${escapeHtml(windStr)}</span></span>
      <span class="live-sync-time">Synced ${escapeHtml(syncTime)}</span>
    `;
  } catch (_err) {
    DOM.liveBeacon.classList.add('is-offline');
    DOM.liveStatusTag.classList.add('is-offline');
    DOM.liveStatusTag.textContent = 'OFFLINE';
    DOM.liveReadout.innerHTML = `
      <span class="live-offline-msg">Live Open-Meteo feed offline — running on local SkyWatch dataset</span>
    `;
  } finally {
    window.clearTimeout(timeoutId);
    DOM.liveRefreshBtn.classList.remove('is-spinning');
  }
}

/* ==========================================================================
   4. TASK 2: LIVE SEARCH & CONDITION FILTERING (.filter())
   ========================================================================== */

function getFilteredRecords() {
  const query = state.searchQuery.trim().toLowerCase();
  const condition = state.activeCondition;

  return state.weatherRecords.filter((record) => {
    const matchesCondition = condition === 'All' || record.condition === condition;
    if (!matchesCondition) return false;

    if (!query) return true;
    return (
      record.city.toLowerCase().includes(query) ||
      record.condition.toLowerCase().includes(query) ||
      record.country.toLowerCase().includes(query)
    );
  });
}

/* ==========================================================================
   5. TASK 3: IMMUTABLE MULTI-MODE SORTING (.sort())
   ========================================================================== */

function getSortedRecords(records, sortMode = state.sortMode) {
  const cloned = [...records];

  return cloned.sort((a, b) => {
    switch (sortMode) {
      case 'temp-desc':
        return b.temperature - a.temperature || a.city.localeCompare(b.city);
      case 'city-asc':
        return a.city.localeCompare(b.city);
      case 'temp-asc':
        return a.temperature - b.temperature || a.city.localeCompare(b.city);
      case 'humidity-desc':
        return b.humidity - a.humidity || b.temperature - a.temperature;
      case 'wind-desc':
        return b.windSpeed - a.windSpeed || b.temperature - a.temperature;
      default:
        return b.temperature - a.temperature;
    }
  });
}

/* ==========================================================================
   6. TASK 4: CLICK EVENT & SELECTED CITY COMMAND SPOTLIGHT
   ========================================================================== */

function applyAmbientAura(city) {
  const root = document.documentElement;
  if (!city) {
    root.style.setProperty('--aura-primary', AURA_THEMES.default.primary);
    root.style.setProperty('--aura-secondary', AURA_THEMES.default.secondary);
    return;
  }

  const tier = getThermalTier(city.temperature);
  const theme = AURA_THEMES[tier.tierKey] || AURA_THEMES.default;
  root.style.setProperty('--aura-primary', theme.primary);
  root.style.setProperty('--aura-secondary', theme.secondary);
}

function getCityById(cityId) {
  return state.weatherRecords.find((record) => record.id === cityId) || null;
}

function selectCity(cityId, options = {}) {
  const { scrollOnMobile = true, forceSpotlightRender = false } = options;
  const city = getCityById(cityId);
  if (!city) return;

  const isDifferentCity = state.selectedCityId !== cityId;
  state.selectedCityId = cityId;

  updateCardSelectionInPlace();

  if (isDifferentCity || forceSpotlightRender) {
    applyAmbientAura(city);
    weatherEngine.setCondition(city.condition);
    soundscape.setCondition(city.condition);
    renderCitySpotlight(city, { animateGauges: true });
  }

  if (scrollOnMobile && window.innerWidth <= 768) {
    DOM.cityDetails.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function buildCitySummaryText(city, isFahrenheit) {
  const unit = isFahrenheit ? '°F' : '°C';
  const tempDisplay = formatTempValue(city.temperature, isFahrenheit, 0);
  const feelsDisplay = formatTempValue(city.feelsLike, isFahrenheit, 0);

  return (
    `${city.city} is currently reporting ${city.condition.toLowerCase()} conditions at ${tempDisplay}${unit} ` +
    `(feels like ${feelsDisplay}${unit}) with ${city.humidity}% relative humidity, ${city.windSpeed} km/h ${city.windCompass} winds, ` +
    `${city.visibility} visibility, and ${city.pressure} hPa barometric pressure. ${city.commuterTip}`
  );
}

function renderCitySpotlight(city, options = {}) {
  const { animateGauges = true } = options;

  if (!city) {
    DOM.cityDetails.innerHTML = `
      <div class="spotlight-standby">
        <div class="standby-left">
          <div class="standby-radar-ring" aria-hidden="true">
            <svg viewBox="0 0 48 48" width="42" height="42" fill="none">
              <circle cx="24" cy="24" r="19" stroke="rgba(125,211,252,0.28)" stroke-width="1.2" />
              <circle cx="24" cy="24" r="11" stroke="rgba(125,211,252,0.22)" stroke-width="1" stroke-dasharray="3 3" />
              <line class="radar-sweep-line" x1="24" y1="24" x2="24" y2="5" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" />
              <circle cx="24" cy="24" r="3" fill="#38bdf8" />
            </svg>
          </div>
          <div>
            <h2 class="standby-title">Command Spotlight · Atmospheric Briefing Standby</h2>
            <p id="city-summary" class="standby-copy">
              Select any commuter city card below to activate full Aviation HUD telemetry, morph the procedural Canvas sky physics, and inspect the 24-hour thermal curve.
            </p>
          </div>
        </div>
        <div class="standby-chips" aria-hidden="true">
          <span class="standby-chip">Radial Gauges: Ready</span>
          <span class="standby-chip">Wind Compass: Calibrated</span>
          <span class="standby-chip">24h Thermal Curve: Standby</span>
        </div>
      </div>
    `;
    return;
  }

  const isFahrenheit = state.fahrenheitCityIds.has(city.id);
  const unit = isFahrenheit ? '°F' : '°C';
  const tempDisplay = formatTempValue(city.temperature, isFahrenheit, 0);
  const feelsDisplay = formatTempValue(city.feelsLike, isFahrenheit, 0);
  const tier = getThermalTier(city.temperature);
  const statusClass = getCommuteStatusClass(city.commuteStatus);
  const summaryText = buildCitySummaryText(city, isFahrenheit);

  // Gauge telemetry calculations
  const humidityFraction = Math.min(Math.max(city.humidity / 100, 0), 1);
  const humidityColor = city.humidity >= 80 ? '#60a5fa' : '#38bdf8';
  const humidityRating = city.humidity >= 80 ? 'High Moisture' : city.humidity <= 35 ? 'Dry Air' : 'Balanced';

  const uvFraction = Math.min(Math.max(city.uvIndex / 11, 0), 1);
  const uvColor = city.uvIndex <= 2 ? '#34d399' : city.uvIndex <= 5 ? '#fbbf24' : city.uvIndex <= 7 ? '#fb923c' : '#fb7185';
  const uvRating = city.uvIndex <= 2 ? 'Low' : city.uvIndex <= 5 ? 'Moderate' : city.uvIndex <= 7 ? 'High' : 'Extreme';

  const aqiFraction = Math.min(Math.max(city.aqi / 300, 0), 1);
  const aqiColor = city.aqi <= 50 ? '#34d399' : city.aqi <= 120 ? '#fbbf24' : '#fb7185';
  const aqiRating = city.aqi <= 50 ? 'Good' : city.aqi <= 120 ? 'Moderate' : 'Elevated';

  const gaugesHtml = [
    buildRadialGaugeSvg({
      title: 'Humidity',
      valueText: `${city.humidity}%`,
      fraction: humidityFraction,
      strokeColor: humidityColor,
      ratingText: humidityRating,
      ratingColor: humidityColor,
      animateOnMount: animateGauges
    }),
    buildRadialGaugeSvg({
      title: 'UV Index',
      valueText: `${city.uvIndex}`,
      fraction: uvFraction,
      strokeColor: uvColor,
      ratingText: uvRating,
      ratingColor: uvColor,
      animateOnMount: animateGauges
    }),
    buildRadialGaugeSvg({
      title: 'Air Quality',
      valueText: `${city.aqi}`,
      fraction: aqiFraction,
      strokeColor: aqiColor,
      ratingText: aqiRating,
      ratingColor: aqiColor,
      animateOnMount: animateGauges
    })
  ].join('');

  const compassHtml = buildWindCompassSvg(city.windDirection, city.windSpeed, city.windCompass);
  const sparklineHtml = buildThermalSparklineSvg(city.hourlyTemps, isFahrenheit, tier.accent);

  DOM.cityDetails.innerHTML = `
    <div class="spotlight-hero-col">
      <div class="spotlight-head">
        <div class="spotlight-title-block">
          <span class="spotlight-region">${escapeHtml(city.region)} · ${escapeHtml(city.country)}</span>
          <h2 class="spotlight-city-heading">${escapeHtml(city.city)}, ${escapeHtml(city.country)}</h2>
          <div class="spotlight-condition-row">
            <span class="spotlight-condition-pill">${escapeHtml(city.condition)}</span>
            <button type="button" id="spotlight-unit-toggle" class="spotlight-unit-btn" data-city-id="${escapeHtml(city.id)}">
              Unit: ${unit} (Switch)
            </button>
          </div>
        </div>
        <div class="spotlight-icon-box" aria-hidden="true">
          ${getWeatherIconSvg(city.condition, 52)}
        </div>
      </div>

      <div class="spotlight-temp-band">
        <span class="spotlight-temp-value">${tempDisplay}${unit}</span>
        <div class="spotlight-feels-meta">
          <span class="spotlight-feels-label">Thermal Comfort / Feels Like</span>
          <span class="spotlight-feels-value">${feelsDisplay}${unit} · ${tier.label} Tier</span>
        </div>
      </div>

      <div class="spotlight-quick-stats">
        <span class="spotlight-stat-pill">Visibility <strong>${escapeHtml(city.visibility)}</strong></span>
        <span class="spotlight-stat-pill">Pressure <strong>${city.pressure} hPa</strong></span>
        <span class="spotlight-stat-pill">Wind <strong>${city.windSpeed} km/h ${escapeHtml(city.windCompass)}</strong></span>
      </div>

      <p id="city-summary" class="spotlight-summary">${escapeHtml(summaryText)}</p>

      <div class="commute-banner ${statusClass}">
        <span>Commuter Readiness Protocol</span>
        <span class="commute-status-badge">${escapeHtml(city.commuteStatus)}</span>
      </div>
    </div>

    <div class="spotlight-telemetry-col">
      <div class="telemetry-top-row">
        <div class="gauges-row">
          ${gaugesHtml}
        </div>
        ${compassHtml}
      </div>
      ${sparklineHtml}
    </div>
  `;

  if (animateGauges) {
    window.requestAnimationFrame(() => {
      DOM.cityDetails.querySelectorAll('.gauge-arc[data-target-offset]').forEach((arc) => {
        arc.style.strokeDashoffset = arc.dataset.targetOffset;
      });
    });
  }
}

/* ==========================================================================
   7. TASK 5: DOUBLE-CLICK NON-DESTRUCTIVE °C ↔ °F CONVERSION
   ========================================================================== */

/**
 * Task 5 & Q1: Pure Celsius-to-Fahrenheit conversion helper.
 * Preserves original Celsius data immutably (Q2).
 */
function celsiusToFahrenheit(celsius) {
  return (celsius * 9) / 5 + 32;
}

function formatTempValue(celsius, isFahrenheit, decimals = 0) {
  const numeric = isFahrenheit ? celsiusToFahrenheit(celsius) : celsius;
  return decimals > 0 ? numeric.toFixed(decimals) : String(Math.round(numeric));
}

function toggleCityUnit(cityId) {
  const city = getCityById(cityId);
  if (!city) return;

  const isNowFahrenheit = !state.fahrenheitCityIds.has(cityId);
  if (isNowFahrenheit) {
    state.fahrenheitCityIds.add(cityId);
  } else {
    state.fahrenheitCityIds.delete(cityId);
  }

  soundscape.playUnitChime(isNowFahrenheit);
  updateCardUnitInPlace(city);
  renderKpiRibbon(getFilteredRecords());
  renderComparisonDock();

  if (state.selectedCityId === cityId) {
    renderCitySpotlight(city, { animateGauges: false });
  }
}

function resetAllUnitsToCelsius() {
  if (state.fahrenheitCityIds.size === 0) return;
  state.fahrenheitCityIds.clear();

  soundscape.playUnitChime(false);

  state.weatherRecords.forEach((city) => {
    updateCardUnitInPlace(city);
  });

  renderKpiRibbon(getFilteredRecords());
  renderComparisonDock();

  if (state.selectedCityId) {
    const selectedCity = getCityById(state.selectedCityId);
    if (selectedCity) {
      renderCitySpotlight(selectedCity, { animateGauges: false });
    }
  }
}

function updateCardUnitInPlace(city) {
  const cardEl = DOM.cardsContainer.querySelector(`.weather-card[data-city-id="${CSS.escape(city.id)}"]`);
  if (!cardEl) return;

  const isFahrenheit = state.fahrenheitCityIds.has(city.id);
  const valueEl = cardEl.querySelector('.card-temp-value');
  const pillEl = cardEl.querySelector('.card-unit-pill');

  if (valueEl) {
    valueEl.textContent = formatTempValue(city.temperature, isFahrenheit, 0);
  }
  if (pillEl) {
    pillEl.textContent = isFahrenheit ? '°F' : '°C';
    pillEl.classList.toggle('is-fahrenheit', isFahrenheit);
  }

  cardEl.classList.remove('is-unit-flipping');
  void cardEl.offsetWidth;
  cardEl.classList.add('is-unit-flipping');
}

/* ==========================================================================
   8. PURE SVG TELEMETRY GENERATORS (Gauges, Sparkline, Compass, Weather Icons)
   ========================================================================== */

const WEATHER_ICONS = {
  Sunny(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id="${uid}-sun" cx="45%" cy="40%" r="55%">
            <stop offset="0%" stop-color="#fef9c3" />
            <stop offset="55%" stop-color="#fbbf24" />
            <stop offset="100%" stop-color="#ea580c" />
          </radialGradient>
        </defs>
        <g class="wx-sun-rays" stroke="#fde047" stroke-width="2.6" stroke-linecap="round">
          <line x1="32" y1="6" x2="32" y2="12" />
          <line x1="32" y1="52" x2="32" y2="58" />
          <line x1="6" y1="32" x2="12" y2="32" />
          <line x1="52" y1="32" x2="58" y2="32" />
          <line x1="13.6" y1="13.6" x2="17.9" y2="17.9" />
          <line x1="46.1" y1="46.1" x2="50.4" y2="50.4" />
          <line x1="50.4" y1="13.6" x2="46.1" y2="17.9" />
          <line x1="17.9" y1="46.1" x2="13.6" y2="50.4" />
        </g>
        <circle class="wx-sun-core" cx="32" cy="32" r="14" fill="url(#${uid}-sun)" />
      </svg>
    `;
  },

  'Partly Cloudy'(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id="${uid}-psun" cx="40%" cy="40%" r="60%">
            <stop offset="0%" stop-color="#fef08a" />
            <stop offset="100%" stop-color="#f59e0b" />
          </radialGradient>
          <linearGradient id="${uid}-pcloud" x1="14" y1="26" x2="54" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#f8fafc" />
            <stop offset="100%" stop-color="#94a3b8" />
          </linearGradient>
        </defs>
        <circle class="wx-sun-core" cx="23" cy="23" r="10.5" fill="url(#${uid}-psun)" />
        <g class="wx-cloud-front">
          <path d="M20 48H47C51.4 48 55 44.5 55 40.2C55 36.2 51.9 32.9 48 32.5C46.8 26.6 41.6 22.2 35.4 22.2C28.8 22.2 23.4 27.1 22.7 33.4C18.3 33.9 15 37.5 15 41.9C15 45.3 17.2 48 20 48Z" fill="url(#${uid}-pcloud)" />
        </g>
      </svg>
    `;
  },

  Cloudy(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-c1" x1="10" y1="22" x2="52" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e2e8f0" />
            <stop offset="100%" stop-color="#64748b" />
          </linearGradient>
          <linearGradient id="${uid}-c2" x1="20" y1="14" x2="56" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#cbd5e1" stop-opacity="0.7" />
            <stop offset="100%" stop-color="#475569" stop-opacity="0.7" />
          </linearGradient>
        </defs>
        <g class="wx-cloud-back">
          <path d="M24 36H49C52.9 36 56 32.9 56 29C56 25.4 53.3 22.5 49.8 22.1C48.6 17.5 44.4 14 39.4 14C33.8 14 29.2 18.2 28.6 23.6C25.3 24 22.8 26.7 22.8 30C22.8 33.3 20.7 36 24 36Z" fill="url(#${uid}-c2)" />
        </g>
        <g class="wx-cloud-front">
          <path d="M16 49H44C49 49 53 45 53 40.1C53 35.6 49.6 31.9 45.2 31.4C43.7 25.4 38.2 21 31.7 21C24.5 21 18.6 26.3 17.9 33.3C13.4 33.9 10 37.7 10 42.3C10 46 12.7 49 16 49Z" fill="url(#${uid}-c1)" />
        </g>
      </svg>
    `;
  },

  Rainy(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-rcloud" x1="10" y1="14" x2="52" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#cbd5e1" />
            <stop offset="100%" stop-color="#475569" />
          </linearGradient>
        </defs>
        <g class="wx-cloud-front">
          <path d="M16 39H45C49.4 39 53 35.5 53 31.1C53 27.1 50 23.8 46.1 23.4C44.8 17.5 39.5 13 33.1 13C26.4 13 20.9 18 20.2 24.5C15.6 25.1 12 29 12 33.6C12 36.6 13.8 39 16 39Z" fill="url(#${uid}-rcloud)" />
        </g>
        <g stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round">
          <line class="wx-rain-drop d1" x1="22" y1="43" x2="19" y2="51" />
          <line class="wx-rain-drop d2" x1="33" y1="43" x2="30" y2="51" />
          <line class="wx-rain-drop d3" x1="44" y1="43" x2="41" y2="51" />
        </g>
      </svg>
    `;
  },

  Thunderstorm(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-tcloud" x1="10" y1="12" x2="52" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#94a3b8" />
            <stop offset="100%" stop-color="#334155" />
          </linearGradient>
        </defs>
        <g class="wx-cloud-front">
          <path d="M16 37H45C49.4 37 53 33.5 53 29.1C53 25.1 50 21.8 46.1 21.4C44.8 15.5 39.5 11 33.1 11C26.4 11 20.9 16 20.2 22.5C15.6 23.1 12 27 12 31.6C12 34.6 13.8 37 16 37Z" fill="url(#${uid}-tcloud)" />
        </g>
        <polygon class="wx-bolt" points="34,36 26,48 32,48 28,58 40,44 33.5,44" fill="#fde047" />
        <g stroke="#38bdf8" stroke-width="2.3" stroke-linecap="round">
          <line class="wx-rain-drop d1" x1="20" y1="41" x2="17.5" y2="49" />
          <line class="wx-rain-drop d3" x1="45" y1="41" x2="42.5" y2="49" />
        </g>
      </svg>
    `;
  },

  Snowy(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-scloud" x1="10" y1="12" x2="52" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e0f2fe" />
            <stop offset="100%" stop-color="#64748b" />
          </linearGradient>
        </defs>
        <g class="wx-cloud-front">
          <path d="M16 38H45C49.4 38 53 34.5 53 30.1C53 26.1 50 22.8 46.1 22.4C44.8 16.5 39.5 12 33.1 12C26.4 12 20.9 17 20.2 23.5C15.6 24.1 12 28 12 32.6C12 35.6 13.8 38 16 38Z" fill="url(#${uid}-scloud)" />
        </g>
        <g fill="#bae6fd">
          <circle class="wx-snowflake s1" cx="21" cy="46" r="2.6" />
          <circle class="wx-snowflake s2" cx="32" cy="48" r="2.9" />
          <circle class="wx-snowflake s3" cx="43" cy="45" r="2.5" />
        </g>
      </svg>
    `;
  },

  Foggy(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-fog" x1="10" y1="22" x2="54" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e2e8f0" />
            <stop offset="100%" stop-color="#67e8f9" />
          </linearGradient>
        </defs>
        <g stroke="url(#${uid}-fog)" stroke-width="3.6" stroke-linecap="round">
          <line class="wx-fog-bar f1" x1="12" y1="23" x2="48" y2="23" />
          <line class="wx-fog-bar f2" x1="16" y1="32" x2="53" y2="32" />
          <line class="wx-fog-bar f3" x1="11" y1="41" x2="46" y2="41" />
          <line class="wx-fog-bar f2" x1="19" y1="50" x2="49" y2="50" />
        </g>
      </svg>
    `;
  },

  Windy(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-wind" x1="8" y1="16" x2="56" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#7dd3fc" />
            <stop offset="100%" stop-color="#2dd4bf" />
          </linearGradient>
        </defs>
        <g stroke="url(#${uid}-wind)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <path class="wx-wind-line w1" d="M10 24H41C45.5 24 49 20.8 49 17C49 13.7 46.3 11 43 11C40 11 37.6 13.1 37.2 16" />
          <path class="wx-wind-line w2" d="M8 34H49C53 34 56 37 56 41C56 44.5 53.2 47.5 49.5 47.5C46.5 47.5 44 45.4 43.4 42.6" />
          <path class="wx-wind-line w1" d="M15 44H33" />
        </g>
      </svg>
    `;
  },

  Humid(uid, size) {
    return `
      <svg class="wx-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}-drop" x1="32" y1="11" x2="32" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#67e8f9" />
            <stop offset="100%" stop-color="#0284c7" />
          </linearGradient>
        </defs>
        <path
          d="M32 11C32 11 18 26.5 18 35.8C18 43.4 24.3 49 32 49C39.7 49 46 43.4 46 35.8C46 26.5 32 11 32 11Z"
          fill="url(#${uid}-drop)"
        />
        <path d="M25.5 36.2C25.5 39.8 28.4 42.5 31.8 42.5" stroke="#e0f2fe" stroke-width="2.4" stroke-linecap="round" />
        <ellipse class="wx-humid-ripple" cx="32" cy="51" rx="13" ry="3.6" stroke="#38bdf8" stroke-width="1.8" />
      </svg>
    `;
  }
};

function getWeatherIconSvg(condition, size = 34) {
  const uid = nextSvgUid('wx');
  const builder = WEATHER_ICONS[condition] || WEATHER_ICONS.Cloudy;
  return builder(uid, size);
}

function buildRadialGaugeSvg({ title, valueText, fraction, strokeColor, ratingText, ratingColor, animateOnMount }) {
  const radius = 31;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - fraction);
  const initialOffset = animateOnMount ? circumference : targetOffset;

  return `
    <div class="gauge-card">
      <div class="gauge-svg-wrap">
        <svg class="gauge-svg" viewBox="0 0 78 78" width="78" height="78" aria-hidden="true">
          <circle class="gauge-track" cx="39" cy="39" r="${radius}" />
          <circle
            class="gauge-arc"
            cx="39"
            cy="39"
            r="${radius}"
            stroke="${strokeColor}"
            stroke-dasharray="${circumference.toFixed(2)}"
            stroke-dashoffset="${initialOffset.toFixed(2)}"
            data-target-offset="${targetOffset.toFixed(2)}"
          />
        </svg>
        <span class="gauge-center-value">${escapeHtml(valueText)}</span>
      </div>
      <span class="gauge-title">${escapeHtml(title)}</span>
      <span class="gauge-rating" style="color: ${ratingColor};">${escapeHtml(ratingText)}</span>
    </div>
  `;
}

function buildWindCompassSvg(windDirection, windSpeed, windCompass) {
  const uid = nextSvgUid('cmp');
  const safeDeg = Number.isFinite(windDirection) ? windDirection : 0;

  return `
    <div class="compass-card" aria-label="Wind direction ${safeDeg} degrees ${escapeHtml(windCompass)} at ${windSpeed} km/h">
      <svg viewBox="0 0 100 100" width="96" height="96" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="rgba(15,23,42,0.45)" stroke="rgba(148,163,184,0.28)" stroke-width="1.3" />
        <circle cx="50" cy="50" r="34" fill="none" stroke="rgba(56,189,248,0.18)" stroke-width="1" stroke-dasharray="2 4" />
        <text x="50" y="16" text-anchor="middle" fill="#7dd3fc" font-size="8.5" font-family="JetBrains Mono, monospace" font-weight="700">N</text>
        <text x="86" y="53" text-anchor="middle" fill="#94a3b8" font-size="8" font-family="JetBrains Mono, monospace">E</text>
        <text x="50" y="90" text-anchor="middle" fill="#94a3b8" font-size="8" font-family="JetBrains Mono, monospace">S</text>
        <text x="14" y="53" text-anchor="middle" fill="#94a3b8" font-size="8" font-family="JetBrains Mono, monospace">W</text>
        <g class="compass-needle-group" style="transform: rotate(${safeDeg}deg);">
          <polygon points="50,19 54.5,50 50,45 45.5,50" fill="url(#${uid}-needle)" />
          <polygon points="50,81 53.5,50 50,55 46.5,50" fill="rgba(148,163,184,0.45)" />
        </g>
        <circle cx="50" cy="50" r="4" fill="#f8fafc" stroke="#38bdf8" stroke-width="1.5" />
        <defs>
          <linearGradient id="${uid}-needle" x1="50" y1="19" x2="50" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#38bdf8" />
            <stop offset="100%" stop-color="#2dd4bf" />
          </linearGradient>
        </defs>
      </svg>
      <span class="compass-meta">${windSpeed} km/h · ${escapeHtml(windCompass)} (${safeDeg}°)</span>
    </div>
  `;
}

function buildThermalSparklineSvg(hourlyTempsC, isFahrenheit, tierAccent) {
  const uid = nextSvgUid('spk');
  const unit = isFahrenheit ? '°F' : '°C';
  const values = hourlyTempsC.map((tempC) => (isFahrenheit ? celsiusToFahrenheit(tempC) : tempC));
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(maxVal - minVal, 2);

  const width = 440;
  const height = 148;
  const padX = 24;
  const padTop = 26;
  const padBottom = 28;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const points = values.map((val, idx) => {
    const x = padX + (idx / Math.max(values.length - 1, 1)) * plotW;
    const normY = (val - minVal) / span;
    const y = padTop + (1 - normY) * plotH;
    return { x, y, val, label: HOURLY_LABELS[idx] || '' };
  });

  // Smooth Catmull-Rom to cubic Bezier curve
  let linePath = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(i - 1, 0)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(i + 2, points.length - 1)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    linePath += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }

  const baseBottom = padTop + plotH + 4;
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)},${baseBottom} L ${points[0].x.toFixed(1)},${baseBottom} Z`;

  const peakIndex = values.indexOf(maxVal);
  const lowIndex = values.indexOf(minVal);
  const peakPoint = points[peakIndex];
  const lowPoint = points[lowIndex];

  const dotsAndLabels = points
    .map((pt, idx) => {
      const isHighlight = idx === peakIndex || idx === lowIndex;
      const r = isHighlight ? 4.2 : 2.8;
      const fill = idx === peakIndex ? '#fbbf24' : idx === lowIndex ? '#38bdf8' : '#f8fafc';
      return `
        <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${r}" fill="${fill}" stroke="#050814" stroke-width="1.4" />
        <text
          x="${pt.x.toFixed(1)}"
          y="${height - 7}"
          text-anchor="middle"
          fill="#8b9bb4"
          font-size="9.5"
          font-family="JetBrains Mono, monospace"
        >${escapeHtml(pt.label)}</text>
      `;
    })
    .join('');

  return `
    <div class="sparkline-card">
      <div class="sparkline-header">
        <span class="sparkline-title">24-Hour Thermal Curve (3h Telemetry)</span>
        <div class="sparkline-extremes">
          <span>Peak: <strong style="color:#fbbf24;">${Math.round(maxVal)}${unit}</strong></span>
          <span>Low: <strong style="color:#38bdf8;">${Math.round(minVal)}${unit}</strong></span>
        </div>
      </div>
      <svg class="sparkline-svg" viewBox="0 0 ${width} ${height}" aria-label="24 hour temperature curve">
        <defs>
          <linearGradient id="${uid}-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${tierAccent}" stop-opacity="0.42" />
            <stop offset="100%" stop-color="${tierAccent}" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${padTop}" x2="${width - padX}" y2="${padTop}" stroke="rgba(255,255,255,0.06)" stroke-dasharray="3 4" />
        <line x1="${padX}" y1="${padTop + plotH / 2}" x2="${width - padX}" y2="${padTop + plotH / 2}" stroke="rgba(255,255,255,0.06)" stroke-dasharray="3 4" />
        <line x1="${padX}" y1="${baseBottom}" x2="${width - padX}" y2="${baseBottom}" stroke="rgba(255,255,255,0.1)" />
        <path d="${areaPath}" fill="url(#${uid}-area)" />
        <path d="${linePath}" fill="none" stroke="${tierAccent}" stroke-width="2.6" stroke-linecap="round" />
        ${dotsAndLabels}
        <text x="${peakPoint.x.toFixed(1)}" y="${(peakPoint.y - 9).toFixed(1)}" text-anchor="middle" fill="#fde68a" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700">
          ${Math.round(peakPoint.val)}${unit}
        </text>
        ${
          lowIndex !== peakIndex
            ? `<text x="${lowPoint.x.toFixed(1)}" y="${(lowPoint.y - 9).toFixed(1)}" text-anchor="middle" fill="#bae6fd" font-size="10" font-family="JetBrains Mono, monospace" font-weight="700">${Math.round(lowPoint.val)}${unit}</text>`
            : ''
        }
      </svg>
    </div>
  `;
}

/* ==========================================================================
   9. PROCEDURAL CANVAS WEATHER ENGINE
   ========================================================================== */

class AtmosphericCanvasEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.targetMode = 'Default';
    this.enabled = state.fxEnabled;
    this.rafId = null;
    this.lastTime = performance.now();
    this.flashAlpha = 0;
    this.nextFlashTimer = 3.5;

    this.modes = [
      'Default',
      'Sunny',
      'Partly Cloudy',
      'Cloudy',
      'Rainy',
      'Thunderstorm',
      'Snowy',
      'Foggy',
      'Windy',
      'Humid'
    ];

    this.weights = {};
    this.modes.forEach((mode) => {
      this.weights[mode] = mode === 'Default' ? 1 : 0;
    });

    this.initParticlePools();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  initParticlePools() {
    this.stars = Array.from({ length: 75 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.72,
      r: 0.6 + Math.random() * 1.4,
      speed: 0.004 + Math.random() * 0.01,
      phase: Math.random() * Math.PI * 2
    }));

    this.bokeh = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 18 + Math.random() * 44,
      vx: (Math.random() - 0.3) * 0.015,
      vy: -0.006 - Math.random() * 0.012,
      alpha: 0.06 + Math.random() * 0.1
    }));

    this.clouds = Array.from({ length: 9 }, (_, i) => ({
      x: Math.random(),
      y: 0.08 + (i % 4) * 0.14 + Math.random() * 0.05,
      w: 0.28 + Math.random() * 0.25,
      h: 45 + Math.random() * 55,
      speed: 0.008 + (i % 3) * 0.006
    }));

    this.rain = Array.from({ length: 135 }, () => ({
      x: Math.random(),
      y: Math.random(),
      len: 14 + Math.random() * 20,
      speed: 0.75 + Math.random() * 0.65,
      depth: 0.4 + Math.random() * 0.6
    }));

    this.ripples = Array.from({ length: 16 }, () => ({
      x: Math.random(),
      y: 0.84 + Math.random() * 0.14,
      age: Math.random(),
      maxR: 10 + Math.random() * 14
    }));

    this.snow = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.4 + Math.random() * 3.2,
      vy: 0.04 + Math.random() * 0.08,
      swayAmp: 0.012 + Math.random() * 0.02,
      phase: Math.random() * Math.PI * 2
    }));

    this.fogBands = Array.from({ length: 6 }, (_, i) => ({
      x: Math.random(),
      y: 0.2 + i * 0.13,
      w: 0.55 + Math.random() * 0.35,
      h: 90 + Math.random() * 70,
      speed: (i % 2 === 0 ? 1 : -1) * (0.006 + Math.random() * 0.008)
    }));

    this.streamlines = Array.from({ length: 22 }, () => ({
      x: Math.random(),
      y: 0.12 + Math.random() * 0.78,
      len: 0.12 + Math.random() * 0.22,
      speed: 0.28 + Math.random() * 0.32,
      amp: 6 + Math.random() * 10,
      phase: Math.random() * Math.PI * 2
    }));
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setCondition(condition) {
    this.targetMode = this.modes.includes(condition) ? condition : 'Default';
    if (!this.enabled) {
      this.drawSingleStaticFrame();
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.canvas.classList.toggle('is-fx-off', !enabled);
    if (enabled) {
      this.start();
    } else {
      this.stop();
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  start() {
    if (!this.enabled || prefersReducedMotionQuery.matches) {
      this.drawSingleStaticFrame();
      return;
    }
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      this.update(dt, now / 1000);
      this.render(now / 1000);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  drawSingleStaticFrame() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    if (!this.enabled) return;
    this.modes.forEach((m) => {
      this.weights[m] = m === this.targetMode ? 1 : 0;
    });
    this.render(1.2);
  }

  update(dt, elapsed) {
    // Smooth crossfade weights (~900ms transition)
    const rate = dt / 0.9;
    this.modes.forEach((mode) => {
      const target = mode === this.targetMode ? 1 : 0;
      const diff = target - this.weights[mode];
      if (Math.abs(diff) <= rate) {
        this.weights[mode] = target;
      } else {
        this.weights[mode] += Math.sign(diff) * rate;
      }
    });

    if (this.weights.Default > 0.01) {
      this.stars.forEach((s) => {
        s.x = (s.x + s.speed * dt) % 1;
      });
    }

    if (this.weights.Sunny > 0.01) {
      this.bokeh.forEach((b) => {
        b.x = (b.x + b.vx * dt + 1) % 1;
        b.y = (b.y + b.vy * dt + 1) % 1;
      });
    }

    if (this.weights['Partly Cloudy'] > 0.01 || this.weights.Cloudy > 0.01) {
      this.clouds.forEach((c) => {
        c.x += c.speed * dt;
        if (c.x > 1.25) c.x = -c.w;
      });
    }

    const rainActive = this.weights.Rainy > 0.01 || this.weights.Thunderstorm > 0.01;
    if (rainActive) {
      const stormBoost = this.weights.Thunderstorm > 0.01 ? 1.38 : 1;
      this.rain.forEach((drop) => {
        drop.y += drop.speed * stormBoost * dt;
        drop.x -= drop.speed * 0.14 * stormBoost * dt;
        if (drop.y > 1.02) {
          drop.y = -0.05;
          drop.x = Math.random() * 1.15;
        }
      });
      this.ripples.forEach((rp) => {
        rp.age += dt * 1.4;
        if (rp.age >= 1) {
          rp.age = 0;
          rp.x = Math.random();
          rp.y = 0.85 + Math.random() * 0.13;
        }
      });
    }

    if (this.weights.Thunderstorm > 0.15) {
      this.nextFlashTimer -= dt;
      if (this.nextFlashTimer <= 0) {
        this.flashAlpha = 0.28 + Math.random() * 0.22;
        this.nextFlashTimer = 3.2 + Math.random() * 5.2;
      }
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.15);
    } else {
      this.flashAlpha = 0;
    }

    if (this.weights.Snowy > 0.01) {
      this.snow.forEach((flake) => {
        flake.y += flake.vy * dt;
        flake.x += Math.sin(elapsed * 1.1 + flake.phase) * flake.swayAmp * dt;
        if (flake.y > 1.03) {
          flake.y = -0.04;
          flake.x = Math.random();
        }
      });
    }

    if (this.weights.Foggy > 0.01) {
      this.fogBands.forEach((band) => {
        band.x += band.speed * dt;
        if (band.x > 1.2) band.x = -band.w;
        if (band.x < -band.w - 0.2) band.x = 1.1;
      });
    }

    if (this.weights.Windy > 0.01 || this.weights.Humid > 0.01) {
      this.streamlines.forEach((line) => {
        line.x += line.speed * dt;
        if (line.x > 1.2) {
          line.x = -line.len;
          line.y = 0.1 + Math.random() * 0.8;
        }
      });
    }
  }

  render(elapsed) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    if (this.weights.Default > 0.01) {
      this.drawDefaultAurora(ctx, w, h, elapsed, this.weights.Default);
    }
    if (this.weights.Sunny > 0.01) {
      this.drawSunny(ctx, w, h, elapsed, this.weights.Sunny);
    }
    if (this.weights['Partly Cloudy'] > 0.01) {
      this.drawClouds(ctx, w, h, this.weights['Partly Cloudy'], true);
    }
    if (this.weights.Cloudy > 0.01) {
      this.drawClouds(ctx, w, h, this.weights.Cloudy, false);
    }
    if (this.weights.Rainy > 0.01) {
      this.drawRain(ctx, w, h, this.weights.Rainy, false);
    }
    if (this.weights.Thunderstorm > 0.01) {
      this.drawRain(ctx, w, h, this.weights.Thunderstorm, true);
    }
    if (this.weights.Snowy > 0.01) {
      this.drawSnow(ctx, w, h, this.weights.Snowy);
    }
    if (this.weights.Foggy > 0.01) {
      this.drawFog(ctx, w, h, this.weights.Foggy);
    }
    if (this.weights.Windy > 0.01) {
      this.drawWindOrHumid(ctx, w, h, elapsed, this.weights.Windy, false);
    }
    if (this.weights.Humid > 0.01) {
      this.drawWindOrHumid(ctx, w, h, elapsed, this.weights.Humid, true);
    }
  }

  drawDefaultAurora(ctx, w, h, elapsed, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;

    // Aurora gradient ribbon
    const grad = ctx.createLinearGradient(0, 0, w, h * 0.65);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.12)');
    grad.addColorStop(0.5, 'rgba(45, 212, 191, 0.09)');
    grad.addColorStop(1, 'rgba(99, 102, 241, 0.11)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.25);
    for (let x = 0; x <= w; x += 48) {
      const waveY = h * 0.24 + Math.sin(x * 0.004 + elapsed * 0.45) * 34 + Math.cos(x * 0.008 - elapsed * 0.3) * 18;
      ctx.lineTo(x, waveY);
    }
    ctx.lineTo(w, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // Parallax micro-starlight
    this.stars.forEach((s) => {
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 1.2 + s.phase));
      ctx.fillStyle = `rgba(224, 242, 254, ${(twinkle * 0.65).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  drawSunny(ctx, w, h, elapsed, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;

    // Diagonal crepuscular sunbeams
    for (let i = 0; i < 4; i += 1) {
      const shift = Math.sin(elapsed * 0.25 + i * 1.4) * 45;
      const beamX = w * (0.18 + i * 0.19) + shift;
      const beamGrad = ctx.createLinearGradient(beamX, 0, beamX + 180, h * 0.85);
      beamGrad.addColorStop(0, 'rgba(251, 191, 36, 0.14)');
      beamGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(beamX - 40, 0);
      ctx.lineTo(beamX + 80, 0);
      ctx.lineTo(beamX + 290, h * 0.9);
      ctx.lineTo(beamX + 90, h * 0.9);
      ctx.closePath();
      ctx.fill();
    }

    // Golden bokeh motes
    this.bokeh.forEach((b) => {
      const grad = ctx.createRadialGradient(b.x * w, b.y * h, 0, b.x * w, b.y * h, b.r);
      grad.addColorStop(0, `rgba(253, 224, 71, ${b.alpha})`);
      grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x * w, b.y * h, b.r, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  drawClouds(ctx, w, h, alpha, isPartly) {
    ctx.save();
    ctx.globalAlpha = alpha;

    if (isPartly) {
      const glow = ctx.createRadialGradient(w * 0.78, h * 0.16, 10, w * 0.78, h * 0.16, w * 0.28);
      glow.addColorStop(0, 'rgba(251, 191, 36, 0.18)');
      glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h * 0.6);
    }

    this.clouds.forEach((c, idx) => {
      const cx = c.x * w;
      const cy = c.y * h;
      const cw = c.w * w;
      const opacity = isPartly ? 0.08 + (idx % 3) * 0.025 : 0.12 + (idx % 3) * 0.035;
      const grad = ctx.createRadialGradient(cx, cy, cw * 0.1, cx, cy, cw * 0.65);
      grad.addColorStop(0, `rgba(203, 213, 225, ${opacity})`);
      grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw * 0.65, c.h, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  drawRain(ctx, w, h, alpha, isStorm) {
    ctx.save();
    ctx.globalAlpha = alpha;

    if (isStorm && this.flashAlpha > 0.01) {
      const flashGrad = ctx.createRadialGradient(w * 0.6, h * 0.15, 20, w * 0.6, h * 0.15, w * 0.75);
      flashGrad.addColorStop(0, `rgba(224, 242, 254, ${this.flashAlpha})`);
      flashGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = flashGrad;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.lineCap = 'round';
    this.rain.forEach((drop) => {
      const x = drop.x * w;
      const y = drop.y * h;
      const dx = isStorm ? -6 : -3;
      ctx.strokeStyle = isStorm
        ? `rgba(125, 211, 252, ${(0.22 + drop.depth * 0.25).toFixed(2)})`
        : `rgba(56, 189, 248, ${(0.18 + drop.depth * 0.22).toFixed(2)})`;
      ctx.lineWidth = 1 + drop.depth * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + drop.len);
      ctx.stroke();
    });

    // Kinetic splash ripples near lower horizon
    this.ripples.forEach((rp) => {
      const r = rp.age * rp.maxR;
      const op = (1 - rp.age) * 0.28;
      ctx.strokeStyle = `rgba(125, 211, 252, ${op.toFixed(2)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(rp.x * w, rp.y * h, r, r * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.restore();
  }

  drawSnow(ctx, w, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;

    this.snow.forEach((flake) => {
      const x = flake.x * w;
      const y = flake.y * h;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, flake.r * 2.2);
      grad.addColorStop(0, 'rgba(240, 249, 255, 0.78)');
      grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, flake.r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  drawFog(ctx, w, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;

    const lunar = ctx.createRadialGradient(w * 0.76, h * 0.2, 8, w * 0.76, h * 0.2, 160);
    lunar.addColorStop(0, 'rgba(224, 242, 254, 0.2)');
    lunar.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = lunar;
    ctx.beginPath();
    ctx.arc(w * 0.76, h * 0.2, 160, 0, Math.PI * 2);
    ctx.fill();

    this.fogBands.forEach((band) => {
      const bx = band.x * w;
      const by = band.y * h;
      const bw = band.w * w;
      const grad = ctx.createRadialGradient(bx, by, bw * 0.1, bx, by, bw * 0.55);
      grad.addColorStop(0, 'rgba(203, 213, 225, 0.14)');
      grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(bx, by, bw * 0.55, band.h, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  drawWindOrHumid(ctx, w, h, elapsed, alpha, isHumid) {
    ctx.save();
    ctx.globalAlpha = alpha;

    this.streamlines.forEach((line) => {
      const startX = line.x * w;
      const endX = (line.x + line.len) * w;
      const baseY = line.y * h;
      const grad = ctx.createLinearGradient(startX, baseY, endX, baseY);
      const color = isHumid ? '45, 212, 191' : '125, 211, 252';
      grad.addColorStop(0, `rgba(${color}, 0)`);
      grad.addColorStop(0.5, `rgba(${color}, 0.28)`);
      grad.addColorStop(1, `rgba(${color}, 0)`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = isHumid ? 2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(startX, baseY);
      const midX = (startX + endX) / 2;
      const waveY = baseY + Math.sin(elapsed * 2.2 + line.phase) * line.amp;
      ctx.quadraticCurveTo(midX, waveY, endX, baseY);
      ctx.stroke();
    });

    ctx.restore();
  }
}

/* ==========================================================================
   10. WEB AUDIO SOUNDSCAPE ENGINE (MUTED BY DEFAULT)
   ========================================================================== */

class SoundscapeEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseGain = null;
    this.noiseFilter = null;
    this.padGain = null;
    this.padOscA = null;
    this.padOscB = null;
    this.enabled = false;
    this.currentCondition = 'Default';
  }

  ensureContext() {
    if (this.ctx) return true;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);

      // Pink noise generator buffer (4s loop)
      const bufferSize = this.ctx.sampleRate * 4;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;

      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }

      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;
      noiseSource.loop = true;

      this.noiseFilter = this.ctx.createBiquadFilter();
      this.noiseFilter.type = 'lowpass';
      this.noiseFilter.frequency.value = 520;

      this.noiseGain = this.ctx.createGain();
      this.noiseGain.gain.value = 0.45;

      noiseSource.connect(this.noiseFilter);
      this.noiseFilter.connect(this.noiseGain);
      this.noiseGain.connect(this.masterGain);
      noiseSource.start();

      // Soft warm harmonic pad
      this.padGain = this.ctx.createGain();
      this.padGain.gain.value = 0.25;
      this.padGain.connect(this.masterGain);

      this.padOscA = this.ctx.createOscillator();
      this.padOscA.type = 'sine';
      this.padOscA.frequency.value = 174.61; // F3 warm drone
      this.padOscA.connect(this.padGain);
      this.padOscA.start();

      this.padOscB = this.ctx.createOscillator();
      this.padOscB.type = 'triangle';
      this.padOscB.frequency.value = 261.63; // C4 fifth
      this.padOscB.connect(this.padGain);
      this.padOscB.start();

      return true;
    } catch (_err) {
      return false;
    }
  }

  async setEnabled(shouldEnable) {
    this.enabled = shouldEnable;
    if (!shouldEnable) {
      if (this.ctx && this.masterGain) {
        try {
          this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
          window.setTimeout(() => {
            if (!this.enabled && this.ctx && this.ctx.state === 'running') {
              this.ctx.suspend().catch(() => {});
            }
          }, 260);
        } catch (_err) {
          // Ignore safe suspend errors
        }
      }
      return false;
    }

    if (!this.ensureContext()) {
      this.enabled = false;
      return false;
    }

    try {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.applyConditionProfile(this.currentCondition);
      // Master gain clamped strictly <= 0.08
      this.masterGain.gain.setTargetAtTime(0.055, this.ctx.currentTime, 0.25);
      return true;
    } catch (_err) {
      this.enabled = false;
      return false;
    }
  }

  setCondition(condition) {
    this.currentCondition = condition || 'Default';
    if (this.enabled && this.ctx) {
      this.applyConditionProfile(this.currentCondition);
    }
  }

  applyConditionProfile(condition) {
    if (!this.ctx || !this.noiseFilter || !this.noiseGain || !this.padGain) return;
    const now = this.ctx.currentTime;

    if (condition === 'Rainy' || condition === 'Thunderstorm') {
      this.noiseFilter.type = 'lowpass';
      this.noiseFilter.frequency.setTargetAtTime(condition === 'Thunderstorm' ? 920 : 720, now, 0.35);
      this.noiseGain.gain.setTargetAtTime(0.75, now, 0.35);
      this.padGain.gain.setTargetAtTime(0.08, now, 0.35);
    } else if (condition === 'Windy' || condition === 'Cloudy') {
      this.noiseFilter.type = 'bandpass';
      this.noiseFilter.frequency.setTargetAtTime(420, now, 0.35);
      this.noiseGain.gain.setTargetAtTime(0.62, now, 0.35);
      this.padGain.gain.setTargetAtTime(0.14, now, 0.35);
    } else if (condition === 'Snowy' || condition === 'Foggy') {
      this.noiseFilter.type = 'lowpass';
      this.noiseFilter.frequency.setTargetAtTime(340, now, 0.35);
      this.noiseGain.gain.setTargetAtTime(0.32, now, 0.35);
      this.padOscA.frequency.setTargetAtTime(196, now, 0.4);
      this.padOscB.frequency.setTargetAtTime(293.66, now, 0.4);
      this.padGain.gain.setTargetAtTime(0.26, now, 0.35);
    } else {
      // Sunny / Partly Cloudy / Humid / Default harmonic breeze
      this.noiseFilter.type = 'lowpass';
      this.noiseFilter.frequency.setTargetAtTime(460, now, 0.35);
      this.noiseGain.gain.setTargetAtTime(0.24, now, 0.35);
      this.padOscA.frequency.setTargetAtTime(174.61, now, 0.4);
      this.padOscB.frequency.setTargetAtTime(261.63, now, 0.4);
      this.padGain.gain.setTargetAtTime(0.34, now, 0.35);
    }
  }

  playUnitChime(toFahrenheit) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(toFahrenheit ? 660 : 528, now);
      osc.frequency.exponentialRampToValueAtTime(toFahrenheit ? 880 : 440, now + 0.14);

      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch (_err) {
      // Non-critical micro-chime
    }
  }
}

const weatherEngine = new AtmosphericCanvasEngine(DOM.canvas);
const soundscape = new SoundscapeEngine();

/* ==========================================================================
   11. RENDER PIPELINE (.map()) & EVENT BINDING
   ========================================================================== */

function renderKpiRibbon(filteredRecords) {
  const totalCount = state.weatherRecords.length;
  const activeCount = filteredRecords.length;

  DOM.kpiActiveCities.textContent = `${activeCount} / ${totalCount}`;
  DOM.kpiActiveSub.textContent =
    activeCount === totalCount ? 'All global stations online' : `Filtered by active query`;

  if (activeCount === 0) {
    DOM.kpiHottest.textContent = '--';
    DOM.kpiHottestCity.textContent = 'No matching stations';
    DOM.kpiCoolest.textContent = '--';
    DOM.kpiCoolestCity.textContent = 'No matching stations';
    DOM.kpiMeanTemp.textContent = '--';
  } else {
    const hottest = filteredRecords.reduce((max, item) => (item.temperature > max.temperature ? item : max), filteredRecords[0]);
    const coolest = filteredRecords.reduce((min, item) => (item.temperature < min.temperature ? item : min), filteredRecords[0]);
    const meanCelsius = filteredRecords.reduce((sum, item) => sum + item.temperature, 0) / activeCount;

    const hotIsF = state.fahrenheitCityIds.has(hottest.id);
    const coolIsF = state.fahrenheitCityIds.has(coolest.id);

    DOM.kpiHottest.textContent = `${formatTempValue(hottest.temperature, hotIsF, 0)}${hotIsF ? '°F' : '°C'}`;
    DOM.kpiHottestCity.textContent = `${hottest.city} · ${hottest.condition}`;

    DOM.kpiCoolest.textContent = `${formatTempValue(coolest.temperature, coolIsF, 0)}${coolIsF ? '°F' : '°C'}`;
    DOM.kpiCoolestCity.textContent = `${coolest.city} · ${coolest.condition}`;

    DOM.kpiMeanTemp.textContent = `${meanCelsius.toFixed(1)}°C`;
  }

  const overrideCount = state.fahrenheitCityIds.size;
  DOM.kpiFahrenheitCount.textContent = `${overrideCount} ${overrideCount === 1 ? 'City' : 'Cities'}`;
  DOM.resetUnitsBtn.hidden = overrideCount === 0;
}

function renderComparisonDock() {
  const comparedCities = state.comparedCityIds
    .map((id) => getCityById(id))
    .filter(Boolean);

  if (comparedCities.length === 0) {
    DOM.comparisonDock.classList.add('is-hidden');
    DOM.comparisonDock.innerHTML = '';
    return;
  }

  DOM.comparisonDock.classList.remove('is-hidden');
  const tilesHtml = comparedCities
    .map((city) => {
      const isF = state.fahrenheitCityIds.has(city.id);
      const unit = isF ? '°F' : '°C';
      const tempText = formatTempValue(city.temperature, isF, 0);
      return `
        <div class="compare-tile">
          <div class="compare-tile-top">
            <div class="compare-city-meta">
              ${getWeatherIconSvg(city.condition, 28)}
              <div>
                <div class="compare-city-name">${escapeHtml(city.city)}</div>
                <div class="card-region">${escapeHtml(city.condition)}</div>
              </div>
            </div>
            <span class="compare-temp-main">${tempText}${unit}</span>
          </div>
          <div class="compare-metrics-row">
            <span class="compare-metric-chip">Hum ${city.humidity}%</span>
            <span class="compare-metric-chip">Wind ${city.windSpeed} km/h</span>
            <span class="compare-metric-chip">AQI ${city.aqi}</span>
            <span class="compare-metric-chip">UV ${city.uvIndex}</span>
          </div>
          <div class="compare-tile-actions">
            <button type="button" class="compare-inspect-btn" data-inspect-city="${escapeHtml(city.id)}">Inspect HUD</button>
            <button type="button" class="compare-remove-btn" data-remove-compare="${escapeHtml(city.id)}">Remove</button>
          </div>
        </div>
      `;
    })
    .join('');

  DOM.comparisonDock.innerHTML = `
    <div class="comparison-header">
      <div class="comparison-title-group">
        <h3 class="comparison-title">Multi-City Telemetry Comparison</h3>
        <span class="comparison-count-badge">${comparedCities.length} / ${MAX_COMPARE_CITIES} Selected</span>
      </div>
      <button type="button" id="clear-comparison-btn" class="comparison-clear-btn">Clear Dock</button>
    </div>
    <div class="comparison-cards">
      ${tilesHtml}
    </div>
  `;
}

function renderWeatherCards(sortedRecords) {
  if (sortedRecords.length === 0) {
    DOM.cardsStatusCaption.textContent = '0 stations match current filter';
    DOM.cardsContainer.innerHTML = `
      <div class="state-panel glass-panel" role="status">
        <div class="standby-radar-ring" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="42" height="42" fill="none">
            <circle cx="24" cy="24" r="19" stroke="rgba(125,211,252,0.3)" stroke-width="1.2" />
            <line class="radar-sweep-line" x1="24" y1="24" x2="24" y2="5" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" />
            <circle cx="24" cy="24" r="3" fill="#38bdf8" />
          </svg>
        </div>
        <h3 class="state-panel-title">No records found</h3>
        <p class="state-panel-copy">
          Atmospheric radar returned zero stations matching your active search query or weather condition filter.
        </p>
        <button type="button" id="reset-filters-btn" class="state-action-btn">Reset Search &amp; Filters</button>
      </div>
    `;
    return;
  }

  DOM.cardsStatusCaption.textContent = `Showing ${sortedRecords.length} of ${state.weatherRecords.length} commuter stations`;
  const isInitialLoad = !state.hasInitialCardsRendered;

  const cardsHtml = sortedRecords
    .map((record, index) => {
      const tier = getThermalTier(record.temperature);
      const isFahrenheit = state.fahrenheitCityIds.has(record.id);
      const tempValue = formatTempValue(record.temperature, isFahrenheit, 0);
      const unitLabel = isFahrenheit ? '°F' : '°C';
      const isSelected = state.selectedCityId === record.id;
      const isCompared = state.comparedCityIds.includes(record.id);
      const statusClass = getCommuteStatusClass(record.commuteStatus);

      const cityHtml = highlightSearchMatch(record.city, state.searchQuery);
      const conditionHtml = highlightSearchMatch(record.condition, state.searchQuery);

      return `
        <article
          class="weather-card ${tier.className}${isSelected ? ' is-selected' : ''}${isInitialLoad ? ' is-initial-enter' : ''}"
          tabindex="0"
          role="button"
          aria-pressed="${isSelected ? 'true' : 'false'}"
          aria-label="${escapeHtml(record.city)}, ${escapeHtml(record.country)}: ${tempValue}${unitLabel}, ${escapeHtml(record.condition)}"
          data-city-id="${escapeHtml(record.id)}"
          style="--stagger: ${index};"
        >
          <div class="card-glass-layer" aria-hidden="true"></div>

          <div class="card-header">
            <div class="card-location">
              <h3 class="card-city-name">${cityHtml}</h3>
              <span class="card-region">${escapeHtml(record.region)} · ${escapeHtml(record.country)}</span>
            </div>
            <div class="card-icon-wrap" aria-hidden="true">
              ${getWeatherIconSvg(record.condition, 36)}
            </div>
          </div>

          <div class="card-temp-row">
            <div class="card-temp-display">
              <span class="card-temp-value">${tempValue}</span>
              <span class="card-unit-pill${isFahrenheit ? ' is-fahrenheit' : ''}">${unitLabel}</span>
            </div>
            <span class="tier-pill">${tier.label}</span>
          </div>

          <div class="card-footer">
            <div class="card-condition-line">
              <span class="condition-badge">${conditionHtml}</span>
              <span class="commute-dot-label">
                <span class="commute-dot ${statusClass}" aria-hidden="true"></span>
                ${escapeHtml(record.commuteStatus)}
              </span>
            </div>

            <div class="card-metrics-strip">
              <span class="metric-pair">Humidity <span class="metric-val">${record.humidity}%</span></span>
              <span class="metric-pair">Wind <span class="metric-val">${record.windSpeed} km/h</span></span>
            </div>

            <div class="card-microbar">
              <span class="microbar-hint">Click: HUD · Dbl-Click: °C/°F</span>
              <button
                type="button"
                class="compare-toggle-btn${isCompared ? ' is-compared' : ''}"
                data-compare-id="${escapeHtml(record.id)}"
                aria-pressed="${isCompared ? 'true' : 'false'}"
              >
                ${isCompared ? '✓ Compared' : '+ Compare'}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  DOM.cardsContainer.innerHTML = cardsHtml;
  state.hasInitialCardsRendered = true;
  bindCardPointerEffects();
}

function updateCardSelectionInPlace() {
  DOM.cardsContainer.querySelectorAll('.weather-card').forEach((card) => {
    const isMatch = card.dataset.cityId === state.selectedCityId;
    card.classList.toggle('is-selected', isMatch);
    card.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
  });
}

function updateCardCompareButtonsInPlace() {
  DOM.cardsContainer.querySelectorAll('.compare-toggle-btn').forEach((btn) => {
    const isCompared = state.comparedCityIds.includes(btn.dataset.compareId);
    btn.classList.toggle('is-compared', isCompared);
    btn.setAttribute('aria-pressed', isCompared ? 'true' : 'false');
    btn.textContent = isCompared ? '✓ Compared' : '+ Compare';
  });
}

function toggleCompareCity(cityId) {
  const idx = state.comparedCityIds.indexOf(cityId);
  if (idx !== -1) {
    state.comparedCityIds.splice(idx, 1);
  } else {
    if (state.comparedCityIds.length >= MAX_COMPARE_CITIES) {
      state.comparedCityIds.shift();
    }
    state.comparedCityIds.push(cityId);
  }

  updateCardCompareButtonsInPlace();
  renderComparisonDock();
}

function bindCardPointerEffects() {
  if (!desktopPointerQuery.matches || prefersReducedMotionQuery.matches) return;

  DOM.cardsContainer.querySelectorAll('.weather-card').forEach((card) => {
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const normX = (x / rect.width - 0.5) * 2;
      const normY = (y / rect.height - 0.5) * 2;

      const tiltY = Math.max(-4, Math.min(4, normX * 4));
      const tiltX = Math.max(-4, Math.min(4, -normY * 4));

      card.style.setProperty('--mx', `${x.toFixed(1)}px`);
      card.style.setProperty('--my', `${y.toFixed(1)}px`);
      card.style.setProperty('--tilt-x', `${tiltX.toFixed(2)}deg`);
      card.style.setProperty('--tilt-y', `${tiltY.toFixed(2)}deg`);
    });

    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--tilt-x', '0deg');
      card.style.setProperty('--tilt-y', '0deg');
    });
  });
}

function refreshDashboard() {
  const filtered = getFilteredRecords();
  const sorted = getSortedRecords(filtered, state.sortMode);

  renderKpiRibbon(filtered);
  renderComparisonDock();
  renderWeatherCards(sorted);

  const selectedCity = state.selectedCityId ? getCityById(state.selectedCityId) : null;
  if (!selectedCity) {
    renderCitySpotlight(null);
  }
}

function syncSortControls(mode) {
  state.sortMode = mode;
  DOM.sortSelect.value = mode;
  DOM.quickSortPills.querySelectorAll('.sort-pill').forEach((pill) => {
    pill.classList.toggle('is-active', pill.dataset.sort === mode);
  });
  refreshDashboard();
}

function resetSearchAndFilters() {
  state.searchQuery = '';
  state.activeCondition = 'All';
  DOM.searchInput.value = '';
  DOM.searchClearBtn.hidden = true;

  DOM.conditionFilters.querySelectorAll('.filter-pill').forEach((pill) => {
    pill.classList.toggle('is-active', pill.dataset.condition === 'All');
  });

  refreshDashboard();
}

function startHudClock() {
  const updateClock = () => {
    DOM.hudClock.textContent = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };
  updateClock();
  window.setInterval(updateClock, 1000);
}

function bindEvents() {
  // Task 2: Live search input
  DOM.searchInput.addEventListener('input', (event) => {
    state.searchQuery = event.target.value;
    DOM.searchClearBtn.hidden = state.searchQuery.length === 0;
    refreshDashboard();
  });

  DOM.searchClearBtn.addEventListener('click', () => {
    state.searchQuery = '';
    DOM.searchInput.value = '';
    DOM.searchClearBtn.hidden = true;
    DOM.searchInput.focus();
    refreshDashboard();
  });

  // Keyboard shortcuts: '/' focuses search, 'Escape' clears search
  document.addEventListener('keydown', (event) => {
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

    if (event.key === '/' && !isTyping) {
      event.preventDefault();
      DOM.searchInput.focus();
    } else if (event.key === 'Escape' && document.activeElement === DOM.searchInput) {
      if (state.searchQuery) {
        state.searchQuery = '';
        DOM.searchInput.value = '';
        DOM.searchClearBtn.hidden = true;
        refreshDashboard();
      } else {
        DOM.searchInput.blur();
      }
    }
  });

  // Condition filter pills
  DOM.conditionFilters.addEventListener('click', (event) => {
    const pill = event.target.closest('.filter-pill');
    if (!pill) return;

    state.activeCondition = pill.dataset.condition || 'All';
    DOM.conditionFilters.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.classList.toggle('is-active', btn === pill);
    });
    refreshDashboard();
  });

  // Task 3: Sort select + quick-sort pills synchronization
  DOM.sortSelect.addEventListener('change', (event) => {
    syncSortControls(event.target.value);
  });

  DOM.quickSortPills.addEventListener('click', (event) => {
    const pill = event.target.closest('.sort-pill');
    if (!pill || !pill.dataset.sort) return;
    syncSortControls(pill.dataset.sort);
  });

  // Reset all °F overrides back to °C
  DOM.resetUnitsBtn.addEventListener('click', resetAllUnitsToCelsius);

  // Cards container delegation (Click -> Spotlight, Double-Click -> °C/°F, Compare, Retry/Reset)
  DOM.cardsContainer.addEventListener('click', (event) => {
    const retryBtn = event.target.closest('#retry-fetch-btn');
    if (retryBtn) {
      loadWeatherData();
      return;
    }

    const resetBtn = event.target.closest('#reset-filters-btn');
    if (resetBtn) {
      resetSearchAndFilters();
      return;
    }

    const compareBtn = event.target.closest('.compare-toggle-btn');
    if (compareBtn) {
      event.stopPropagation();
      toggleCompareCity(compareBtn.dataset.compareId);
      return;
    }

    const card = event.target.closest('.weather-card');
    if (card && card.dataset.cityId) {
      selectCity(card.dataset.cityId, { scrollOnMobile: true });
    }
  });

  DOM.cardsContainer.addEventListener('dblclick', (event) => {
    if (event.target.closest('.compare-toggle-btn')) {
      event.stopPropagation();
      return;
    }

    const card = event.target.closest('.weather-card');
    if (card && card.dataset.cityId) {
      event.preventDefault();
      toggleCityUnit(card.dataset.cityId);
    }
  });

  DOM.cardsContainer.addEventListener('keydown', (event) => {
    if (event.target.closest('button')) return;
    const card = event.target.closest('.weather-card');
    if (!card || !card.dataset.cityId) return;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectCity(card.dataset.cityId, { scrollOnMobile: true });
    }
  });

  // Spotlight unit toggle button
  DOM.cityDetails.addEventListener('click', (event) => {
    const unitBtn = event.target.closest('#spotlight-unit-toggle');
    if (unitBtn && unitBtn.dataset.cityId) {
      toggleCityUnit(unitBtn.dataset.cityId);
    }
  });

  // Comparison Dock controls
  DOM.comparisonDock.addEventListener('click', (event) => {
    if (event.target.closest('#clear-comparison-btn')) {
      state.comparedCityIds = [];
      updateCardCompareButtonsInPlace();
      renderComparisonDock();
      return;
    }

    const removeBtn = event.target.closest('[data-remove-compare]');
    if (removeBtn) {
      toggleCompareCity(removeBtn.dataset.removeCompare);
      return;
    }

    const inspectBtn = event.target.closest('[data-inspect-city]');
    if (inspectBtn) {
      selectCity(inspectBtn.dataset.inspectCity, { scrollOnMobile: true });
    }
  });

  // Ambient FX toggle
  DOM.toggleFxBtn.addEventListener('click', () => {
    state.fxEnabled = !state.fxEnabled;
    DOM.toggleFxBtn.classList.toggle('is-active', state.fxEnabled);
    DOM.toggleFxBtn.setAttribute('aria-pressed', String(state.fxEnabled));
    DOM.fxStateLabel.textContent = state.fxEnabled ? 'ON' : 'OFF';
    weatherEngine.setEnabled(state.fxEnabled);
  });

  // Web Audio Soundscape toggle (muted by default)
  DOM.toggleAudioBtn.addEventListener('click', async () => {
    const targetState = !state.audioEnabled;
    const active = await soundscape.setEnabled(targetState);
    state.audioEnabled = active;
    DOM.toggleAudioBtn.classList.toggle('is-active', active);
    DOM.toggleAudioBtn.setAttribute('aria-pressed', String(active));
    DOM.audioStateLabel.textContent = active ? 'ACTIVE' : 'MUTED';
  });

  // Live Open-Meteo city switcher & refresh
  DOM.liveCitySwitcher.addEventListener('click', (event) => {
    const pill = event.target.closest('.live-city-pill');
    if (pill && pill.dataset.liveCity) {
      fetchLivePulse(pill.dataset.liveCity);
    }
  });

  DOM.liveRefreshBtn.addEventListener('click', () => {
    fetchLivePulse(state.activeLiveCityKey);
  });

  // Respect dynamic OS reduced-motion preference changes
  prefersReducedMotionQuery.addEventListener('change', (event) => {
    if (event.matches) {
      state.fxEnabled = false;
      DOM.toggleFxBtn.classList.remove('is-active');
      DOM.toggleFxBtn.setAttribute('aria-pressed', 'false');
      DOM.fxStateLabel.textContent = 'OFF';
      weatherEngine.setEnabled(false);
    }
  });
}

function initApp() {
  DOM.toggleFxBtn.classList.toggle('is-active', state.fxEnabled);
  DOM.toggleFxBtn.setAttribute('aria-pressed', String(state.fxEnabled));
  DOM.fxStateLabel.textContent = state.fxEnabled ? 'ON' : 'OFF';

  applyAmbientAura(null);
  startHudClock();
  bindEvents();
  weatherEngine.start();
  loadWeatherData();
  fetchLivePulse('mumbai');
}

document.addEventListener('DOMContentLoaded', initApp);