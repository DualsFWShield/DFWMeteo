import {
  fetchWeather,
  placeFromUrl,
  placeKey,
  reversePlace,
  searchPlaces,
  writePlaceToUrl,
} from "./api.js";
import {
  aqiBar,
  aqiSparkline,
  cloudDonut,
  humidityDrop,
  modelSpreadChart,
  nowcastBars,
  precipBars,
  pressureGauge,
  sunArc,
  uvArc,
  visibilityBar,
  windCompass,
} from "./charts.js";
import {
  LOCALE_TAGS,
  aqiColor,
  aqiKey,
  clamp,
  compassPoint,
  escapeHtml,
  formatDateLong,
  formatDateShort,
  formatDaylight,
  formatHour,
  formatMonthDay,
  formatNumber,
  formatPercent,
  formatPrecip,
  formatPressure,
  formatTemp,
  formatTempValue,
  formatVisibility,
  formatWeekdayShort,
  formatWind,
  formatWindValue,
  pressureTrend,
  relativeTimeParts,
  tempValue,
  uvCategory,
  weatherGroup,
  weatherKey,
} from "./format.js";
import { t } from "./i18n.js";
import {
  handlePrecipInput,
  initPrecipMap,
  precipMapMarkup,
  recenterPrecip,
  retryPrecip,
  setPrecipFrame,
  togglePrecipPlay,
  zoomPrecip,
} from "./precip-map.js";
import {
  advisoryIcon,
  agreementRing,
  brandMark,
  dotMatrixText,
  modelGlyph,
  moonIcon,
  nothingMoonDotGlyph,
  nothingWeatherDotGlyph,
  pixelScallopPath,
  uiIcon,
  weatherGlyph,
} from "./icons.js";

const DEFAULT_PLACE = {
  name: "Brussels",
  country: "Belgium",
  countryCode: "BE",
  admin1: "Brussels-Capital",
  latitude: 50.8503,
  longitude: 4.3517,
};

const BELGIAN_CITIES = [
  { names: { en: "Brussels", fr: "Bruxelles", nl: "Brussel" }, latitude: 50.8503, longitude: 4.3517, admin1: "Brussels-Capital" },
  { names: { en: "Antwerp", fr: "Anvers", nl: "Antwerpen" }, latitude: 51.2194, longitude: 4.4025, admin1: "Flanders" },
  { names: { en: "Ghent", fr: "Gand", nl: "Gent" }, latitude: 51.0543, longitude: 3.7174, admin1: "Flanders" },
  { names: { en: "Liège", fr: "Liège", nl: "Luik" }, latitude: 50.6326, longitude: 5.5797, admin1: "Wallonia" },
  { names: { en: "Bruges", fr: "Bruges", nl: "Brugge" }, latitude: 51.2093, longitude: 3.2247, admin1: "Flanders" },
  { names: { en: "Namur", fr: "Namur", nl: "Namen" }, latitude: 50.4674, longitude: 4.8718, admin1: "Wallonia" },
  { names: { en: "Leuven", fr: "Louvain", nl: "Leuven" }, latitude: 50.8798, longitude: 4.7005, admin1: "Flanders" },
  { names: { en: "Charleroi", fr: "Charleroi", nl: "Charleroi" }, latitude: 50.4114, longitude: 4.4445, admin1: "Wallonia" },
  { names: { en: "Mechelen", fr: "Malines", nl: "Mechelen" }, latitude: 51.0259, longitude: 4.4776, admin1: "Flanders" },
  { names: { en: "Hasselt", fr: "Hasselt", nl: "Hasselt" }, latitude: 50.9307, longitude: 5.3378, admin1: "Flanders" },
  { names: { en: "Kortrijk", fr: "Courtrai", nl: "Kortrijk" }, latitude: 50.828, longitude: 3.2649, admin1: "Flanders" },
  { names: { en: "Ostend", fr: "Ostende", nl: "Oostende" }, latitude: 51.2154, longitude: 2.9287, admin1: "Flanders" },
];

const GLOBAL_CITIES = [
  { names: { en: "Paris", fr: "Paris", nl: "Parijs" }, country: "France", countryCode: "FR", admin1: "Île-de-France", latitude: 48.8566, longitude: 2.3522 },
  { names: { en: "Amsterdam", fr: "Amsterdam", nl: "Amsterdam" }, country: "Netherlands", countryCode: "NL", admin1: "North Holland", latitude: 52.3676, longitude: 4.9041 },
  { names: { en: "London", fr: "Londres", nl: "Londen" }, country: "United Kingdom", countryCode: "GB", admin1: "England", latitude: 51.5072, longitude: -0.1276 },
  { names: { en: "Berlin", fr: "Berlin", nl: "Berlijn" }, country: "Germany", countryCode: "DE", admin1: "Berlin", latitude: 52.52, longitude: 13.405 },
  { names: { en: "New York", fr: "New York", nl: "New York" }, country: "United States", countryCode: "US", admin1: "New York", latitude: 40.7128, longitude: -74.006 },
  { names: { en: "Tokyo", fr: "Tokyo", nl: "Tokio" }, country: "Japan", countryCode: "JP", admin1: "Tokyo", latitude: 35.6762, longitude: 139.6503 },
];

const STORAGE = {
  prefs: "dfwmeteo:prefs:v1",
  lastPlace: "dfwmeteo:last-place:v1",
  favorites: "dfwmeteo:favorites:v1",
  weatherPrefix: "dfwmeteo:weather:v1:",
};

const app = document.querySelector("#app");
const modalRoot = document.querySelector("#modal-root");
const toastRoot = document.querySelector("#toast-root");
const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
const SHORTCUT = isMac ? "⌘K" : "Ctrl K";

const state = {
  place: { ...DEFAULT_PLACE },
  weather: null,
  status: "booting",
  error: null,
  cached: false,
  refreshing: false,
  units: "metric",
  locale: "en",
  motion: "full",
  theme: "aurora",
  radarSource: "carto",
  favorites: [],
  hourlyView: "overview",
  hourlyMetric: "temp",
  hourlyWindow: 24,
  briefExpanded: false,
  nothingDaysExpanded: false,
  modal: null,
  modalTrigger: null,
  search: {
    query: "",
    results: [],
    loading: false,
    error: null,
    items: [],
    activeIndex: 0,
    controller: null,
    timer: null,
    locating: false,
  },
  requestSeq: 0,
  controller: null,
  lastFetchAt: 0,
  lastRenderedMinute: null,
};

function tr(key, vars = {}) {
  return t(state.locale, key, vars);
}

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage can be unavailable in private modes. */
  }
}

function detectBrowserLocale() {
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || "en"];
  for (const tag of candidates) {
    const short = String(tag || "").slice(0, 2).toLowerCase();
    if (["en", "fr", "nl"].includes(short)) return short;
  }
  return "en";
}

function loadPreferences() {
  const reduceMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const prefs = readStorage(STORAGE.prefs, {});
  const urlLanguage = new URLSearchParams(window.location.search).get("lang");
  state.locale = ["en", "fr", "nl"].includes(urlLanguage)
    ? urlLanguage
    : ["en", "fr", "nl"].includes(prefs.locale)
      ? prefs.locale
      : detectBrowserLocale();
  state.units = prefs.units === "imperial" ? "imperial" : "metric";
  state.motion =
    prefs.motion === "reduced" || prefs.motion === "full"
      ? prefs.motion
      : reduceMotion
        ? "reduced"
        : "full";
  const urlTheme = new URLSearchParams(window.location.search).get("theme");
  state.theme = ["aurora", "liquid-glass", "pixel", "nothing"].includes(urlTheme)
    ? urlTheme
    : ["aurora", "liquid-glass", "pixel", "nothing"].includes(prefs.theme)
      ? prefs.theme
      : "aurora";
  const urlRadar = new URLSearchParams(window.location.search).get("radar");
  state.radarSource = ["carto", "irm"].includes(urlRadar)
    ? urlRadar
    : ["carto", "irm"].includes(prefs.radarSource)
      ? prefs.radarSource
      : "carto";
  state.favorites = Array.isArray(readStorage(STORAGE.favorites, []))
    ? readStorage(STORAGE.favorites, []).filter(isValidPlace)
    : [];
  applyPreferences();
}

function savePreferences() {
  writeStorage(STORAGE.prefs, {
    units: state.units,
    locale: state.locale,
    motion: state.motion,
    theme: state.theme,
    radarSource: state.radarSource,
  });
}

function applyPreferences() {
  document.documentElement.lang = state.locale;
  document.documentElement.classList.toggle("reduce-motion", state.motion === "reduced");
  document.documentElement.dataset.theme = state.theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) {
    themeColor.setAttribute(
      "content",
      state.theme === "pixel"
        ? "#1d2554"
        : state.theme === "nothing"
          ? "#000000"
          : state.theme === "liquid-glass"
            ? "#081428"
            : "#070b14",
    );
  }
  window.DFWMeteoGlass?.syncTheme(state.theme);
}

function loadLastPlace() {
  const stored = readStorage(STORAGE.lastPlace, null);
  return isValidPlace(stored) ? stored : null;
}

function saveLastPlace(place) {
  writeStorage(STORAGE.lastPlace, place);
  syncNativeWidget(place, state.weather);
}

async function syncNativeWidget(place, weather) {
  if (!isCapacitorNative()) return;
  const widgetPlugin = window.Capacitor?.Plugins?.DFWMeteoWidget;
  if (!widgetPlugin?.updateWidget) return;

  try {
    const city = displayName(place) || place.name || "Bruxelles";
    const lat = String(place.latitude);
    const lon = String(place.longitude);
    const rawTemp = weather?.current?.temp ?? weather?.current?.temperature;
    const temp = rawTemp != null
      ? `${Math.round(tempValue(rawTemp, state.units))}°`
      : "--°";
    const condition = weather?.current?.code != null
      ? tr(`wx.${weatherKey(weather.current.code)}`)
      : "DFWMeteo";
    const today = weather?.daily?.[0];
    const maxVal = today?.max ?? today?.tempMax;
    const minVal = today?.min ?? today?.tempMin;
    const highLow = maxVal != null && minVal != null
      ? `Max ${Math.round(tempValue(maxVal, state.units))}° · Min ${Math.round(tempValue(minVal, state.units))}°`
      : "Max --° · Min --°";
    const agreement = weather?.meta?.agreement != null
      ? Math.round(weather.meta.agreement * 100)
      : (weather?.current?.agreement ?? 90);
    const consensus = `Consensus 12 modèles · ${agreement}%`;
    const updated = weather?.current?.time
      ? formatHour(weather.current.time, state.locale)
      : "En direct";
    const code = Number(weather?.current?.code ?? 0);
    const isDay = weather?.current?.isDay !== false;
    const feelsRaw = weather?.current?.apparent ?? rawTemp;
    const feelsLike = feelsRaw != null ? `${Math.round(tempValue(feelsRaw, state.units))}°` : "--°";
    const wind = weather?.current?.windSpeed != null ? formatWind(weather.current.windSpeed, state.units, state.locale) : "--";
    const precipProb = weather?.current?.precipitationProbability != null
      ? formatPercent(weather.current.precipitationProbability, state.locale)
      : "--%";

    await widgetPlugin.updateWidget({
      city,
      lat,
      lon,
      temp,
      condition,
      highLow,
      consensus,
      updated,
      code,
      isDay,
      units: state.units,
      theme: state.theme,
      feelsLike,
      wind,
      precipProb,
    });
  } catch (err) {
    console.warn("[dfwmeteo] Widget sync error:", err);
  }
}

function saveFavorites() {
  writeStorage(STORAGE.favorites, state.favorites);
}

function cacheKey(place) {
  return `${STORAGE.weatherPrefix}${placeKey(place)}`;
}

function loadWeatherCache(place) {
  const entry = readStorage(cacheKey(place), null);
  if (!entry?.payload || !Array.isArray(entry.payload.hourly)) return null;
  if (Date.now() - Number(entry.savedAt || 0) > 1000 * 60 * 60 * 36) return null;
  return entry.payload;
}

function saveWeatherCache(place, payload) {
  writeStorage(cacheKey(place), {
    savedAt: Date.now(),
    payload,
  });
  pruneWeatherCache();
}

function pruneWeatherCache() {
  try {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(STORAGE.weatherPrefix));
    if (keys.length <= 8) return;
    const entries = keys
      .map((key) => {
        const parsed = readStorage(key, null);
        return { key, savedAt: Number(parsed?.savedAt || 0) };
      })
      .sort((a, b) => a.savedAt - b.savedAt);
    for (const entry of entries.slice(0, entries.length - 8)) {
      localStorage.removeItem(entry.key);
    }
  } catch {
    /* best effort */
  }
}

/* ------------------------------------------------------------------ */
/* Places & helpers                                                    */
/* ------------------------------------------------------------------ */

function isValidPlace(place) {
  return Boolean(
    place &&
      Number.isFinite(Number(place.latitude)) &&
      Number.isFinite(Number(place.longitude)) &&
      typeof place.name === "string",
  );
}

function formatAdminName(admin) {
  if (!admin) return "";
  const clean = String(admin).trim();
  const regionMatch = clean.match(/^([^,]+),\s*(Région|Province|Gewest)$/i);
  if (regionMatch) return `${regionMatch[2]} ${regionMatch[1]}`;
  const brabantMatch = clean.match(/^([^,]+),\s*(Brabant)$/i);
  if (brabantMatch) return `${brabantMatch[2]} ${brabantMatch[1]}`;
  return clean;
}

function normalisePlace(place) {
  return {
    ...place,
    name: String(place.name || "Selected location").slice(0, 120),
    country: String(place.country || ""),
    countryCode: String(place.countryCode || "").toUpperCase().slice(0, 3),
    latitude: Number(place.latitude),
    longitude: Number(place.longitude),
    admin1: formatAdminName(place.admin1) || undefined,
  };
}

function presetForPlace(place) {
  const all = [...BELGIAN_CITIES, ...GLOBAL_CITIES];
  return (
    all.find(
      (city) =>
        Math.abs(Number(city.latitude) - Number(place.latitude)) < 0.025 &&
        Math.abs(Number(city.longitude) - Number(place.longitude)) < 0.025 &&
        (!city.countryCode || city.countryCode === place.countryCode),
    ) || null
  );
}

function displayName(place) {
  const preset = presetForPlace(place);
  return preset?.names?.[state.locale] || place.name;
}

function presetPlace(city) {
  return normalisePlace({
    name: city.names[state.locale] || city.names.en,
    country: city.country || "Belgium",
    countryCode: city.countryCode || "BE",
    admin1: city.admin1,
    latitude: city.latitude,
    longitude: city.longitude,
  });
}

function countryLabel(place) {
  if (!place?.countryCode) return place?.country || "";
  try {
    return (
      new Intl.DisplayNames([LOCALE_TAGS[state.locale] || "en-GB"], { type: "region" }).of(
        place.countryCode,
      ) || place.country
    );
  } catch {
    return place.country || place.countryCode;
  }
}

function isSamePlace(a, b) {
  return Boolean(a && b && placeKey(a) === placeKey(b));
}

function isFavorite(place) {
  return state.favorites.some((favorite) => isSamePlace(favorite, place));
}

function placeLocationLabel(place) {
  const country = countryLabel(place);
  const rawAdmin = place.admin1 && place.admin1 !== place.name ? place.admin1 : "";
  const admin = formatAdminName(rawAdmin);
  return admin ? `${admin} · ${country}` : country;
}

function safeTimezone(weather) {
  return weather?.meta?.timezone && weather.meta.timezone !== "auto"
    ? weather.meta.timezone
    : undefined;
}

function localTimeParts(weather) {
  const timeZone = safeTimezone(weather);
  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    }).format(new Date());
    const [hour, minute] = formatted.split(":");
    return { hour: hour === "24" ? "00" : hour, minute, minutes: Number(hour) * 60 + Number(minute) };
  } catch {
    const now = new Date();
    return {
      hour: String(now.getHours()).padStart(2, "0"),
      minute: String(now.getMinutes()).padStart(2, "0"),
      minutes: now.getHours() * 60 + now.getMinutes(),
    };
  }
}

function localClock(weather) {
  const parts = localTimeParts(weather);
  return `${parts.hour}:${parts.minute}`;
}

function localDateLabel(weather) {
  try {
    return new Intl.DateTimeFormat(LOCALE_TAGS[state.locale] || "en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: safeTimezone(weather),
    }).format(new Date());
  } catch {
    return formatDateLong(new Date(), state.locale);
  }
}

function relativeUpdated(weather) {
  const parts = relativeTimeParts(weather.meta.generatedAt);
  if (parts.unit === "now") return tr("common.justNow");
  const unitKey = `${parts.unit}sAgo`;
  return tr(`common.${unitKey}`, { n: parts.value });
}

function updatedLabel(weather) {
  const relative = relativeUpdated(weather);
  if (state.cached) return `${tr("common.cached")} · ${relative}`;
  return tr("hero.updated", { time: relative });
}

function modeLabel() {
  return state.cached ? tr("common.cached") : tr("common.live");
}

function confidenceLevel(score) {
  if (score >= 82) return "High";
  if (score >= 68) return "Moderate";
  return "Low";
}

function confidenceClass(score) {
  if (score >= 82) return "high";
  if (score >= 68) return "moderate";
  return "low";
}

function confidenceColor(score) {
  if (score >= 82) return "#bfe9db";
  if (score >= 68) return "#f2d18a";
  return "#f0a08a";
}

function localeNumber(value, digits = 1, locale = state.locale) {
  return formatNumber(value, locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatDelta(celsius, units = state.units, locale = state.locale, digits = 1) {
  if (celsius == null || Number.isNaN(Number(celsius))) return "—";
  const value = units === "imperial" ? (Number(celsius) * 9) / 5 : Number(celsius);
  const rounded = Number(value.toFixed(digits));
  if (Math.abs(rounded) < 0.05) return `0°`;
  return `${rounded > 0 ? "+" : "−"}${localeNumber(Math.abs(rounded), digits, locale)}°`;
}

function formatAbsDelta(celsius, units = state.units, locale = state.locale, digits = 1) {
  if (celsius == null || Number.isNaN(Number(celsius))) return "—";
  const value = units === "imperial" ? (Number(celsius) * 9) / 5 : Number(celsius);
  return `${formatNumber(Math.abs(value), locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}°`;
}

function weightRegionLabel() {
  const code = state.place.countryCode;
  if (code === "BE") return tr("method.priorBelgium");
  if (["US", "CA", "MX", "GL"].includes(code)) return tr("method.priorNorthAmerica");
  if (["FR", "NL", "LU", "DE", "GB", "IE", "CH", "AT", "DK"].includes(code)) {
    return tr("method.priorEurope");
  }
  if (
    [
      "JP",
      "CN",
      "KR",
      "IN",
      "PK",
      "BD",
      "TH",
      "VN",
      "SG",
      "ID",
      "PH",
      "TW",
      "HK",
      "MY",
      "SA",
      "AE",
      "IL",
      "TR",
    ].includes(code)
  ) {
    return tr("method.priorAsia");
  }
  return tr("method.priorGlobal");
}

function localTimeFromIso(iso, weather) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(LOCALE_TAGS[state.locale] || "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: safeTimezone(weather),
    }).format(new Date(iso));
  } catch {
    return formatHour(String(iso).includes("T") ? iso : "");
  }
}

function niceAxisStep(rawStep) {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exponent = Math.floor(Math.log10(rawStep));
  const fraction = rawStep / 10 ** exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * 10 ** exponent;
}

function signedNumber(value, digits = 1) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  const rounded = Number(value.toFixed(digits));
  if (Math.abs(rounded) < 0.05) return "0";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(digits)}`;
}

function temperatureUnit() {
  return state.units === "imperial" ? "°F" : "°C";
}

function windUnit() {
  return state.units === "imperial" ? "mph" : "km/h";
}

function currentCondition(weather) {
  return tr(`wx.${weatherKey(weather.current.code)}`);
}

function dayCondition(day) {
  return tr(`wx.${weatherKey(day.code)}`);
}

function conditionTone(group) {
  if (group === "clear") return "clear";
  if (group === "rain" || group === "drizzle" || group === "thunder") return "rain";
  if (group === "snow") return "snow";
  if (group === "fog") return "fog";
  if (group === "partly") return "partly";
  return "cloudy";
}

function dayName(date, index) {
  if (index === 0) return tr("common.today");
  if (index === 1) return tr("common.tomorrow");
  return formatWeekdayShort(date, state.locale);
}

function durationShort(seconds) {
  return formatDaylight(seconds, state.locale);
}

function clockToMinutes(iso) {
  const match = String(iso || "").match(/T(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function formatDurationFromNow(nowMinutes, targetMinutes) {
  let minutes = targetMinutes - nowMinutes;
  if (minutes <= 0) minutes += 1440;
  return durationShort(minutes * 60);
}

function weatherMode(weather) {
  return state.cached || weather.meta.mode === "cache" ? "cached" : "live";
}

function sourceCount(weather) {
  return weather.sources?.filter((source) => source.available).length || weather.meta.modelCount || 0;
}

function activeSources(weather) {
  return (weather.sources || [])
    .filter((source) => source.available)
    .sort((a, b) => b.influence - a.influence);
}

function average(values) {
  const valid = values.filter((value) => value != null && Number.isFinite(value));
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null;
}

function maxBy(values, accessor) {
  return values.reduce((best, item) => {
    if (!best) return item;
    return (accessor(item) ?? -Infinity) > (accessor(best) ?? -Infinity) ? item : best;
  }, null);
}

function formatPlaceCoords(place) {
  const lat = `${localeNumber(Math.abs(place.latitude), 2)}°${place.latitude >= 0 ? "N" : "S"}`;
  const lon = `${localeNumber(Math.abs(place.longitude), 2)}°${place.longitude >= 0 ? "E" : "W"}`;
  return `${lat}, ${lon}`;
}

/* ------------------------------------------------------------------ */
/* Derived content: advisories, brief, model insight                   */
/* ------------------------------------------------------------------ */

function buildAdvisories(weather) {
  const items = [];
  const next24 = weather.hourly.slice(0, 24);
  const today = weather.daily[0];
  const maxGust = Math.max(...next24.map((hour) => hour.windGust ?? 0), 0);
  const maxWind = Math.max(...next24.map((hour) => hour.windSpeed ?? 0), 0);
  const totalPrecip = today?.precipitationSum ?? 0;
  const uvMax = today?.uvMax ?? 0;
  const aqi = weather.airQuality?.aqi ?? 0;
  const hasThunder = next24.slice(0, 12).some((hour) => weatherGroup(hour.code) === "thunder");
  const iceRisk = (today?.min ?? 99) <= 0.5 && totalPrecip >= 0.2;
  const officialWarnings = weather.official?.warnings ?? [];

  if (officialWarnings.length) {
    items.push({
      type: "official",
      title: tr("alerts.official"),
      body: officialWarnings[0].title || tr("alerts.officialBody"),
      severe: true,
      official: true,
    });
  }
  if (hasThunder) {
    items.push({ type: "thunder", title: tr("alerts.thunder"), body: tr("alerts.thunderBody") });
  }
  if (maxGust >= 75) {
    items.push({
      type: "wind",
      title: tr("alerts.wind"),
      body: tr("alerts.windBody", { value: formatWind(maxGust, state.units, state.locale) }),
      severe: maxGust >= 95,
    });
  }
  if (iceRisk) {
    items.push({ type: "ice", title: tr("alerts.ice"), body: tr("alerts.iceBody") });
  }
  if (totalPrecip >= 20) {
    items.push({
      type: "rain",
      title: tr("alerts.rain"),
      body: tr("alerts.rainBody", { value: formatPrecip(totalPrecip, state.units, state.locale) }),
    });
  }
  if ((today?.max ?? 0) >= 30) {
    items.push({
      type: "heat",
      title: tr("alerts.heat"),
      body: tr("alerts.heatBody", { value: formatTemp(today.max, state.units, state.locale) }),
    });
  }
  if ((today?.min ?? 99) <= -3) {
    items.push({
      type: "cold",
      title: tr("alerts.cold"),
      body: tr("alerts.coldBody", { value: formatTemp(today.min, state.units, state.locale) }),
    });
  }
  if (uvMax >= 7) {
    items.push({
      type: "uv",
      title: tr("alerts.uv"),
      body: tr("alerts.uvBody", { value: localeNumber(uvMax, 1) }),
    });
  }
  if (aqi >= 60) {
    items.push({
      type: "air",
      title: tr("alerts.air"),
      body: tr("alerts.airBody", { value: Math.round(aqi) }),
    });
  }

  return { items: items.slice(0, 4), maxWind, maxGust };
}

function buildBrief(weather) {
  const next12 = weather.hourly.slice(0, 12);
  const future = next12.slice(1);
  const group = weatherGroup(weather.current.code);
  const wetHour = future.find(
    (hour) => hour.precipitationProbability >= 48 || hour.precipitation >= 0.12,
  );
  const maxWind = Math.max(...next12.map((hour) => hour.windSpeed ?? 0), 0);
  const maxGust = Math.max(...next12.map((hour) => hour.windGust ?? 0), 0);
  const spread = weather.current.spread ?? 0;
  const confidence = weather.current.agreement || 0;
  const level = confidenceLevel(confidence);
  const spreadLabel = formatDelta(spread);
  const tempLabel = formatTemp(weather.current.temp, state.units, state.locale);
  const condition = tr(`briefWx.${group}`);
  const agreement = tr(`brief.agreement${level}`);
  const sentences = [tr("brief.condition", { condition, temp: tempLabel }), tr("brief.agreement", { label: agreement, spread: spreadLabel })];

  if (wetHour) {
    sentences.push(
      tr("brief.rain", {
        time: formatHour(wetHour.time),
        prob: formatPercent(wetHour.precipitationProbability, state.locale),
      }),
    );
  } else {
    sentences.push(tr("brief.noRain"));
  }
  if (maxWind >= 24) {
    sentences.push(tr("brief.wind", { wind: formatWind(maxWind, state.units, state.locale) }));
  }

  let headlineKey = "brief.headline.mixed";
  if (wetHour && wetHour.precipitationProbability >= 55) headlineKey = "brief.headline.rain";
  else if (group === "thunder") headlineKey = "brief.headline.thunder";
  else if (group === "snow") headlineKey = "brief.headline.snow";
  else if (maxWind >= 38) headlineKey = "brief.headline.wind";
  else if (group === "clear") headlineKey = "brief.headline.clear";
  else if (group === "cloudy" || group === "partly") headlineKey = "brief.headline.cloudy";
  else if (group === "fog") headlineKey = "brief.headline.fog";

  const temps = next12.map((hour) => hour.temp);
  const largestSpread = maxBy(next12, (hour) => hour.spread);
  return {
    headline: tr(headlineKey),
    body: sentences.join(" "),
    wetHour,
    maxWind,
    maxGust,
    spread,
    confidence,
    group,
    tempMin: Math.min(...temps),
    tempMax: Math.max(...temps),
    largestSpread,
  };
}

function modelInsight(weather) {
  const next24 = weather.hourly.slice(0, 24);
  const largest = maxBy(next24, (hour) => hour.spread);
  const sources = activeSources(weather);
  const closest = [...sources].sort(
    (a, b) => Math.abs(a.deviation ?? 99) - Math.abs(b.deviation ?? 99),
  )[0];
  let text = "";
  if (largest && largest.spread >= 0.7) {
    text = tr("models.largestSpread", {
      time: formatHour(largest.time),
      spread: formatDelta(largest.spread),
    });
    if (closest) {
      text += ` · ${closest.shortName} ${tr("models.closest").toLowerCase()} (${formatDelta(closest.deviation ?? 0)})`;
    }
  } else {
    text = tr("models.noDivergence");
  }
  return { largest, closest, text };
}

/* ------------------------------------------------------------------ */
/* Boot / skeleton / error                                             */
/* ------------------------------------------------------------------ */

function updateBootText() {
  const bootText = document.querySelector(".boot-text");
  if (!bootText) return;
  bootText.textContent = tr("loading.models");
  const boot = document.querySelector(".boot");
  if (boot) boot.dataset.place = displayName(state.place);
}

function brandWordmark() {
  return `<span class="brand-name" aria-label="DFWMeteo"><b>DFW</b><em>Meteo</em><span class="brand-radar" aria-hidden="true"><span></span><span></span></span></span>`;
}

function renderSkeleton() {
  const place = state.place;
  app.innerHTML = `${headerMarkup()}
    <main id="main" class="shell shell--loading" aria-busy="true">
      <section class="skeleton-hero">
        <div class="skeleton skeleton-eyebrow"></div>
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-sub"></div>
        <div class="skeleton-temp"></div>
        <div class="skeleton-orbit"></div>
        <div class="skeleton-row"><span></span><span></span><span></span><span></span></div>
      </section>
      <div class="skeleton-grid">
        <div class="skeleton-panel skeleton-panel--wide"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div><div class="skeleton skeleton-block"></div></div>
        <div class="skeleton-panel skeleton-panel--side"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-block"></div></div>
        <div class="skeleton-panel skeleton-panel--wide"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-rail"></div></div>
      </div>
      <p class="skeleton-note">${escapeHtml(
        tr("loading.place", { place: displayName(place) }),
      )}</p>
    </main>`;
  updateRefreshButton();
}

function renderError(error) {
  if (error) console.error("[dfwmeteo]", error);
  app.innerHTML = `${headerMarkup()}
    <main id="main" class="shell error-shell">
      <section class="error-card">
        <div class="error-orbit">${brandMark(58)}</div>
        <p class="eyebrow">${escapeHtml(tr("error.eyebrow"))} · ${escapeHtml(
          displayName(state.place),
        )}</p>
        <h1>${escapeHtml(tr("error.title"))}</h1>
        <p>${escapeHtml(tr("error.body"))}</p>
        <div class="error-actions">
          <button class="button button--primary" data-action="retry">${uiIcon("refresh", 17)} ${escapeHtml(
            tr("error.retry"),
          )}</button>
          <button class="button button--ghost" data-action="search">${uiIcon("search", 17)} ${escapeHtml(
            tr("error.search"),
          )}</button>
        </div>
        <p class="error-hint">${escapeHtml(
          navigator.onLine === false ? tr("error.offline") : tr("footer.legal"),
        )}</p>
      </section>
    </main>
    ${footerMarkup()}`;
}

/* ------------------------------------------------------------------ */
/* Header & hero                                                       */
/* ------------------------------------------------------------------ */

function headerMarkup() {
  const name = displayName(state.place);
  const country = countryLabel(state.place);
  const unitLabel = state.units === "imperial" ? "°F" : "°C";
  const unitTitle = state.units === "imperial" ? tr("nav.switchToC") : tr("nav.switchToF");

  if (state.theme === "nothing") {
    return `<header class="topbar topbar--nothing">
      <div class="topbar-inner">
        <button class="icon-button nothing-nav-btn" data-action="search" aria-label="${escapeHtml(tr("nav.search"))}">
          ${uiIcon("menu", 20)}
        </button>
        <button class="nothing-place-btn" data-action="search" aria-label="${escapeHtml(tr("nav.search"))} — ${escapeHtml(name)}">
          ${uiIcon("navArrow", 15)}
          <span>${escapeHtml(name)}</span>
        </button>
        <button class="icon-button nothing-settings-btn" data-action="open-switcher" aria-label="DFWApps" title="Suite DFWApps">
          <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M 11 3.2 C 11 2.85 10.7 2.65 10.35 2.75 L 4.6 4.45 C 3.9 4.66 3.5 5.28 3.5 6.0 V 9.8 C 3.5 10.46 4.04 11 4.7 11 H 9.8 C 10.46 11 11 10.46 11 9.8 Z"/><path d="M 13 3.2 C 13 2.85 13.3 2.65 13.65 2.75 L 19.4 4.45 C 20.1 4.66 20.5 5.28 20.5 6.0 V 9.8 C 20.5 10.46 19.96 11 19.3 11 H 14.2 C 13.54 11 13 10.46 13 9.8 Z" opacity="0.72"/><path d="M 3.5 14.2 C 3.5 13.54 4.04 13 4.7 13 H 9.8 C 10.46 13 11 13.54 11 14.2 V 20.2 C 11 20.85 10.32 21.24 9.75 20.92 C 5.85 18.72 3.5 16.45 3.5 14.2 Z" opacity="0.72"/><path d="M 20.5 14.2 C 20.5 13.54 19.96 13 19.3 13 H 14.2 C 13.54 13 13 13.54 13 14.2 V 20.2 C 13 20.85 13.68 21.24 14.25 20.92 C 18.15 18.72 20.5 16.45 20.5 14.2 Z"/></svg>
        </button>
        <button class="icon-button nothing-settings-btn" data-action="settings" aria-label="${escapeHtml(tr("nav.settings"))}" title="${escapeHtml(tr("nav.settings"))}">
          ${uiIcon("settings", 20)}
        </button>
      </div>
    </header>`;
  }
  return `<header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="./" data-action="home" aria-label="DFWMeteo — ${escapeHtml(
        tr("app.tagline"),
      )}">
        <span class="brand-symbol">${brandMark(32)}</span>
        <span class="brand-copy">${brandWordmark()}<small>${escapeHtml(
          tr("app.tagline"),
        )}</small></span>
      </a>
      <button class="place-pill" data-action="search" aria-label="${escapeHtml(
        tr("nav.search"),
      )} — ${escapeHtml(name)}">
        ${uiIcon("pin", 15)}
        <span><b>${escapeHtml(name)}</b><small>${escapeHtml(country)}</small></span>
        ${uiIcon("chevronDown", 13)}
      </button>
      <div class="topbar-actions">
        <button class="search-button" data-action="search" aria-label="${escapeHtml(
          tr("nav.search"),
        )}">
          ${uiIcon("search", 16)}<span>${escapeHtml(tr("nav.searchShort"))}</span><kbd>${SHORTCUT}</kbd>
        </button>
        <button class="unit-button" data-action="toggle-units" aria-label="${escapeHtml(
          unitTitle,
        )}" title="${escapeHtml(unitTitle)}">${unitLabel}</button>
        <button class="icon-button share-button" data-action="copy-link" aria-label="${escapeHtml(
          tr("footer.share"),
        )}" title="${escapeHtml(tr("footer.share"))}">${uiIcon("share", 17)}</button>
        <button class="icon-button" data-action="open-switcher" aria-label="DFWApps" title="Suite DFWApps">
          <svg class="ui-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M 11 3.2 C 11 2.85 10.7 2.65 10.35 2.75 L 4.6 4.45 C 3.9 4.66 3.5 5.28 3.5 6.0 V 9.8 C 3.5 10.46 4.04 11 4.7 11 H 9.8 C 10.46 11 11 10.46 11 9.8 Z"/><path d="M 13 3.2 C 13 2.85 13.3 2.65 13.65 2.75 L 19.4 4.45 C 20.1 4.66 20.5 5.28 20.5 6.0 V 9.8 C 20.5 10.46 19.96 11 19.3 11 H 14.2 C 13.54 11 13 10.46 13 9.8 Z" opacity="0.72"/><path d="M 3.5 14.2 C 3.5 13.54 4.04 13 4.7 13 H 9.8 C 10.46 13 11 13.54 11 14.2 V 20.2 C 11 20.85 10.32 21.24 9.75 20.92 C 5.85 18.72 3.5 16.45 3.5 14.2 Z" opacity="0.72"/><path d="M 20.5 14.2 C 20.5 13.54 19.96 13 19.3 13 H 14.2 C 13.54 13 13 13.54 13 14.2 V 20.2 C 13 20.85 13.68 21.24 14.25 20.92 C 18.15 18.72 20.5 16.45 20.5 14.2 Z"/></svg>
        </button>
        <button class="icon-button" data-action="settings" aria-label="${escapeHtml(
          tr("nav.settings"),
        )}" title="${escapeHtml(tr("nav.settings"))}">${uiIcon("settings", 18)}</button>
        <button class="icon-button refresh-button ${state.refreshing ? "is-spinning" : ""}" data-action="refresh" aria-label="${escapeHtml(
          tr("nav.refresh"),
        )}" title="${escapeHtml(tr("nav.refresh"))}">
          ${uiIcon("refresh", 18)}
        </button>
      </div>
    </div>
  </header>`;
}

function favoritesBarMarkup() {
  if (!state.favorites.length) return "";
  const currentInFavs = state.favorites.some((fav) => isSamePlace(fav, state.place));
  const chips = state.favorites
    .map((fav, idx) => {
      const active = isSamePlace(fav, state.place);
      return `<button class="fav-chip ${active ? "is-active" : ""}" data-action="quick-place" data-fav-index="${idx}" aria-pressed="${active}">
        ${uiIcon("star", 12)}
        <span>${escapeHtml(displayName(fav))}</span>
      </button>`;
    })
    .join("");
  const currentChip = !currentInFavs
    ? `<button class="fav-chip is-active is-current" data-action="toggle-favorite" title="${escapeHtml(
        tr("hero.addFavorite"),
      )}">
        ${uiIcon("pin", 12)}
        <span>${escapeHtml(displayName(state.place))}</span>
      </button>`
    : "";
  return `<nav class="favorites-bar" aria-label="${escapeHtml(tr("search.favorites"))}">
    <div class="favorites-rail">
      ${currentChip}
      ${chips}
      <button class="fav-chip fav-chip--add" data-action="search" aria-label="${escapeHtml(
        tr("favorites.add"),
      )}" title="${escapeHtml(tr("favorites.add"))}">
        ${uiIcon("plus", 12)}
        <span>${escapeHtml(tr("favorites.add"))}</span>
      </button>
    </div>
  </nav>`;
}

function starsMarkup(weather) {
  let seed = Math.abs(
    Math.floor(Number(weather.location.latitude) * 1000) ^
      Math.floor(Number(weather.location.longitude) * 1000) ^
      714,
  );
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const isMobile = typeof window !== "undefined" && window.innerWidth <= 768;
  const count = weather.current.isDay ? (isMobile ? 14 : 26) : (isMobile ? 32 : 58);
  const stars = Array.from({ length: count }, (_, index) => {
    const x = (random() * 100).toFixed(2);
    const y = (random() * 100).toFixed(2);
    const size = (random() * 1.4 + 0.55).toFixed(2);
    const opacity = (random() * 0.5 + 0.22).toFixed(2);
    const delay = (random() * 7).toFixed(1);
    const duration = (random() * 4 + 3).toFixed(1);
    return `<i class="star" style="--x:${x}%;--y:${y}%;--s:${size}px;--o:${opacity};--d:${duration}s;--delay:-${delay}s"></i>`;
  }).join("");
  return `<div class="hero-stars" aria-hidden="true">${stars}<i class="star star--bright" style="--x:71%;--y:22%;--s:2.1px;--o:.9;--d:5.4s"></i><i class="shooting-star" style="--x:66%;--y:20%"></i></div>`;
}

function particlesMarkup(group) {
  if (group === "rain" || group === "drizzle" || group === "thunder") {
    const drops = Array.from({ length: group === "drizzle" ? 14 : 30 }, (_, index) => {
      const x = ((index * 37.17) % 100).toFixed(2);
      const delay = ((index * 0.21) % 2.4).toFixed(2);
      const duration = (0.7 + ((index * 0.13) % 0.7)).toFixed(2);
      const length = 8 + ((index * 3) % 16);
      return `<i style="--x:${x}%;--delay:-${delay}s;--dur:${duration}s;--len:${length}px"></i>`;
    }).join("");
    return `<div class="rain-layer" aria-hidden="true">${drops}</div>`;
  }
  if (group === "snow") {
    const flakes = Array.from({ length: 28 }, (_, index) => {
      const x = ((index * 41.3) % 100).toFixed(2);
      const delay = ((index * 0.37) % 8).toFixed(2);
      const duration = (5 + ((index * 0.23) % 5)).toFixed(2);
      const size = 2 + ((index * 1.7) % 4);
      return `<i style="--x:${x}%;--delay:-${delay}s;--dur:${duration}s;--s:${size}px"></i>`;
    }).join("");
    return `<div class="snow-layer" aria-hidden="true">${flakes}</div>`;
  }
  if (group === "fog") {
    return `<div class="fog-layer" aria-hidden="true"><i></i><i></i><i></i></div>`;
  }
  return "";
}

function heroMarkup(weather) {
  const group = weatherGroup(weather.current.code);
  const tone = conditionTone(group);
  const confidence = weather.current.agreement || 0;
  const isDay = weather.current.isDay;
  const windDir = compassPoint(weather.current.windDirection, state.locale);
  const hasEdge = confidence >= 82 ? "high" : confidence >= 68 ? "moderate" : "low";
  const starMarkup = starsMarkup(weather);
  const currentPrecip = formatPercent(weather.current.precipitationProbability, state.locale);
  const local = localTimeParts(weather);

  if (state.theme === "pixel") {
    return `<section class="hero hero--pixel hero--${tone} ${isDay ? "is-day" : "is-night"}" aria-labelledby="hero-city">
      <div class="hero-atmosphere" aria-hidden="true">
        ${starMarkup}
        <span class="pixel-sparkle pixel-sparkle--1"></span>
        <span class="pixel-sparkle pixel-sparkle--2"></span>
        <span class="pixel-sparkle pixel-sparkle--3"></span>
        ${particlesMarkup(group)}
      </div>
      <div class="hero-inner hero-inner--pixel">
        <p class="pixel-location-sub">
          <i class="status-dot status-dot--${weatherMode(weather)}"></i>
          <span>${escapeHtml(placeLocationLabel(state.place))}</span>
          <span class="dot-sep">·</span>
          <span data-live-clock>${local.hour}:${local.minute}</span>
        </p>
        <div class="pixel-hero-top">
          <h1 id="hero-city" class="pixel-city-title">${escapeHtml(displayName(state.place))}</h1>
          <button class="favorite-button ${isFavorite(state.place) ? "is-favorite" : ""}" data-action="toggle-favorite" aria-label="${escapeHtml(
            isFavorite(state.place) ? tr("hero.removeFavorite") : tr("hero.addFavorite"),
          )}">${uiIcon("star", 18)}</button>
        </div>
        <p class="pixel-condition">${escapeHtml(currentCondition(weather))}</p>
        <div class="pixel-temp-row">
          <span class="pixel-temp-number">${escapeHtml(
            formatTempValue(weather.current.temp, state.units, state.locale),
          )}°</span>
          <span class="pixel-temp-glyph">${weatherGlyph(
            weather.current.code,
            isDay,
            "lg",
            "",
            currentCondition(weather),
          )}</span>
        </div>
        <div class="pixel-feels-row">
          <span class="pixel-feels">${escapeHtml(
            `${tr("common.feels")} ${formatTemp(weather.current.apparent, state.units, state.locale)}`,
          )}</span>
          <span class="pixel-highlow">${escapeHtml(
            `${tr("common.high")} ${formatTemp(weather.current.high, state.units, state.locale)} · ${tr("common.low")} ${formatTemp(weather.current.low, state.units, state.locale)}`,
          )}</span>
        </div>
        <div class="pixel-quick-stats">
          <div class="pixel-quick-chip">
            ${uiIcon("wind", 14)}
            <span><b>${escapeHtml(formatWindValue(weather.current.windSpeed, state.units, state.locale))} ${windUnit()}</b> · ${escapeHtml(windDir)}</span>
          </div>
          <div class="pixel-quick-chip">
            ${uiIcon("droplet", 14)}
            <span><b>${currentPrecip}</b> ${escapeHtml(tr("hourly.rain").toLowerCase())}</span>
          </div>
          <div class="pixel-quick-chip">
            ${uiIcon("waves", 14)}
            <span><b>${Math.round(weather.current.humidity)}%</b> ${escapeHtml(tr("details.humidity").toLowerCase())}</span>
          </div>
          <div class="pixel-quick-chip">
            ${uiIcon("sun", 14)}
            <span><b>UV ${localeNumber(weather.current.uvIndex || 0, 1)}</b></span>
          </div>
        </div>
        <div class="pixel-hero-pills">
          <button class="model-pill" data-action="scroll-models">
            ${modelGlyph(14)}
            <span>${escapeHtml(tr("hero.consensus", { n: sourceCount(weather) }))}</span>
            <i>${confidence}%</i>
          </button>
          <span class="updated-pill ${state.refreshing ? "is-updating" : ""}" data-updated>${escapeHtml(
            state.refreshing ? tr("common.updating") : updatedLabel(weather),
          )}</span>
        </div>
      </div>
    </section>`;
  }

  if (state.theme === "nothing") {
    const tempNum = formatTempValue(weather.current.temp, state.units, state.locale);
    const lowNum = formatTempValue(weather.current.low, state.units, state.locale);
    const highNum = formatTempValue(weather.current.high, state.units, state.locale);
    return `<section class="hero hero--nothing" aria-labelledby="hero-city">
      <div class="hero-inner hero-inner--nothing">
        <div class="nothing-hero-head">
          <div class="nothing-hero-temp">
            <span>${escapeHtml(tempNum)}°C</span>
          </div>
          <div class="nothing-hero-meta">
            <p class="nothing-cond-label">${escapeHtml(currentCondition(weather))}</p>
            <p class="nothing-minmax">
              <span class="nothing-min"><i class="nothing-arrow-down">↓</i> ${escapeHtml(lowNum)}°</span>
              <span class="nothing-max"><i class="nothing-arrow-up">↑</i> ${escapeHtml(highNum)}°</span>
            </p>
          </div>
        </div>
        <div class="nothing-center-stage">
          ${nothingWeatherDotGlyph(weather.current.code, isDay, 180, currentCondition(weather), weather.sun?.moon?.nameKey)}
        </div>
      </div>
    </section>`;
  }

  return `<section class="hero hero--${tone} ${isDay ? "is-day" : "is-night"}" aria-labelledby="hero-city">
    <div class="hero-atmosphere" aria-hidden="true">
      <span class="hero-aurora hero-aurora--one"></span>
      <span class="hero-aurora hero-aurora--two"></span>
      <span class="hero-glow"></span>
      ${starMarkup}
      ${particlesMarkup(group)}
      <span class="hero-grain"></span>
    </div>
    <div class="hero-inner">
      <div class="hero-head">
        <div class="hero-location">
          <p class="eyebrow hero-eyebrow">
            <i class="status-dot status-dot--${weatherMode(weather)}"></i>
            ${escapeHtml(modeLabel())} · <span data-live-clock>${local.hour}:${local.minute}</span> ${escapeHtml(
              tr("hero.local"),
            )}
          </p>
          <h1 id="hero-city">${escapeHtml(displayName(state.place))}</h1>
          <p class="hero-sub">${escapeHtml(placeLocationLabel(state.place))} <span class="dot-sep">·</span> ${escapeHtml(
            localDateLabel(weather),
          )}</p>
        </div>
        <button class="favorite-button ${isFavorite(state.place) ? "is-favorite" : ""}" data-action="toggle-favorite" aria-label="${escapeHtml(
          isFavorite(state.place) ? tr("hero.removeFavorite") : tr("hero.addFavorite"),
        )}" title="${escapeHtml(isFavorite(state.place) ? tr("hero.removeFavorite") : tr("hero.addFavorite"))}">
          ${uiIcon("star", 20)}
        </button>
      </div>
      <div class="hero-main">
        <div class="hero-temp-block">
          <div class="temp-display">
            <span class="temp-number">${escapeHtml(
              formatTempValue(weather.current.temp, state.units, state.locale),
            )}</span><span class="temp-degree">°</span>
          </div>
          <p class="condition-line"><span class="condition-glow"></span>${escapeHtml(
            currentCondition(weather),
          )}</p>
          <p class="hero-feels">${escapeHtml(
            tr("hero.feelsHighLow", {
              feels: formatTemp(weather.current.apparent, state.units, state.locale),
              high: formatTemp(weather.current.high, state.units, state.locale),
              low: formatTemp(weather.current.low, state.units, state.locale),
            }),
          )}</p>
        </div>
        <div class="hero-visual">
          <div class="hero-glyph">${weatherGlyph(
            weather.current.code,
            isDay,
            "hero",
            "",
            currentCondition(weather),
          )}</div>
          <div class="hero-orbit-dots" aria-label="${escapeHtml(tr("models.title"))}">
            ${activeSources(weather)
              .map((source, index, list) => {
                const angle = -90 + (index * 360) / Math.max(1, list.length);
                return `<button class="orbit-dot" style="--angle:${angle.toFixed(1)}deg;--dot-i:${index};--source-color:${
                  source.color
                }" data-action="model-info" data-model="${escapeHtml(source.id)}" aria-label="${escapeHtml(
                  tr("models.open", { model: source.name }),
                )}" title="${escapeHtml(source.name)} · ${Math.round(source.influence * 100)}%">
                  <span>${escapeHtml(source.shortName)} <i>${Math.round(source.influence * 100)}%</i></span>
                </button>`;
              })
              .join("")}
          </div>
          <div class="confidence-badge confidence-badge--${hasEdge}">
            ${agreementRing(confidence, 82, confidenceColor(confidence))}
            <span>${escapeHtml(tr("hero.agreement", { n: confidence }))}</span>
          </div>
        </div>
      </div>
      <div class="hero-foot">
        <div class="hero-stats">
          <div class="hero-stat">
            <span class="hero-stat-icon">${uiIcon("wind", 17)}</span>
            <div><small>${escapeHtml(tr("details.wind"))}</small><strong>${escapeHtml(
              formatWindValue(weather.current.windSpeed, state.units, state.locale),
            )} <em>${windUnit()}</em></strong><span>${escapeHtml(windDir)}</span></div>
          </div>
          <div class="hero-stat">
            <span class="hero-stat-icon">${uiIcon("droplet", 17)}</span>
            <div><small>${escapeHtml(tr("hourly.rain"))}</small><strong>${currentPrecip}</strong><span>${escapeHtml(
              tr("common.chance"),
            )}</span></div>
          </div>
          <div class="hero-stat">
            <span class="hero-stat-icon">${uiIcon("waves", 17)}</span>
            <div><small>${escapeHtml(tr("details.humidity"))}</small><strong>${Math.round(
              weather.current.humidity,
            )}<em>%</em></strong><span>${escapeHtml(
              humidityDescription(weather.current.humidity),
            )}</span></div>
          </div>
          <div class="hero-stat">
            <span class="hero-stat-icon">${uiIcon("sun", 17)}</span>
            <div><small>${escapeHtml(tr("details.uv"))}</small><strong>${localeNumber(
              weather.current.uvIndex || 0,
              1,
            )}</strong><span>${escapeHtml(
              tr(`details.uv${capitalize(uvCategory(weather.current.uvIndex))}`),
            )}</span></div>
          </div>
        </div>
        <div class="hero-meta">
          <button class="model-pill" data-action="scroll-models">
            ${modelGlyph(15)}
            <span>${escapeHtml(tr("hero.consensus", { n: sourceCount(weather) }))}</span>
            <i>${confidence}%</i>
          </button>
          <span class="updated-pill ${state.refreshing ? "is-updating" : ""}" data-updated>${escapeHtml(
            state.refreshing ? tr("common.updating") : updatedLabel(weather),
          )}</span>
        </div>
      </div>
    </div>
  </section>`;
}

function advisoryMarkup(weather) {
  const { items } = buildAdvisories(weather);
  if (!items.length) {
    return `<section class="advisory-bar advisory-bar--quiet" aria-label="${escapeHtml(
      tr("alerts.title"),
    )}">
      <div class="advisory-lead"><span class="advisory-ok">${uiIcon("check", 14)}</span><b>${escapeHtml(
        tr("alerts.none"),
      )}</b><span>${escapeHtml(tr("alerts.noneSub"))}</span></div>
      <a class="official-link" href="https://www.meteo.be/" target="_blank" rel="noreferrer noopener">${escapeHtml(
        tr("alerts.officialLink"),
      )} ${uiIcon("external", 12)}</a>
    </section>`;
  }
  const hasOfficialWarning = items.some((item) => item.official);
  return `<section class="advisory-bar" aria-label="${escapeHtml(tr("alerts.title"))}">
    <div class="advisory-lead"><span class="advisory-alert">${uiIcon("alert", 15)}</span><b>${escapeHtml(
      tr("alerts.title"),
    )}</b><span class="advisory-disclaimer">${escapeHtml(
      hasOfficialWarning ? tr("alerts.officialDisclaimer") : tr("alerts.disclaimer"),
    )}</span></div>
    <div class="advisory-items">
      ${items
        .map(
          (item) => `<span class="advisory-chip ${item.severe ? "is-severe" : ""}" title="${escapeHtml(
            item.body,
          )}">${advisoryIcon(item.type, 14)}<b>${escapeHtml(item.title)}</b><span>${escapeHtml(
            item.body,
          )}</span></span>`,
        )
        .join("")}
    </div>
    <a class="official-link" href="https://www.meteo.be/" target="_blank" rel="noreferrer noopener">${escapeHtml(
      tr("alerts.officialLink"),
    )} ${uiIcon("external", 12)}</a>
  </section>`;
}

function humidityDescription(value) {
  if (value < 35) return tr("details.humidityDry");
  if (value > 70) return tr("details.humidityHumid");
  return tr("details.humidityComfortable");
}

/* ------------------------------------------------------------------ */
/* Dashboard: brief, models, hourly, daily, details, side cards        */
/* ------------------------------------------------------------------ */

function buildDailyLifeIndices(weather) {
  const next12 = weather.hourly.slice(0, 12);
  const next6 = weather.hourly.slice(0, 6);
  const today = weather.daily[0];
  const maxProb12 = Math.max(...next12.map((h) => h.precipitationProbability ?? 0), 0);
  const sumPrecip12 = next12.reduce((sum, h) => sum + (h.precipitation ?? 0), 0);
  const apparent = weather.current.apparent ?? weather.current.temp ?? 15;
  const maxWind6 = Math.max(...next6.map((h) => h.windSpeed ?? 0), weather.current.windSpeed ?? 0);
  const maxGust12 = Math.max(...next12.map((h) => h.windGust ?? 0), weather.current.windGust ?? 0);
  const maxProb6 = Math.max(...next6.map((h) => h.precipitationProbability ?? 0), 0);
  const aqi = weather.airQuality?.aqi ?? 20;
  const vis = weather.current.visibility ?? 20;

  let umbrellaValue = tr("life.umbrellaNo");
  let umbrellaTone = "good";
  if (maxProb12 >= 60 || sumPrecip12 >= 1.2) {
    umbrellaValue = tr("life.umbrellaEssential");
    umbrellaTone = "warn";
  } else if (maxProb12 >= 30 || sumPrecip12 >= 0.2) {
    umbrellaValue = tr("life.umbrellaNeed");
    umbrellaTone = "moderate";
  }

  let sportValue = tr("life.sportGreat");
  let sportTone = "good";
  if (maxProb6 >= 60 || maxWind6 >= 38 || apparent <= -2 || apparent >= 31 || aqi >= 75) {
    sportValue = tr("life.sportPoor");
    sportTone = "warn";
  } else if (maxProb6 >= 30 || maxWind6 >= 24 || apparent <= 4 || apparent >= 26 || aqi >= 55) {
    sportValue = tr("life.sportFair");
    sportTone = "moderate";
  }

  let outfitValue = tr("life.outfitLight");
  if (apparent < 7) outfitValue = tr("life.outfitHeavy");
  else if (apparent < 15.5) outfitValue = tr("life.outfitJacket");
  else if (apparent >= 22.5) outfitValue = tr("life.outfitSummer");

  const iceRisk = (today?.min ?? 99) <= 0.5 && sumPrecip12 >= 0.15;
  let roadValue = tr("life.roadClear");
  let roadTone = "good";
  if (iceRisk || vis < 2 || maxGust12 >= 68 || sumPrecip12 >= 6) {
    roadValue = tr("life.roadCaution");
    roadTone = "warn";
  } else if (sumPrecip12 >= 0.3 || maxProb12 >= 50 || vis < 6) {
    roadValue = tr("life.roadWet");
    roadTone = "moderate";
  }

  return [
    { icon: "umbrella", label: tr("life.umbrella"), value: umbrellaValue, tone: umbrellaTone },
    { icon: "bike", label: tr("life.sport"), value: sportValue, tone: sportTone },
    { icon: "shirt", label: tr("life.outfit"), value: outfitValue, tone: "neutral" },
    { icon: "car", label: tr("life.road"), value: roadValue, tone: roadTone },
  ];
}

function briefMarkup(weather) {
  const brief = buildBrief(weather);
  const level = confidenceLevel(brief.confidence);
  const insight = modelInsight(weather);
  const expanded = state.briefExpanded;
  const lifeIndices = buildDailyLifeIndices(weather);
  const tempRange =
    brief.tempMin === brief.tempMax
      ? formatTemp(brief.tempMin, state.units, state.locale)
      : `${formatTemp(brief.tempMin, state.units, state.locale)}–${formatTemp(
          brief.tempMax,
          state.units,
          state.locale,
        )}`;
  return `<section class="card brief-card" aria-labelledby="brief-title">
    <div class="brief-top">
      <div class="brief-kicker">
        <span class="spark-badge">${uiIcon("sparkles", 19)}</span>
        <div><p class="eyebrow">${escapeHtml(tr("brief.eyebrow"))}</p><p class="brief-label">${escapeHtml(
          tr("brief.label"),
        )}</p></div>
      </div>
      <span class="confidence-pill confidence-pill--${confidenceClass(
        brief.confidence,
      )}"><i></i>${escapeHtml(tr(`models.agreement${level}`))}</span>
    </div>
    <h2 id="brief-title" class="brief-headline">${escapeHtml(brief.headline)}</h2>
    <p class="brief-body">${escapeHtml(brief.body)}</p>
    <div class="brief-life-grid" aria-label="${escapeHtml(tr("life.title"))}">
      ${lifeIndices
        .map(
          (item) => `<div class="life-pill life-pill--${item.tone}">
            <span class="life-pill-icon">${uiIcon(item.icon, 16)}</span>
            <div class="life-pill-copy">
              <span>${escapeHtml(item.label)}</span>
              <b>${escapeHtml(item.value)}</b>
            </div>
          </div>`,
        )
        .join("")}
    </div>
    <div class="brief-extras">
      <span>${modelGlyph(13)} ${escapeHtml(
        tr("models.total", { n: sourceCount(weather) }),
      )}</span>
      <span>${uiIcon("activity", 13)} ${escapeHtml(
        tr("hero.spread", { value: formatDelta(brief.spread) }),
      )}</span>
    </div>
    <div class="brief-footer">
      <button class="text-button" data-action="toggle-brief" aria-expanded="${expanded}" aria-controls="brief-more">
        ${escapeHtml(expanded ? tr("brief.readLess") : tr("brief.readMore"))}
        ${uiIcon(expanded ? "chevronUp" : "chevronDown", 14)}
      </button>
      ${!expanded ? `<span class="brief-footnote">${escapeHtml(tr("brief.footnote"))}</span>` : ""}
    </div>
    <div class="brief-more ${expanded ? "is-open" : ""}" id="brief-more">
      <div class="brief-metrics">
        <div class="brief-metric"><span>${escapeHtml(tr("brief.tempTrend"))}</span><b>${escapeHtml(
          tempRange,
        )}</b></div>
        <div class="brief-metric"><span>${escapeHtml(tr("brief.rainWindow"))}</span><b>${
          brief.wetHour
            ? `${escapeHtml(formatHour(brief.wetHour.time))} · ${escapeHtml(
                formatPercent(brief.wetHour.precipitationProbability, state.locale),
              )}`
            : escapeHtml(tr("brief.none"))
        }</b></div>
        <div class="brief-metric"><span>${escapeHtml(tr("brief.windPeak"))}</span><b>${escapeHtml(
          formatWind(brief.maxWind, state.units, state.locale),
        )}${brief.maxGust > brief.maxWind ? ` <small class="brief-gust">(${escapeHtml(formatWind(brief.maxGust, state.units, state.locale))})</small>` : ""}</b></div>
        <div class="brief-metric"><span>${escapeHtml(tr("brief.agreementShort"))}</span><b>${brief.confidence}%</b></div>
      </div>
      <div class="brief-insight">
        ${uiIcon("layers", 17)}
        <p>${escapeHtml(insight.text)}</p>
      </div>
      <p class="brief-note">${escapeHtml(tr("brief.footnote"))}</p>
    </div>
  </section>`;
}

const OFFICIAL_CITY_NAMES = {
  brussels: { en: "Brussels", fr: "Bruxelles", nl: "Brussel" },
  bruxelles: { en: "Brussels", fr: "Bruxelles", nl: "Brussel" },
  brussel: { en: "Brussels", fr: "Bruxelles", nl: "Brussel" },
  antwerp: { en: "Antwerp", fr: "Anvers", nl: "Antwerpen" },
  anvers: { en: "Antwerp", fr: "Anvers", nl: "Antwerpen" },
  antwerpen: { en: "Antwerp", fr: "Anvers", nl: "Antwerpen" },
  ghent: { en: "Ghent", fr: "Gand", nl: "Gent" },
  gand: { en: "Ghent", fr: "Gand", nl: "Gent" },
  gent: { en: "Ghent", fr: "Gand", nl: "Gent" },
  liège: { en: "Liège", fr: "Liège", nl: "Luik" },
  liege: { en: "Liège", fr: "Liège", nl: "Luik" },
  luik: { en: "Liège", fr: "Liège", nl: "Luik" },
  bruges: { en: "Bruges", fr: "Bruges", nl: "Brugge" },
  brugge: { en: "Bruges", fr: "Bruges", nl: "Brugge" },
  namur: { en: "Namur", fr: "Namur", nl: "Namen" },
  namen: { en: "Namur", fr: "Namur", nl: "Namen" },
  leuven: { en: "Leuven", fr: "Louvain", nl: "Leuven" },
  louvain: { en: "Leuven", fr: "Louvain", nl: "Leuven" },
  charleroi: { en: "Charleroi", fr: "Charleroi", nl: "Charleroi" },
  mechelen: { en: "Mechelen", fr: "Malines", nl: "Mechelen" },
  malines: { en: "Mechelen", fr: "Malines", nl: "Mechelen" },
  hasselt: { en: "Hasselt", fr: "Hasselt", nl: "Hasselt" },
  kortrijk: { en: "Kortrijk", fr: "Courtrai", nl: "Kortrijk" },
  courtrai: { en: "Kortrijk", fr: "Courtrai", nl: "Kortrijk" },
  ostend: { en: "Ostend", fr: "Ostende", nl: "Oostende" },
  ostende: { en: "Ostend", fr: "Ostende", nl: "Oostende" },
  oostende: { en: "Ostend", fr: "Ostende", nl: "Oostende" },
  mons: { en: "Mons", fr: "Mons", nl: "Bergen" },
  bergen: { en: "Mons", fr: "Mons", nl: "Bergen" },
  tournai: { en: "Tournai", fr: "Tournai", nl: "Doornik" },
  doornik: { en: "Tournai", fr: "Tournai", nl: "Doornik" },
  wavre: { en: "Wavre", fr: "Wavre", nl: "Waver" },
  waver: { en: "Wavre", fr: "Wavre", nl: "Waver" },
  ieper: { en: "Ypres", fr: "Ypres", nl: "Ieper" },
  ypres: { en: "Ypres", fr: "Ypres", nl: "Ieper" },
  "sint-niklaas": { en: "Sint-Niklaas", fr: "Saint-Nicolas", nl: "Sint-Niklaas" },
  "saint-nicolas": { en: "Sint-Niklaas", fr: "Saint-Nicolas", nl: "Sint-Niklaas" },
  arlon: { en: "Arlon", fr: "Arlon", nl: "Aarlen" },
  aarlen: { en: "Arlon", fr: "Arlon", nl: "Aarlen" },
  bastogne: { en: "Bastogne", fr: "Bastogne", nl: "Bastenaken" },
  bastenaken: { en: "Bastogne", fr: "Bastogne", nl: "Bastenaken" },
  nivelles: { en: "Nivelles", fr: "Nivelles", nl: "Nijvel" },
  nijvel: { en: "Nivelles", fr: "Nivelles", nl: "Nijvel" },
  "sint-truiden": { en: "Sint-Truiden", fr: "Saint-Trond", nl: "Sint-Truiden" },
  "saint-trond": { en: "Sint-Truiden", fr: "Saint-Trond", nl: "Sint-Truiden" },
};

function officialCityName(name) {
  return OFFICIAL_CITY_NAMES[String(name || "").toLowerCase()]?.[state.locale] || name;
}

function officialMarkup(weather) {
  const official = weather.official;
  if (!official) return "";
  const cityName = officialCityName(official.name);
  const condition = tr(`wx.${weatherKey(official.current.code)}`);
  const wind =
    official.current.windSpeed == null
      ? ""
      : `${formatWindValue(official.current.windSpeed, state.units, state.locale)} ${windUnit()}`;
  const isSnapshot = official.mode === "snapshot";
  const mode = isSnapshot ? tr("official.snapshot") : tr("official.live");
  const proximity =
    official.distanceKm > 0.6
      ? tr("official.near", {
          city: cityName,
          distance: localeNumber(official.distanceKm, 1),
        })
      : tr("official.atCentre", { city: cityName });
  const warningCount = official.warnings?.length ?? 0;
  const highLow =
    official.daily?.max != null && official.daily?.min != null
      ? tr("official.highLow", {
          high: formatTemp(official.daily.max, state.units, state.locale),
          low: formatTemp(official.daily.min, state.units, state.locale),
        })
      : "";
  return `<section class="official-source ${warningCount ? "has-warning" : ""}" aria-label="${escapeHtml(
    tr("official.aria"),
  )}">
    <div class="official-head">
      <span class="official-label"><span class="official-mark">IRM</span>${escapeHtml(
        tr("official.title"),
      )}</span>
      <span class="official-mode">${escapeHtml(mode)}</span>
    </div>
    <div class="official-body">
      <span class="official-glyph">${weatherGlyph(
        official.current.code,
        official.current.isDay,
        "sm",
        "",
        condition,
      )}</span>
      <span class="official-copy">
        <b>${escapeHtml(cityName)}</b>
        <span>${escapeHtml(condition)} · ${escapeHtml(
          tr("official.observed", { time: formatHour(official.updatedAt) }),
        )}</span>
      </span>
      <strong class="official-temp">${escapeHtml(
        formatTemp(official.current.temp, state.units, state.locale),
      )}</strong>
    </div>
    <div class="official-meta">
      ${wind ? `<span>${uiIcon("wind", 11)} ${escapeHtml(wind)}</span>` : ""}
      ${highLow ? `<span>${escapeHtml(highLow)}</span>` : ""}
      <span class="official-warning">${uiIcon(
        warningCount ? "alert" : "check",
        11,
      )} ${escapeHtml(
        warningCount
          ? tr("official.warnings", { n: warningCount })
          : tr("official.noWarnings"),
      )}</span>
    </div>
    <p class="official-foot">${escapeHtml(proximity)} · ${escapeHtml(
      tr("official.note", { n: activeSources(weather).length }),
    )} <a href="https://www.meteo.be/" target="_blank" rel="noreferrer noopener">${escapeHtml(
      tr("official.link"),
    )} ${uiIcon("external", 10)}</a></p>
  </section>`;
}

const MODEL_DESCRIPTIONS = {
  fr: {
    ecmwf: "Modèle mondial phare du Centre européen.",
    icon: "Modèle mondial allemand et européen haute résolution 2 km.",
    ukmo: "Modèle mondial combiné aux données haute résolution britanniques.",
    meteofrance: "Modèle mondial ARPEGE couplé au cœur haute résolution AROME 1,3 km.",
    gfs: "Modèle mondial américain de la NOAA, couplé à HRRR sur les États-Unis.",
    gem: "Modèle mondial canadien d'ECCC et cœur régional haute résolution.",
    jma: "Modèle spectral mondial japonais avec maille régionale MSM.",
    cma: "Système mondial de prévision GRAPES de l'agence chinoise CMA.",
    knmi: "Modèle HARMONIE 2,5 km de l'Institut royal météorologique néerlandais sur le Benelux.",
    metno: "Modèle haute résolution nordique et européen de MET Norway.",
    dmi: "Modèle régional et côtier de l'Institut météorologique danois.",
    bom: "Prévision numérique mondiale du Bureau météorologique australien.",
  },
  nl: {
    ecmwf: "Het wereldwijde vlaggenschipmodel van het Europees Centrum.",
    icon: "Duits wereldwijd model en 2 km Europees model.",
    ukmo: "Wereldwijd model gecombineerd met Britse hogeresolutiedata.",
    meteofrance: "ARPEGE wereldwijd gekoppeld aan de 1,3 km AROME-kern.",
    gfs: "Amerikaans wereldwijd model van NOAA, gecombineerd met HRRR.",
    gem: "Canadees wereldwijd model en regionale hogeresolutiekern.",
    jma: "Japans wereldwijd spectraalmodel met regionale MSM.",
    cma: "Chinees wereldwijd GRAPES-voorspellingssysteem.",
    knmi: "KNMI 2,5 km HARMONIE-model over de Benelux.",
    metno: "Noors en Europees hogeresolutiemodel van MET Norway.",
    dmi: "Regionaal en kustmodel van het Deens Meteorologisch Instituut.",
    bom: "Australisch wereldwijd numeriek weermodel van BOM.",
  },
};

function modelDescription(source, locale = state.locale) {
  if (MODEL_DESCRIPTIONS[locale]?.[source.id]) {
    return MODEL_DESCRIPTIONS[locale][source.id];
  }
  return source.description;
}

function modelResolution(source, locale = state.locale) {
  const res = source.resolution || "";
  if (locale === "fr") {
    return res.replace(/\bglobal\b/gi, "mondial").replace(/\./g, ",");
  }
  if (locale === "nl") {
    return res.replace(/\bglobal\b/gi, "wereldwijd").replace(/\./g, ",");
  }
  return res;
}

function modelsMarkup(weather) {
  const sources = activeSources(weather);
  const confidence = weather.current.agreement || 0;
  const level = confidenceLevel(confidence);
  const insight = modelInsight(weather);
  const maxInfluence = Math.max(...sources.map((s) => s.influence || 0), 0.01);
  return `<section class="card models-card" id="models" aria-labelledby="models-title">
    <div class="card-head">
      <div><p class="eyebrow">${escapeHtml(tr("models.eyebrow"))}</p><h2 id="models-title">${escapeHtml(
        tr("models.title"),
      )}</h2></div>
      <button class="text-button text-button--small" data-action="method">${escapeHtml(
        tr("nav.method"),
      )} ${uiIcon("arrowUpRight", 13)}</button>
    </div>
    <div class="model-summary">
      ${agreementRing(confidence, 90, confidenceColor(confidence))}
      <div class="model-summary-copy">
        <strong>${escapeHtml(tr(`models.agreement${level}`))}</strong>
        <p>${escapeHtml(
          tr("models.agreementSub", {
            n: sourceCount(weather),
            spread: formatDelta(weather.current.spread),
          }),
        )}</p>
        <span class="model-summary-pill">${escapeHtml(
          weather.location.countryCode === "BE" ? tr("models.regionalPrior") : tr("models.regionalPriorOther"),
        )}</span>
      </div>
    </div>
    ${officialMarkup(weather)}
    <div class="model-list">
      ${sources
        .map(
          (source) => `<button class="model-row" data-action="model-info" data-model="${escapeHtml(
            source.id,
          )}" aria-label="${escapeHtml(tr("models.open", { model: source.name }))}" title="${escapeHtml(
            modelDescription(source, state.locale),
          )}">
            <span class="model-swatch" style="--source-color:${source.color}"></span>
            <span class="model-ident"><b>${escapeHtml(source.shortName)}</b><small>${escapeHtml(
              source.center,
            )}</small></span>
            <span class="model-temp">${escapeHtml(
              formatTemp(source.current.temp, state.units, state.locale),
            )}</span>
            <span class="model-delta ${Math.abs(source.deviation ?? 0) < 0.55 ? "is-close" : ""}">${escapeHtml(
              formatDelta(source.deviation ?? 0),
            )}</span>
            <span class="model-weight"><span><i style="width:${Math.max(
              2,
              Math.min(100, Math.round(((source.influence || 0) / maxInfluence) * 100)),
            )}%"></i></span><small>${Math.round(source.influence * 100)}%</small></span>
          </button>`,
        )
        .join("")}
    </div>
    <div class="model-insight">${uiIcon("activity", 16)}<span>${escapeHtml(
      insight.text,
    )}</span></div>
    <div class="model-foot">
      <p>${escapeHtml(tr("models.footnote"))}</p>
      <button class="text-button text-button--small" data-action="method">${escapeHtml(
        tr("models.how"),
      )} ${uiIcon("arrowRight", 13)}</button>
    </div>
  </section>`;
}

function nothingHourlyCurveSvg(hours) {
  const slice = hours.slice(0, 12);
  if (slice.length < 2) return "";
  const temps = slice.map((h) => h.temp);
  const min = Math.min(...temps);
  const max = Math.max(...temps);
  const range = Math.max(2, max - min);
  const w = 660;
  const h = 58;
  const stepX = w / slice.length;
  const pts = slice.map((item, i) => ({
    x: stepX * i + stepX / 2,
    y: 12 + ((max - item.temp) / range) * 30,
  }));
  const d = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const stems = pts
    .map(
      (p) =>
        `<line x1="${p.x.toFixed(1)}" y1="${(p.y + 4).toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${h}" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>`,
    )
    .join("");
  return `<svg class="nothing-hour-curve" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    ${stems}
    <path d="${d}" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function hourlyTempCurveSvg(hours, theme = "aurora") {
  if (!hours || hours.length < 2) return "";
  const temps = hours.map((h) => Number(h.temp) || 0);
  const min = Math.min(...temps);
  const max = Math.max(...temps);
  const range = Math.max(2, max - min);
  const cellW = theme === "pixel" ? 70 : 66;
  const w = hours.length * cellW;
  const h = 48;
  const pts = hours.map((item, i) => ({
    x: cellW * i + cellW / 2,
    y: 11 + ((max - item.temp) / range) * 26,
  }));
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cpx = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` C ${cpx} ${prev.y.toFixed(1)}, ${cpx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  const areaD = `${d} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`;
  const strokeColor = theme === "pixel" ? "#8ab4f8" : "#bfe9db";
  const gradId = `hour-curve-grad-${theme}`;
  const dots = pts
    .map((p, i) =>
      i === 0 || temps[i] === max || temps[i] === min
        ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${i === 0 ? 3.5 : 2.5}" fill="${
            i === 0 ? "#ffffff" : strokeColor
          }" stroke="${theme === "pixel" ? "#121318" : "#0b1220"}" stroke-width="1.5"/>`
        : "",
    )
    .join("");
  return `<svg class="hourly-temp-curve" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0"/>
      </linearGradient>
    </defs>
    <path d="${areaD}" fill="url(#${gradId})"/>
    <path d="${d}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round"/>
    ${dots}
  </svg>`;
}

function hourlyMarkup(weather) {
  const windowHours = state.hourlyWindow === 48 ? 48 : 24;
  const hours = weather.hourly.slice(0, windowHours);
  const isCompare = state.hourlyView === "compare";
  const metrics = ["temp", "rain", "wind"];
  const isPixel = state.theme === "pixel";
  const isNothing = state.theme === "nothing";
  const eyebrowKey = windowHours === 48 ? "hourly.eyebrow48" : "hourly.eyebrow";

  if (isNothing) {
    const hourlyTitle = state.locale === "fr" ? "Prévisions heure par heure" : state.locale === "nl" ? "Verwachting per uur" : "Hourly forecast";
    return `<section class="card hourly-card hourly-card--nothing" aria-labelledby="hourly-title">
      <div class="nothing-card-head">
        <h2 id="hourly-title" class="nothing-card-title">${escapeHtml(hourlyTitle)}</h2>
        <button class="nothing-card-link" data-action="set-hourly-view" data-view="${isCompare ? "overview" : "compare"}" aria-label="${escapeHtml(tr("hourly.compare"))}">
          ${uiIcon("arrowUpRight", 17)}
        </button>
      </div>
      ${
        isCompare
          ? `<div class="metric-switch" role="group" aria-label="${escapeHtml(tr("hourly.compare"))}">
              ${metrics
                .map(
                  (metric) => `<button class="${state.hourlyMetric === metric ? "is-active" : ""}" data-action="set-hourly-metric" data-metric="${metric}">${escapeHtml(tr(`hourly.${metric}`))}</button>`,
                )
                .join("")}
            </div>
            ${modelSpreadChart({
              hourly: weather.hourly,
              sources: weather.sources,
              metric: state.hourlyMetric,
              locale: state.locale,
              units: state.units,
              translate: tr,
            })}`
          : `<div class="nothing-hourly-wrap">
              <div class="hour-rail hour-rail--nothing" role="list" aria-label="${escapeHtml(tr("hourly.eyebrow"))}">
                ${hours
                  .slice(0, 12)
                  .map((hour, index) => {
                    const label = index === 0 ? (state.locale === "fr" ? "MNT" : state.locale === "nl" ? "NU" : "NOW") : formatHour(hour.time).slice(0, 2);
                    const glyph = nothingWeatherDotGlyph(
                      hour.code,
                      hour.isDay,
                      26,
                      tr(`wx.${weatherKey(hour.code)}`),
                      weather.sun?.moon?.nameKey,
                    );
                    return `<div class="hour-cell hour-cell--nothing ${index === 0 ? "is-now" : ""}" role="listitem">
                      <strong class="hour-temp">${escapeHtml(formatTempValue(hour.temp, state.units, state.locale))}°</strong>
                      <span class="hour-glyph">${glyph}</span>
                      <span class="hour-rain">${hour.precipitationProbability >= 25 ? `${Math.round(hour.precipitationProbability)}%` : "&nbsp;"}</span>
                      <span class="hour-label">${escapeHtml(label)}</span>
                    </div>`;
                  })
                  .join("")}
              </div>
              ${nothingHourlyCurveSvg(hours)}
            </div>`
      }
    </section>`;
  }

  return `<section class="card hourly-card" aria-labelledby="hourly-title">
    <div class="card-head hourly-head">
      <div><p class="eyebrow">${uiIcon("clock", 13)} ${escapeHtml(tr(eyebrowKey))}</p><h2 id="hourly-title">${escapeHtml(
        tr("hourly.title"),
      )}</h2></div>
      <div class="hourly-controls">
        ${
          !isCompare
            ? `<div class="segmented segmented--compact" role="group" aria-label="${escapeHtml(tr(eyebrowKey))}">
                <button class="${windowHours === 24 ? "is-active" : ""}" data-action="set-hourly-window" data-hours="24" aria-pressed="${windowHours === 24}">${escapeHtml(
                  tr("hourly.hours24"),
                )}</button>
                <button class="${windowHours === 48 ? "is-active" : ""}" data-action="set-hourly-window" data-hours="48" aria-pressed="${windowHours === 48}">${escapeHtml(
                  tr("hourly.hours48"),
                )}</button>
              </div>`
            : ""
        }
        <div class="segmented" role="group" aria-label="${escapeHtml(tr("hourly.title"))}">
          <button class="${!isCompare ? "is-active" : ""}" data-action="set-hourly-view" data-view="overview" aria-pressed="${!isCompare}">${escapeHtml(
            tr("hourly.overview"),
          )}</button>
          <button class="${isCompare ? "is-active" : ""}" data-action="set-hourly-view" data-view="compare" aria-pressed="${isCompare}">${escapeHtml(
            tr("hourly.compare"),
          )}</button>
        </div>
      </div>
    </div>
    ${
      isCompare
        ? `<div class="metric-switch" role="group" aria-label="${escapeHtml(
            tr("hourly.compare"),
          )}">
            ${metrics
              .map(
                (metric) => `<button class="${state.hourlyMetric === metric ? "is-active" : ""}" data-action="set-hourly-metric" data-metric="${metric}" aria-pressed="${
                  state.hourlyMetric === metric
                }">${escapeHtml(tr(`hourly.${metric}`))}</button>`,
              )
              .join("")}
          </div>
          <div class="chart-caption">
            <span>${escapeHtml(tr(`hourly.${state.hourlyMetric}`))} · ${escapeHtml(
              state.hourlyMetric === "temp"
                ? temperatureUnit()
                : state.hourlyMetric === "rain"
                  ? "%"
                  : windUnit(),
            )}</span>
          </div>
          ${modelSpreadChart({
            hourly: weather.hourly,
            sources: weather.sources,
            metric: state.hourlyMetric,
            locale: state.locale,
            units: state.units,
            translate: tr,
          })}
          <div class="chart-footnote"><span>${escapeHtml(tr("hourly.legend"))}</span><span>${escapeHtml(
            tr("hourly.chartHint"),
          )}</span></div>`
        : isPixel
          ? `<div class="hour-rail-scroll">
              <div class="hour-rail hour-rail--pixel" role="list" aria-label="${escapeHtml(tr(eyebrowKey))}">
                ${hourlyTempCurveSvg(hours, "pixel")}
                ${hours
                  .map((hour, index) => {
                    const label = index === 0 ? tr("common.now") : formatHour(hour.time);
                    const glyph = weatherGlyph(
                      hour.code,
                      hour.isDay,
                      "sm",
                      "",
                      tr(`wx.${weatherKey(hour.code)}`),
                    );
                    return `<div class="hour-cell hour-cell--pixel ${index === 0 ? "is-now" : ""}" role="listitem">
                      <strong class="hour-temp">${escapeHtml(
                        formatTemp(hour.temp, state.units, state.locale),
                      )}</strong>
                      <span class="hour-glyph">${glyph}</span>
                      ${
                        hour.precipitationProbability >= 15
                          ? `<span class="hour-rain is-likely">${uiIcon("droplet", 10)}${Math.round(hour.precipitationProbability)}%</span>`
                          : `<span class="hour-rain">&nbsp;</span>`
                      }
                      <span class="hour-wind">${escapeHtml(formatWindValue(hour.windSpeed, state.units, state.locale))} <small>${windUnit()}</small></span>
                      <span class="hour-label">${escapeHtml(label)}</span>
                    </div>`;
                  })
                  .join("")}
              </div>
            </div>`
          : isNothing
            ? `<div class="nothing-hourly-wrap">
                <div class="hour-rail hour-rail--nothing" role="list" aria-label="${escapeHtml(tr(eyebrowKey))}">
                  ${hours
                    .slice(0, 12)
                    .map((hour, index) => {
                      const label =
                        index === 0
                          ? tr("common.now").toUpperCase()
                          : formatHour(hour.time).slice(0, 2);
                      const glyph = nothingWeatherDotGlyph(
                        hour.code,
                        hour.isDay,
                        24,
                        tr(`wx.${weatherKey(hour.code)}`),
                      );
                      return `<div class="hour-cell hour-cell--nothing ${index === 0 ? "is-now" : ""}" role="listitem">
                        <strong class="hour-temp">${escapeHtml(
                          formatTemp(hour.temp, state.units, state.locale),
                        )}</strong>
                        <span class="hour-glyph">${glyph}</span>
                        <span class="hour-rain">${
                          hour.precipitationProbability >= 25
                            ? `${Math.round(hour.precipitationProbability)}%`
                            : "&nbsp;"
                        }</span>
                        <span class="hour-label">${escapeHtml(label)}</span>
                      </div>`;
                    })
                    .join("")}
                </div>
                ${nothingHourlyCurveSvg(hours)}
              </div>`
            : `<div class="hour-rail-wrap">
                <div class="hour-rail" role="list" aria-label="${escapeHtml(tr(eyebrowKey))}">
                  ${hourlyTempCurveSvg(hours, "aurora")}
                  ${hours
                    .map((hour, index) => {
                      const label = index === 0 ? tr("common.now") : formatHour(hour.time);
                      const glyph = weatherGlyph(
                        hour.code,
                        hour.isDay,
                        "sm",
                        "",
                        tr(`wx.${weatherKey(hour.code)}`),
                      );
                      return `<div class="hour-cell ${index === 0 ? "is-now" : ""}" role="listitem" aria-label="${escapeHtml(
                        `${label}, ${formatTemp(hour.temp, state.units, state.locale)}, ${formatPercent(
                          hour.precipitationProbability,
                          state.locale,
                        )} ${tr("common.chance")}`,
                      )}">
                        <span class="hour-label">${escapeHtml(label)}</span>
                        <span class="hour-glyph">${glyph}</span>
                        <strong class="hour-temp">${escapeHtml(
                          formatTemp(hour.temp, state.units, state.locale),
                        )}</strong>
                        <span class="hour-wind">${escapeHtml(
                          formatWindValue(hour.windSpeed, state.units, state.locale),
                        )} <small>${windUnit()}</small></span>
                        <span class="hour-rain ${hour.precipitationProbability >= 40 ? "is-likely" : ""}">${uiIcon(
                          "droplet",
                          10,
                        )}${Math.round(hour.precipitationProbability)}%</span>
                        <span class="hour-bar"><i style="height:${clamp(
                          hour.precipitationProbability,
                          4,
                          100,
                        )}%"></i></span>
                      </div>`;
                    })
                    .join("")}
                </div>
              </div>
              <div class="hour-legend"><span>${uiIcon("droplet", 12)} ${escapeHtml(
                tr("hourly.rainUnit"),
              )}</span><span>${uiIcon("wind", 12)} ${escapeHtml(
                formatWind(weather.current.windSpeed, state.units, state.locale),
              )}</span><span>${uiIcon("activity", 12)} ${escapeHtml(
                tr("hourly.agreement"),
              )} ${weather.current.agreement}%</span></div>`
    }
  </section>`;
}

function dailyMarkup(weather) {
  const days = weather.daily;
  const low = Math.min(...days.map((day) => day.min));
  const high = Math.max(...days.map((day) => day.max));
  const range = Math.max(1, high - low);

  if (state.theme === "nothing") {
    const isExpanded = state.nothingDaysExpanded;
    const visibleDays = isExpanded ? days.slice(0, 10) : days.slice(0, 3);
    const title = state.locale === "fr" ? "Prévisions du jour" : state.locale === "nl" ? "Dagelijkse verwachting" : "Daily forecast";
    const toggleLabel = isExpanded
      ? (state.locale === "fr" ? "Réduire" : state.locale === "nl" ? "Minder weergeven" : "Collapse")
      : (state.locale === "fr" ? "Afficher plus" : state.locale === "nl" ? "Meer weergeven" : "Show more");
    const toggleIcon = isExpanded ? "⌃" : "⌄";

    return `<section class="card daily-card daily-card--nothing" aria-labelledby="daily-title">
      <div class="nothing-card-head">
        <h2 id="daily-title" class="nothing-card-title">${escapeHtml(title)}</h2>
        <span class="nothing-card-link" aria-hidden="true">${uiIcon("arrowUpRight", 17)}</span>
      </div>
      <div class="nothing-day-list">
        ${visibleDays
          .map((day, index) => {
            const rawName = index === 0 ? "AUJ" : formatWeekdayShort(day.date, state.locale);
            const name = index === 0 ? "AUJ" : rawName.charAt(0).toUpperCase() + rawName.slice(1).toLowerCase();
            const start = clamp(((day.min - low) / range) * 100, 0, 90);
            const width = clamp(((day.max - day.min) / range) * 100, 8, 100 - start);
            const pop = Math.round(day.precipitationProbability || 0);
            return `<button class="nothing-day-row ${index === 0 ? "is-today" : ""}" data-action="select-day" data-date="${escapeHtml(
              day.date,
            )}">
              <span class="nothing-day-name">${escapeHtml(name)}</span>
              <span class="nothing-day-wx">
                ${nothingWeatherDotGlyph(day.code, true, 22, dayCondition(day))}
                ${pop >= 20 ? `<small class="nothing-day-pop">${pop}%</small>` : ""}
              </span>
              <span class="nothing-day-min">${escapeHtml(formatTempValue(day.min, state.units, state.locale))}°</span>
              <span class="nothing-day-range">
                <i class="nothing-day-fill" style="left:${start.toFixed(1)}%;width:${width.toFixed(1)}%">
                  <b class="nothing-day-red-tick"></b>
                </i>
              </span>
              <span class="nothing-day-max">${escapeHtml(formatTempValue(day.max, state.units, state.locale))}°</span>
            </button>`;
          })
          .join("")}
      </div>
      <button class="nothing-day-toggle" data-action="toggle-nothing-days">
        <span>${escapeHtml(toggleLabel)}</span>
        <span class="nothing-day-toggle-icon">${toggleIcon}</span>
      </button>
    </section>`;
  }

  if (state.theme === "pixel") {
    return `<section class="card daily-card daily-card--pixel" aria-labelledby="daily-title">
      <div class="card-head">
        <div><p class="eyebrow">${uiIcon("calendar", 13)} ${escapeHtml(tr("daily.eyebrow"))}</p><h2 id="daily-title">${escapeHtml(
          tr("daily.title"),
        )}</h2></div>
        <span class="subtle-pill">${escapeHtml(
          tr("daily.subtitle", { n: sourceCount(weather) }),
        )}</span>
      </div>
      <div class="day-rail day-rail--pixel">
        ${days
          .map((day, index) => {
            const name = index === 0 ? tr("common.today") : formatWeekdayShort(day.date, state.locale);
            const start = clamp(((day.min - low) / range) * 100, 0, 88);
            const width = clamp(((day.max - day.min) / range) * 100, 12, 100 - start);
            return `<button class="day-card day-card--pixel ${index === 0 ? "is-today" : ""}" data-action="select-day" data-date="${escapeHtml(
              day.date,
            )}" aria-label="${escapeHtml(tr("daily.select", { day: formatDateLong(day.date, state.locale) }))}">
              <span class="day-name">${escapeHtml(name)}</span>
              <span class="day-date">${escapeHtml(formatMonthDay(day.date, state.locale))}</span>
              <span class="day-glyph">${weatherGlyph(
                day.code,
                true,
                "sm",
                "",
                dayCondition(day),
              )}</span>
              <span class="day-rain ${day.precipitationProbability >= 30 ? "is-likely" : ""}">${
                day.precipitationProbability >= 15
                  ? `${uiIcon("droplet", 10)}${Math.round(day.precipitationProbability)}%`
                  : "&nbsp;"
              }</span>
              <div class="pixel-day-temps">
                <span class="pixel-day-high">${escapeHtml(
                  formatTemp(day.max, state.units, state.locale),
                )}</span>
                <span class="pixel-day-bar"><i style="left:${start.toFixed(1)}%;width:${width.toFixed(1)}%"></i></span>
                <span class="pixel-day-low">${escapeHtml(
                  formatTemp(day.min, state.units, state.locale),
                )}</span>
              </div>
            </button>`;
          })
          .join("")}
      </div>
    </section>`;
  }

  return `<section class="card daily-card" aria-labelledby="daily-title">
    <div class="card-head">
      <div><p class="eyebrow">${escapeHtml(tr("daily.eyebrow"))}</p><h2 id="daily-title">${escapeHtml(
        tr("daily.title"),
      )}</h2></div>
      <span class="subtle-pill">${escapeHtml(
        tr("daily.subtitle", { n: sourceCount(weather) }),
      )}</span>
    </div>
    <div class="day-rail">
      ${days
        .map((day, index) => {
          const name = dayName(day.date, index);
          const start = clamp(((day.min - low) / range) * 100, 0, 100);
          const width = clamp(((day.max - day.min) / range) * 100, 4, 100);
          const nowPos = clamp(((weather.current.temp - low) / range) * 100, start, Math.min(100, start + width));
          return `<button class="day-card ${index === 0 ? "is-today" : ""}" data-action="select-day" data-date="${escapeHtml(
            day.date,
          )}" aria-label="${escapeHtml(tr("daily.select", { day: formatDateLong(day.date, state.locale) }))}">
            <span class="day-name">${escapeHtml(name)}</span>
            <span class="day-date">${escapeHtml(formatMonthDay(day.date, state.locale))}</span>
            <span class="day-glyph">${weatherGlyph(
              day.code,
              true,
              "sm",
              "",
              dayCondition(day),
            )}</span>
            <span class="day-temp"><b>${escapeHtml(
              formatTemp(day.max, state.units, state.locale),
            )}</b><em>${escapeHtml(formatTemp(day.min, state.units, state.locale))}</em></span>
            <span class="day-bar">
              <i style="left:${start.toFixed(2)}%;width:${width.toFixed(2)}%"></i>
              ${index === 0 ? `<b class="day-now-dot" style="left:${nowPos.toFixed(2)}%"></b>` : ""}
            </span>
            <span class="day-rain ${day.precipitationProbability >= 45 ? "is-likely" : ""}">${uiIcon(
              "droplet",
              10,
            )}${Math.round(day.precipitationProbability)}%</span>
          </button>`;
        })
        .join("")}
    </div>
    <div class="daily-foot">
      <span>${uiIcon("calendar", 13)} ${escapeHtml(tr("daily.detail"))}</span>
      <span>${uiIcon("layers", 13)} ${escapeHtml(tr("hourly.agreement"))} ${weather.daily[0]?.confidence ?? weather.current.agreement}%</span>
    </div>
  </section>`;
}

function pixelDetailsMarkup(weather) {
  const today = weather.daily[0];
  const trend = pressureTrend(weather.hourly);
  const trendArrow = trend === "rising" ? "↗" : trend === "falling" ? "↘" : "→";
  const uv = localeNumber(weather.current.uvIndex ?? 0, 1);
  const uvNum = Number(weather.current.uvIndex) || 0;
  const uvCat = tr(`details.uv${capitalize(uvCategory(weather.current.uvIndex))}`);
  const visibility = weather.current.visibility;
  const visVal = formatVisibility(visibility, state.units, state.locale);
  const [visNum, visUnit] = visVal.split(/\s+/);
  const visibilityText =
    visibility > 10
      ? tr("details.visibilityGood").split("/")[0].trim()
      : visibility >= 5
        ? tr("details.visibilityModerate")
        : visibility >= 1
          ? tr("details.visibilityHaze").split("/")[0].trim()
          : tr("details.visibilityFog");
  const windVal = formatWindValue(weather.current.windSpeed, state.units, state.locale);
  const gustVal = formatWind(weather.current.windGust, state.units, state.locale);
  const windDir = compassPoint(weather.current.windDirection, state.locale);
  const windRot = Number(weather.current.windDirection) || 0;
  const precipVal = formatPrecip(today?.precipitationSum ?? 0, state.units, state.locale);
  const [precipNum, precipUnit] = precipVal.split(/\s+/);
  const pressureNum =
    state.units === "imperial"
      ? localeNumber(Number(weather.current.pressure) * 0.02953, 2)
      : localeNumber(weather.current.pressure, 1);
  const pressureUnit = state.units === "imperial" ? "inHg" : "hPa";
  const pressurePct = clamp(((Number(weather.current.pressure) || 1013) - 975) / 65, 0.08, 0.95);
  const scallopD = pixelScallopPath(100, 100, 96, 86, 12);
  const visScallopD = pixelScallopPath(100, 100, 94, 87, 18);
  const uvColors = ["#4ade80", "#a3e635", "#facc15", "#fb923c", "#f87171", "#c084fc"];
  const activeUvDot = clamp(Math.floor(uvNum / 2), 0, 5);
  const humidity = clamp(Math.round(weather.current.humidity ?? 0), 0, 100);
  const waveHeightPct = clamp(18 + humidity * 0.62, 22, 82);
  const cloudCover = clamp(Math.round(weather.current.cloudCover ?? 0), 0, 100);
  const cloudText =
    cloudCover < 25
      ? tr("details.cloudFew")
      : cloudCover < 75
        ? tr("details.cloudBroken")
        : tr("details.cloudOvercast");
  const feelsDelta = (weather.current.apparent ?? weather.current.temp) - weather.current.temp;
  const comfortText =
    feelsDelta < -1.5
      ? tr("details.comfortCooler")
      : feelsDelta > 1.5
        ? tr("details.comfortWarmer")
        : tr("details.comfortAligned");
  const comfortPos = clamp(
    (((weather.current.apparent ?? weather.current.temp) - Math.min(today?.min ?? 0, weather.current.temp) + 4) /
      Math.max(8, (today?.max ?? 20) - (today?.min ?? 0) + 8)) *
      100,
    6,
    94,
  );

  return `<section class="card details-card details-card--pixel" aria-labelledby="details-title">
    <div class="card-head">
      <div><p class="eyebrow">${uiIcon("sparkles", 13)} ${escapeHtml(tr("details.eyebrow"))}</p><h2 id="details-title">${escapeHtml(
        tr("details.title"),
      )}</h2></div>
      <span class="subtle-pill">${escapeHtml(tr("details.subtitle"))}</span>
    </div>
    <div class="pixel-widgets-grid">
      <!-- 1. Precipitation Square Card -->
      <article class="pixel-widget pixel-widget--square">
        <div class="pixel-widget-head">${uiIcon("umbrella", 16)}<span>${escapeHtml(tr("details.precip"))}</span></div>
        <div class="pixel-precip-big"><strong>${escapeHtml(precipNum)}</strong> <span>${escapeHtml(precipUnit || "mm")}</span></div>
        <div class="pixel-precip-bars">
          ${precipBars(weather.hourly, state.units, 18, state.locale)}
        </div>
        <p class="pixel-widget-foot">${escapeHtml(
          (today?.precipitationSum ?? 0) > 0.1 || (today?.precipitationProbability ?? 0) >= 20
            ? `${tr("details.precipChance")} ${formatPercent(today?.precipitationProbability ?? 0, state.locale)}`
            : tr("nowcast.dry"),
        )}</p>
      </article>

      <!-- 2. Wind Circle Widget -->
      <article class="pixel-widget pixel-widget--circle">
        <svg class="pixel-bg-svg" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(138,180,248,0.12)" stroke-width="1.5" stroke-dasharray="3 5"/>
          <g transform="rotate(${windRot.toFixed(1)} 100 100)">
            <path d="M100 172 C78 130, 56 86, 62 56 C67 36, 133 36, 138 56 C144 86, 122 130, 100 172 Z" fill="rgba(138, 180, 248, 0.14)"/>
            <circle cx="100" cy="30" r="4.5" fill="#8ab4f8"/>
          </g>
        </svg>
        <div class="pixel-circle-content">
          <div class="pixel-widget-head pixel-widget-head--center">${uiIcon("wind", 16)}<span>${escapeHtml(tr("details.wind"))}</span></div>
          <div class="pixel-circle-main"><strong>${escapeHtml(windVal)}</strong> <span>${escapeHtml(windUnit())}</span></div>
          <p class="pixel-circle-sub">${escapeHtml(`${tr("details.windDir")} ${windDir} · ${tr("details.gust")} ${gustVal}`)}</p>
        </div>
      </article>

      <!-- 3. UV Index Scallop Cookie Widget -->
      <article class="pixel-widget pixel-widget--scallop">
        <svg class="pixel-bg-svg" viewBox="0 0 200 200" aria-hidden="true">
          <path d="${scallopD}" fill="#171922" stroke="rgba(138, 180, 248, 0.18)" stroke-width="1.5"/>
        </svg>
        <div class="pixel-circle-content">
          <div class="pixel-widget-head pixel-widget-head--center">${uiIcon("sun", 16)}<span>${escapeHtml(tr("details.uv"))}</span></div>
          <div class="pixel-circle-main"><strong>${escapeHtml(uv)}</strong></div>
          <p class="pixel-circle-sub">${escapeHtml(uvCat)} · ${escapeHtml(tr("details.uvToday"))} ${escapeHtml(localeNumber(today?.uvMax ?? uvNum, 1))}</p>
          <div class="pixel-uv-dots" aria-hidden="true">
            ${uvColors
              .map(
                (col, idx) =>
                  `<span class="${idx === activeUvDot ? "is-active" : ""}" style="--dot-color:${col}"></span>`,
              )
              .join("")}
          </div>
        </div>
      </article>

      <!-- 4. Humidity Square Card with Dynamic Wave Fill -->
      <article class="pixel-widget pixel-widget--square pixel-widget--humidity">
        <div class="pixel-widget-head">${uiIcon("droplet", 16)}<span>${escapeHtml(tr("details.humidity"))}</span></div>
        <div class="pixel-humidity-main">
          <div class="pixel-humidity-num">${humidity}<span>%</span></div>
          <p class="pixel-humidity-status">${escapeHtml(humidityDescription(humidity))}</p>
        </div>
        <svg class="pixel-humidity-wave" style="height:${waveHeightPct.toFixed(1)}%" viewBox="0 0 200 95" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 18 Q16 8 33 18 T66 18 T100 18 T133 18 T166 18 T200 18 L200 95 L0 95 Z" fill="rgba(138, 180, 248, 0.22)"/>
          <path d="M0 24 Q20 32 40 24 T80 24 T120 24 T160 24 T200 24 L200 95 L0 95 Z" fill="rgba(56, 189, 248, 0.2)"/>
        </svg>
        <div class="pixel-dew-row">
          <span class="pixel-dew-badge">${escapeHtml(formatTemp(weather.current.dewPoint, state.units, state.locale))}</span>
          <span class="pixel-dew-label">${escapeHtml(tr("details.dewPoint"))}</span>
        </div>
      </article>

      <!-- 5. Visibility Multi-Scallop Circle Widget -->
      <article class="pixel-widget pixel-widget--scallop">
        <svg class="pixel-bg-svg" viewBox="0 0 200 200" aria-hidden="true">
          <path d="${visScallopD}" fill="#171922" stroke="rgba(138, 180, 248, 0.16)" stroke-width="1.5"/>
          <circle cx="100" cy="100" r="66" fill="none" stroke="rgba(138, 180, 248, 0.1)" stroke-width="1" stroke-dasharray="3 4"/>
          <circle cx="100" cy="100" r="46" fill="none" stroke="rgba(138, 180, 248, 0.07)" stroke-width="1"/>
        </svg>
        <div class="pixel-circle-content pixel-circle-content--vis">
          <div class="pixel-widget-head pixel-widget-head--center">${uiIcon("eye", 16)}<span>${escapeHtml(tr("details.visibility"))}</span></div>
          <div class="pixel-circle-main"><strong>${escapeHtml(visNum)}</strong> <span>${escapeHtml(visUnit || "km")}</span></div>
          <p class="pixel-circle-sub">${escapeHtml(visibilityText)}</p>
        </div>
      </article>

      <!-- 6. Pressure Circle Gauge -->
      <article class="pixel-widget pixel-widget--circle">
        <svg class="pixel-bg-svg" viewBox="0 0 200 200" aria-hidden="true">
          <path d="M 38 158 A 84 84 0 1 1 162 158" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="11" stroke-linecap="round"/>
          <path d="M 38 158 A 84 84 0 1 1 162 158" fill="none" stroke="#8ab4f8" stroke-width="11" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${(100 - pressurePct * 100).toFixed(1)}"/>
        </svg>
        <div class="pixel-circle-content">
          <div class="pixel-widget-head pixel-widget-head--center">${uiIcon("gauge", 16)}<span>${escapeHtml(tr("details.pressure"))}</span></div>
          <div class="pixel-circle-main pixel-circle-main--pressure"><strong>${escapeHtml(pressureNum)}</strong></div>
          <p class="pixel-circle-sub">${escapeHtml(pressureUnit)} · ${trendArrow} ${escapeHtml(tr(`details.${trend}`))}</p>
        </div>
      </article>

      <!-- 7. Cloud Cover Expressive Square Card -->
      <article class="pixel-widget pixel-widget--square pixel-widget--cloud">
        <div class="pixel-widget-head">${uiIcon("cloud", 16)}<span>${escapeHtml(tr("details.cloud"))}</span></div>
        <div class="pixel-cloud-center">
          <div class="pixel-precip-big"><strong>${cloudCover}</strong><span>%</span></div>
          <div class="pixel-cloud-meter" aria-hidden="true">
            <span style="width:${clamp(cloudCover, 6, 100)}%"></span>
          </div>
        </div>
        <p class="pixel-widget-foot">${escapeHtml(cloudText)}</p>
      </article>

      <!-- 8. Comfort / Feels Like Expressive Pill Card -->
      <article class="pixel-widget pixel-widget--square pixel-widget--comfort">
        <div class="pixel-widget-head">${uiIcon("thermometer", 16)}<span>${escapeHtml(tr("details.comfort"))}</span></div>
        <div class="pixel-precip-big"><strong>${escapeHtml(
          formatTemp(weather.current.apparent, state.units, state.locale),
        )}</strong></div>
        <div class="pixel-comfort-bar-wrap">
          <div class="pixel-comfort-track">
            <span style="left:${comfortPos.toFixed(1)}%"></span>
          </div>
          <p class="pixel-widget-foot">${escapeHtml(comfortText)}</p>
        </div>
      </article>
    </div>
  </section>`;
}

function nothingDetailsMarkup(weather) {
  const isFr = state.locale === "fr";
  const uv = Math.round(weather.current.uvIndex ?? 0);
  const uvTitle = isFr ? "Indice UV" : tr("details.uv");
  const uvCat = isFr
    ? (uv <= 2 ? "Minimum" : uv <= 5 ? "Faible" : uv <= 7 ? "Modéré" : "Élevé")
    : tr(`details.uv${capitalize(uvCategory(weather.current.uvIndex))}`);

  const visibility = weather.current.visibility;
  const visKm = Math.round(state.units === "imperial" ? visibility * 0.621371 : visibility);
  const visTitle = isFr ? "Visibilité" : tr("details.visibility");
  const visLabel = isFr
    ? (visKm >= 20 ? "Excellente" : visKm >= 10 ? "Bonne" : visKm >= 4 ? "Moyenne" : "Faible")
    : (visibility > 10 ? tr("details.visibilityGood").split("/")[0].trim() : tr("details.visibilityModerate"));

  const windSpeed = Math.round(weather.current.windSpeed);
  const windUnit = state.units === "imperial" ? "mph" : "km/h";
  const windSpeedText = `${windSpeed} ${windUnit}`;
  const windTitle = isFr ? "Vitesse du vent" : tr("details.wind");
  const windLevel = isFr
    ? (windSpeed < 10 ? "Calme" : windSpeed < 25 ? "Modéré" : "Fort")
    : (windSpeed < 10 ? "Calm" : windSpeed < 25 ? "Moderate" : "Strong");
  const windDir = compassPoint(weather.current.windDirection, "en");
  const windRot = Number(weather.current.windDirection) || 0;
  const windRad = ((windRot - 90) * Math.PI) / 180;
  const ptrX = (80 + 34 * Math.cos(windRad)).toFixed(1);
  const ptrY = (54 + 34 * Math.sin(windRad)).toFixed(1);
  const lblX = (80 + 44 * Math.cos(windRad)).toFixed(1);
  const lblY = (54 + 44 * Math.sin(windRad)).toFixed(1);

  const humidity = Math.round(weather.current.humidity);
  const humTitle = isFr ? "HUMIDITÉ" : escapeHtml(tr("details.humidity").toUpperCase());
  const humLevelY = (84 - (humidity / 100) * 54).toFixed(1);

  const pressureVal = localeNumber(weather.current.pressure, 1);
  const pressureNum = Number(weather.current.pressure) || 1013;
  const pPct = clamp((pressureNum - 975) / 65, 0, 1);
  const pAngle = -140 + pPct * 280;
  const pRad = ((pAngle - 90) * Math.PI) / 180;
  const indX = (80 + 58 * Math.cos(pRad)).toFixed(1);
  const indY = (80 + 58 * Math.sin(pRad)).toFixed(1);
  const pTicks = Array.from({ length: 36 }, (_, i) => {
    const a = ((i * 10 - 90) * Math.PI) / 180;
    const isCardinal = i === 9 || i === 27;
    const r = isCardinal ? 1.8 : 1.1;
    const fill = isCardinal ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.18)";
    const x = (80 + 58 * Math.cos(a)).toFixed(1);
    const y = (80 + 58 * Math.sin(a)).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  }).join("");

  const aqi = Math.round(weather.airQuality?.aqi ?? 22);
  const aqiTitle = isFr ? "Qualité de l’air" : tr("air.title");
  const aqiLabel = isFr
    ? (aqi <= 20 ? "Excellente" : aqi <= 40 ? "Correct" : aqi <= 60 ? "Moyen" : "Mauvais")
    : (weather.airQuality ? tr(`air.level.${aqiKey(weather.airQuality.level)}`) : tr("air.level.good"));
  const aqiCols = 8;
  const aqiRows = 5;
  const activeCols = clamp(Math.round((aqi / 100) * aqiCols), 1, aqiCols);
  const aqiDots = [];
  for (let r = 0; r < aqiRows; r += 1) {
    for (let c = 0; c < aqiCols; c += 1) {
      const active = c < activeCols;
      aqiDots.push(
        `<circle cx="${18 + c * 17.5}" cy="${16 + r * 16}" r="${active ? 2.6 : 1.8}" fill="${
          active ? "#ffffff" : "rgba(255,255,255,0.2)"
        }"/>`,
      );
    }
  }

  const sunTitle = isFr ? "Lever du soleil & Coucher de soleil" : tr("sun.title");
  const daylight = formatDaylight(weather.sun.daylightSeconds, state.locale);
  const daylightSub = isFr ? "Lumière du jour" : "Daylight";
  const sunrise = formatHour(weather.sun.sunrise);
  const sunset = formatHour(weather.sun.sunset);
  const nowParts = localTimeParts(weather);
  const nowMin = nowParts.minutes;
  const sunriseMin = clockToMinutes(weather.sun.sunrise) ?? 360;
  const sunsetMin = clockToMinutes(weather.sun.sunset) ?? 1080;
  let sunX = 80;
  let sunY = 22;
  if (nowMin >= sunriseMin && nowMin <= sunsetMin) {
    const p = (nowMin - sunriseMin) / Math.max(1, sunsetMin - sunriseMin);
    sunX = (38 + p * 84).toFixed(1);
    sunY = (46 - 24 * Math.sin(p * Math.PI)).toFixed(1);
  } else {
    if (nowMin > sunsetMin) {
      const p = (nowMin - sunsetMin) / Math.max(1, 1440 - sunsetMin + sunriseMin);
      sunX = clamp(122 + p * 30, 8, 152).toFixed(1);
      sunY = clamp(46 + 16 * Math.sin(p * Math.PI), 46, 62).toFixed(1);
    } else {
      const p = (1440 - sunsetMin + nowMin) / Math.max(1, 1440 - sunsetMin + sunriseMin);
      sunX = clamp(8 + (nowMin / Math.max(1, sunriseMin)) * 30, 8, 38).toFixed(1);
      sunY = clamp(62 - 16 * (nowMin / Math.max(1, sunriseMin)), 46, 62).toFixed(1);
    }
  }

  const apparentVal = Math.round(weather.current.apparent);

  return `<section class="card details-card details-card--nothing" aria-labelledby="details-title">
    <div class="nothing-widgets-grid">
      <!-- 1. White Circle: Sensation -->
      <article class="nothing-tile nothing-tile--white-circle">
        <span class="nothing-circle-kicker">${isFr ? "SENSATION" : escapeHtml(tr("common.feels").toUpperCase())}</span>
        <div class="nothing-circle-val">
          <span class="nothing-circle-num">${apparentVal}</span>
          <svg class="nothing-deg-diamond" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <circle cx="5" cy="1.6" r="1.3" fill="#000000"/>
            <circle cx="8.4" cy="5" r="1.3" fill="#000000"/>
            <circle cx="5" cy="8.4" r="1.3" fill="#000000"/>
            <circle cx="1.6" cy="5" r="1.3" fill="#000000"/>
          </svg>
        </div>
      </article>

      <!-- 2. UV Index Wireframe 3D Dome -->
      <article class="nothing-tile">
        <div class="nothing-tile-head">
          <span class="nothing-tile-title">${escapeHtml(uvTitle)}</span>
          <span class="nothing-tile-sub">${String(uv).padStart(2, "0")} · ${escapeHtml(uvCat)}</span>
        </div>
        <svg class="nothing-wire-svg nothing-wire-svg--dome" viewBox="0 0 160 100" aria-hidden="true">
          <ellipse cx="80" cy="86" rx="54" ry="14" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="1.2"/>
          <ellipse cx="80" cy="74" rx="50" ry="12" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1"/>
          <ellipse cx="80" cy="62" rx="42" ry="10" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>
          <ellipse cx="80" cy="48" rx="30" ry="7" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="1"/>
          <path d="M 26 86 C 26 34, 134 34, 134 86" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>
        </svg>
      </article>

      <!-- 3. Air Quality 8x5 Dot Matrix Grid -->
      <article class="nothing-tile">
        <div class="nothing-tile-head">
          <span class="nothing-tile-title">${escapeHtml(aqiTitle)}</span>
          <span class="nothing-tile-sub">${aqi} · ${escapeHtml(aqiLabel)}</span>
        </div>
        <svg class="nothing-wire-svg nothing-wire-svg--aqi" viewBox="0 0 160 92" aria-hidden="true">
          ${aqiDots.join("")}
        </svg>
      </article>

      <!-- 4. Visibility Radar Cone -->
      <article class="nothing-tile">
        <div class="nothing-tile-head">
          <span class="nothing-tile-title">${escapeHtml(visTitle)}</span>
          <span class="nothing-tile-sub">${visKm} · ${escapeHtml(visLabel)}</span>
        </div>
        <svg class="nothing-wire-svg nothing-wire-svg--vis" viewBox="0 0 160 94" aria-hidden="true">
          <line x1="20" y1="58" x2="142" y2="22" stroke="#ffffff" stroke-width="1.2"/>
          <line x1="20" y1="58" x2="142" y2="78" stroke="#ffffff" stroke-width="1.2"/>
          <path d="M 142 22 A 110 110 0 0 1 142 78" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="1.2" stroke-dasharray="2 2.5"/>
        </svg>
      </article>

      <!-- 5. Wind Speed Circle with Red Direction Pointer -->
      <article class="nothing-tile">
        <div class="nothing-tile-head">
          <span class="nothing-tile-title">${escapeHtml(windTitle)}</span>
          <span class="nothing-tile-sub">${windSpeedText} · ${escapeHtml(windLevel)}</span>
        </div>
        <svg class="nothing-wire-svg nothing-wire-svg--wind" viewBox="0 0 160 106" aria-hidden="true">
          <circle cx="80" cy="54" r="34" fill="none" stroke="rgba(255,255,255,0.7)" stroke-width="1.2"/>
          <line x1="80" y1="54" x2="${ptrX}" y2="${ptrY}" stroke="#d71920" stroke-width="2"/>
          <text x="${lblX}" y="${lblY}" text-anchor="middle" dominant-baseline="central" fill="#d71920" font-size="10" font-weight="700" font-family="var(--font-ui)">${escapeHtml(windDir)}</text>
        </svg>
      </article>

      <!-- 6. Humidity 3D Wireframe Cylinder -->
      <article class="nothing-tile">
        <div class="nothing-tile-head">
          <span class="nothing-tile-title">${escapeHtml(humTitle)}</span>
          <span class="nothing-tile-sub">${humidity} %</span>
        </div>
        <svg class="nothing-wire-svg nothing-wire-svg--hum" viewBox="0 0 160 106" aria-hidden="true">
          <ellipse cx="80" cy="30" rx="34" ry="9" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="1.2"/>
          <line x1="46" y1="30" x2="46" y2="84" stroke="rgba(255,255,255,0.75)" stroke-width="1.2"/>
          <line x1="114" y1="30" x2="114" y2="84" stroke="rgba(255,255,255,0.75)" stroke-width="1.2"/>
          <ellipse cx="80" cy="${humLevelY}" rx="34" ry="9" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.5)" stroke-width="1.1"/>
          <ellipse cx="80" cy="84" rx="34" ry="9" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="1.2"/>
        </svg>
      </article>

      <!-- 7. Pressure Dark Circular Dial -->
      <article class="nothing-tile nothing-tile--pressure">
        <svg class="nothing-dial-svg" viewBox="0 0 160 160" aria-hidden="true">
          ${pTicks}
          <circle cx="${indX}" cy="${indY}" r="7" fill="#ffffff"/>
        </svg>
        <div class="nothing-pressure-content">
          <span class="nothing-pressure-val">${pressureVal}</span>
          <span class="nothing-pressure-unit">mbar</span>
        </div>
      </article>

      <!-- 8. Sunrise & Sunset Horizon Sine Wave -->
      <article class="nothing-tile nothing-tile--sun">
        <div class="nothing-tile-head">
          <span class="nothing-tile-title">${escapeHtml(sunTitle)}</span>
          <span class="nothing-tile-sub">${escapeHtml(daylight)} · ${escapeHtml(daylightSub)}</span>
        </div>
        <svg class="nothing-wire-svg nothing-wire-svg--sun" viewBox="0 0 160 84" aria-hidden="true">
          <line x1="8" y1="46" x2="152" y2="46" stroke="rgba(255,255,255,0.25)" stroke-dasharray="2 3" stroke-width="1"/>
          <path d="M 8 62 C 42 62, 54 22, 80 22 C 106 22, 118 62, 152 62" fill="none" stroke="#ffffff" stroke-width="1.3"/>
          <circle cx="${sunX}" cy="${sunY}" r="3.5" fill="#d71920" class="nothing-sun-dot"/>
          <text x="10" y="78" fill="#8e8e93" font-size="9" font-family="var(--font-ui)">${escapeHtml(sunrise)}</text>
          <text x="150" y="78" text-anchor="end" fill="#8e8e93" font-size="9" font-family="var(--font-ui)">${escapeHtml(sunset)}</text>
        </svg>
      </article>
    </div>
  </section>`;
}

function detailsMarkup(weather) {
  if (state.theme === "pixel") return pixelDetailsMarkup(weather);
  if (state.theme === "nothing") return nothingDetailsMarkup(weather);

  const today = weather.daily[0];
  const trend = pressureTrend(weather.hourly);
  const uv = weather.current.uvIndex;
  const visibility = weather.current.visibility;
  const visibilityText =
    visibility > 10
      ? tr("details.visibilityGood")
      : visibility >= 5
        ? tr("details.visibilityModerate")
        : visibility >= 1
          ? tr("details.visibilityHaze")
          : tr("details.visibilityFog");
  const cloudText =
    weather.current.cloudCover < 25
      ? tr("details.cloudFew")
      : weather.current.cloudCover < 75
        ? tr("details.cloudBroken")
        : tr("details.cloudOvercast");
  const feelsDelta = weather.current.apparent - weather.current.temp;
  const comfortText =
    feelsDelta < -1.5
      ? tr("details.comfortCooler")
      : feelsDelta > 1.5
        ? tr("details.comfortWarmer")
        : tr("details.comfortAligned");

  return `<section class="card details-card" aria-labelledby="details-title">
    <div class="card-head">
      <div><p class="eyebrow">${escapeHtml(tr("details.eyebrow"))}</p><h2 id="details-title">${escapeHtml(
        tr("details.title"),
      )}</h2></div>
      <span class="subtle-pill">${escapeHtml(tr("details.subtitle"))}</span>
    </div>
    <div class="details-grid">
      <article class="detail-tile detail-tile--precip">
        <div class="detail-head">${uiIcon("umbrella", 17)}<span>${escapeHtml(
          tr("details.precip"),
        )}</span><small>${escapeHtml(tr("details.precipSub"))}</small></div>
        <div class="detail-main">
          <div class="detail-value">${escapeHtml(
            formatPrecip(today?.precipitationSum ?? 0, state.units, state.locale),
          )}</div>
          <div class="detail-sub">${escapeHtml(
            tr("details.precipChance"),
          )} ${formatPercent(today?.precipitationProbability ?? 0, state.locale)}</div>
        </div>
        <div class="detail-bottom">
          ${precipBars(weather.hourly, state.units, 24, state.locale)}
        </div>
      </article>

      <article class="detail-tile detail-tile--wind">
        <div class="detail-head">${uiIcon("wind", 17)}<span>${escapeHtml(tr("details.wind"))}</span><small>${escapeHtml(
          tr("details.windDir"),
        )} ${escapeHtml(compassPoint(weather.current.windDirection, state.locale))}</small></div>
        <div class="detail-main detail-main--center">
          ${windCompass(
            weather.current.windDirection,
            weather.current.windSpeed,
            weather.current.windGust,
            state.units,
            state.locale,
            tr,
          )}
        </div>
      </article>

      <article class="detail-tile detail-tile--uv">
        <div class="detail-head">${uiIcon("sun", 17)}<span>${escapeHtml(tr("details.uv"))}</span><small>${escapeHtml(
          tr("details.uvToday"),
        )}</small></div>
        <div class="detail-main detail-main--center">
          ${uvArc(uv, today?.uvMax ?? uv, state.locale, tr)}
        </div>
      </article>

      <article class="detail-tile detail-tile--visibility">
        <div class="detail-head">${uiIcon("eye", 17)}<span>${escapeHtml(
          tr("details.visibility"),
        )}</span><small>${escapeHtml(tr("details.visibilitySub"))}</small></div>
        <div class="detail-main">
          <div class="detail-value">${escapeHtml(
            formatVisibility(visibility, state.units, state.locale),
          )}</div>
          <div class="detail-sub">${escapeHtml(visibilityText)}</div>
        </div>
        <div class="detail-bottom">
          ${visibilityBar(visibility, state.units, state.locale)}
        </div>
      </article>

      <article class="detail-tile detail-tile--humidity">
        <div class="detail-head">${uiIcon("droplet", 17)}<span>${escapeHtml(
          tr("details.humidity"),
        )}</span><small>${escapeHtml(tr("details.humiditySub"))}</small></div>
        <div class="detail-main detail-main--center">
          <div class="humidity-body">
            ${humidityDrop(weather.current.humidity)}
            <div class="humidity-copy">
              <strong>${escapeHtml(
                humidityDescription(weather.current.humidity),
              )}</strong>
              <p>${escapeHtml(tr("details.dewPoint"))} : <b>${escapeHtml(
                formatTemp(weather.current.dewPoint, state.units, state.locale),
              )}</b></p>
            </div>
          </div>
        </div>
      </article>

      <article class="detail-tile detail-tile--pressure">
        <div class="detail-head">${uiIcon("gauge", 17)}<span>${escapeHtml(
          tr("details.pressure"),
        )}</span><small>${escapeHtml(tr("details.pressureTrend"))}</small></div>
        <div class="detail-main detail-main--center">
          ${pressureGauge(
            weather.current.pressure,
            trend,
            state.units,
            state.locale,
            tr,
          )}
        </div>
      </article>

      <article class="detail-tile detail-tile--cloud">
        <div class="detail-head">${uiIcon("cloud", 17)}<span>${escapeHtml(
          tr("details.cloud"),
        )}</span><small>${escapeHtml(tr("details.cloudSub"))}</small></div>
        <div class="detail-main detail-main--center">
          <div class="cloud-body">
            ${cloudDonut(weather.current.cloudCover)}
            <div class="cloud-copy">
              <strong>${escapeHtml(cloudText)}</strong>
              <p>${escapeHtml(tr("details.cloudCover"))}</p>
            </div>
          </div>
        </div>
      </article>

      <article class="detail-tile detail-tile--comfort">
        <div class="detail-head">${uiIcon("thermometer", 17)}<span>${escapeHtml(
          tr("details.comfort"),
        )}</span><small>${escapeHtml(tr("details.comfortSub"))}</small></div>
        <div class="detail-main">
          <div class="detail-value">${escapeHtml(
            formatTemp(weather.current.apparent, state.units, state.locale),
          )}</div>
          <div class="detail-sub">${escapeHtml(comfortText)}</div>
        </div>
        <div class="detail-bottom">
          <div class="comfort-scale">
            <span class="comfort-dot" style="left:${clamp(
              ((weather.current.apparent - Math.min(today?.min ?? 0, weather.current.temp) + 4) /
                Math.max(8, (today?.max ?? 20) - (today?.min ?? 0) + 8)) *
                100,
              4,
              96,
            )}%"></span>
          </div>
          <div class="comfort-labels"><span>${escapeHtml(
            formatTemp(today?.min ?? weather.current.temp, state.units, state.locale),
          )}</span><span>${escapeHtml(
            formatTemp(today?.max ?? weather.current.temp, state.units, state.locale),
          )}</span></div>
        </div>
      </article>
    </div>
  </section>`;
}

function formatMinutesClock(totalMinutes) {
  if (totalMinutes == null || !Number.isFinite(totalMinutes)) return "—";
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = String(Math.floor(norm / 60)).padStart(2, "0");
  const m = String(norm % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function sunMarkup(weather) {
  const now = localTimeParts(weather);
  const sunriseMin = clockToMinutes(weather.sun.sunrise);
  const sunsetMin = clockToMinutes(weather.sun.sunset);
  const isDayNow = now.minutes >= (sunriseMin ?? 0) && now.minutes < (sunsetMin ?? 1440);
  const nextTarget = isDayNow ? sunsetMin : clockToMinutes(weather.daily[1]?.sunrise || weather.sun.sunrise);
  const countdown = nextTarget != null ? formatDurationFromNow(now.minutes, nextTarget) : "—";
  const goldenHourWindow =
    sunsetMin != null
      ? `${formatMinutesClock(sunsetMin - 48)} – ${formatMinutesClock(sunsetMin)}`
      : "—";
  return `<section class="card sun-card" aria-labelledby="sun-title">
    <div class="card-head">
      <div><p class="eyebrow">${escapeHtml(tr("sun.eyebrow"))}</p><h2 id="sun-title">${escapeHtml(
        tr("sun.title"),
      )}</h2></div>
      <span class="subtle-pill">${escapeHtml(
        isDayNow ? tr("sun.untilSunset", { time: countdown }) : tr("sun.untilSunrise", { time: countdown }),
      )}</span>
    </div>
    ${sunArc({
      sunrise: weather.sun.sunrise,
      sunset: weather.sun.sunset,
      nowMinutes: now.minutes,
      isDay: isDayNow,
      locale: state.locale,
      translate: tr,
    })}
    <div class="sun-stats sun-stats--4">
      <div><span>${escapeHtml(tr("sun.rise"))}</span><b>${escapeHtml(formatHour(weather.sun.sunrise))}</b></div>
      <div><span>${escapeHtml(tr("sun.solarNoon"))}</span><b>${escapeHtml(formatHour(weather.sun.solarNoon))}</b></div>
      <div><span>${escapeHtml(tr("sun.set"))}</span><b>${escapeHtml(formatHour(weather.sun.sunset))}</b></div>
      <div><span>${escapeHtml(tr("sun.daylight"))}</span><b>${escapeHtml(
        formatDaylight(weather.sun.daylightSeconds, state.locale),
      )}</b></div>
    </div>
    <div class="moon-row">
      <span class="moon-visual">${
        state.theme === "nothing"
          ? nothingMoonDotGlyph(weather.sun.moon.nameKey, 56, tr("sun.moon"))
          : moonIcon(
              weather.sun.moon.phase,
              weather.sun.moon.illumination,
              56,
            )
      }</span>
      <div class="moon-copy"><span class="moon-kicker">${escapeHtml(tr("sun.moon"))}</span><strong>${escapeHtml(
        tr(`sun.phase.${weather.sun.moon.nameKey}`),
      )}</strong><small>${escapeHtml(
        tr("sun.illumination", { n: weather.sun.moon.illumination }),
      )}</small></div>
      <div class="golden-hour-pill">
        <span>${uiIcon("sun", 12)} ${escapeHtml(tr("sun.goldenHour"))}</span>
        <b>${escapeHtml(goldenHourWindow)}</b>
      </div>
    </div>
  </section>`;
}

function airMarkup(weather) {
  const air = weather.airQuality;
  if (!air) {
    return `<section class="card air-card" aria-labelledby="air-title">
      <div class="card-head"><div><p class="eyebrow">${escapeHtml(tr("air.eyebrow"))}</p><h2 id="air-title">${escapeHtml(
        tr("air.title"),
      )}</h2></div></div>
      <p class="empty-copy">${escapeHtml(tr("air.noData"))}</p>
    </section>`;
  }
  const level = aqiKey(air.level);
  const pollenValues = Object.entries(air.pollen || {}).filter(([, value]) => value != null);
  const pollenMax = pollenValues.length ? Math.max(...pollenValues.map(([, value]) => value)) : 0;
  const pollenLevel = pollenMax <= 0 ? "none" : pollenMax < 10 ? "low" : pollenMax < 50 ? "moderate" : "high";
  const pollenSpecies = [
    ["alder", air.pollen?.alder],
    ["birch", air.pollen?.birch],
    ["grass", air.pollen?.grass],
    ["mugwort", air.pollen?.mugwort],
    ["olive", air.pollen?.olive],
    ["ragweed", air.pollen?.ragweed],
  ].filter(([, val]) => val != null);

  return `<section class="card air-card" aria-labelledby="air-title">
    <div class="card-head">
      <div><p class="eyebrow">${escapeHtml(tr("air.eyebrow"))}</p><h2 id="air-title">${escapeHtml(
        tr("air.title"),
      )}</h2></div>
      <span class="aqi-pill" style="--aqi-color:${aqiColor(air.level)}">${escapeHtml(
        tr(`air.level.${level}`),
      )}</span>
    </div>
    <div class="air-main">
      <div class="air-index"><strong>${Math.round(air.aqi)}</strong><span>${escapeHtml(
        tr("air.aqi"),
      )}</span></div>
      <div class="air-copy">
        <p>${escapeHtml(tr(`air.level.${level}`))}${air.usAqi != null ? ` · <small class="air-us-tag">US AQI ${Math.round(air.usAqi)}</small>` : ""}</p>
        <small>${escapeHtml(tr("air.updated", { time: formatHour(air.updatedAt) }))}</small>
      </div>
    </div>
    ${aqiBar(air.aqi, state.locale, tr)}
    ${aqiSparkline(air.hourlyAqi, weather, state.locale, tr)}
    <div class="air-pollutants">
      <div><span>${escapeHtml(tr("air.pm25"))}</span><b>${air.pm2_5 == null ? "—" : localeNumber(air.pm2_5, 1)}</b><small>µg/m³</small></div>
      <div><span>${escapeHtml(tr("air.pm10"))}</span><b>${air.pm10 == null ? "—" : localeNumber(air.pm10, 1)}</b><small>µg/m³</small></div>
      <div><span>${escapeHtml(tr("air.no2"))}</span><b>${air.no2 == null ? "—" : localeNumber(air.no2, 1)}</b><small>µg/m³</small></div>
      <div><span>${escapeHtml(tr("air.o3"))}</span><b>${air.o3 == null ? "—" : localeNumber(air.o3, 0)}</b><small>µg/m³</small></div>
    </div>
    <div class="pollen-row">
      <span class="pollen-icon">${uiIcon("leaf", 15)}</span>
      <div><span>${escapeHtml(tr("air.pollen"))}</span><strong>${escapeHtml(
        pollenLevel === "none"
          ? tr("air.pollenNone")
          : tr(`air.pollen${capitalize(pollenLevel)}`),
      )}</strong></div>
      <span class="pollen-bars">${[0, 1, 2, 3]
        .map(
          (index) =>
            `<i class="${pollenMax > index * 12 ? "is-on" : ""}" style="--i:${index}"></i>`,
        )
        .join("")}</span>
    </div>
    ${
      pollenSpecies.length
        ? `<div class="pollen-species">
            ${pollenSpecies
              .map(([key, val]) => {
                const active = val > 0.5;
                const high = val >= 25;
                return `<span class="pollen-chip ${active ? (high ? "is-high" : "is-active") : ""}">
                  <i></i><span>${escapeHtml(tr(`data.${key}`))}</span><b>${localeNumber(val, 0)}</b>
                </span>`;
              })
              .join("")}
          </div>`
        : ""
    }
  </section>`;
}

function nowcastMarkup(weather) {
  const points = weather.nowcast || [];
  const hasData = points.length > 0;
  const maxProbability = hasData ? Math.max(...points.map((point) => point.probability)) : 0;
  const total = points.reduce((sum, point) => sum + point.precipitation, 0);
  const wet = hasData && (total >= 0.08 || maxProbability >= 50);
  return `<section class="card nowcast-card" aria-labelledby="nowcast-title">
    <div class="card-head">
      <div><p class="eyebrow">${escapeHtml(tr("nowcast.eyebrow"))}</p><h2 id="nowcast-title">${escapeHtml(
        tr("nowcast.title"),
      )}</h2></div>
      <span class="nowcast-state ${wet ? "is-wet" : "is-dry"}">${uiIcon(
        wet ? "umbrella" : "check",
        14,
      )}${escapeHtml(
        hasData ? (wet ? tr("nowcast.rain") : tr("nowcast.dry")) : tr("nowcast.unavailable"),
      )}</span>
    </div>
    <p class="nowcast-copy">${escapeHtml(
      hasData ? (wet ? tr("nowcast.rainSub") : tr("nowcast.drySub")) : tr("nowcast.noData"),
    )}</p>
    ${nowcastBars(points, state.units, tr, state.locale)}
    <div class="nowcast-foot">
      ${
        hasData
          ? `<span>${uiIcon("clock", 12)} ${escapeHtml(
              tr("nowcast.chance", { n: Math.round(maxProbability) }),
            )}</span>`
          : `<span>${escapeHtml(tr("nowcast.noData"))}</span>`
      }
      <span>${escapeHtml(tr("nowcast.sub"))}</span>
    </div>
  </section>`;
}

function footerMarkup() {
  if (state.theme === "nothing") {
    const text = state.locale === "fr"
      ? "DONNÉES MÉTÉOROLOGIQUES FOURNIES PAR OPEN-METEO & IRM"
      : "WEATHER DATA PROVIDED BY OPEN-METEO & IRM";
    return `<footer class="page-end page-end--nothing">
      <p class="nothing-provider-credit">${escapeHtml(text)}</p>
    </footer>`;
  }

  return `<footer class="page-end">
    <button class="button button--ghost page-end-data-btn" data-action="open-data">
      ${uiIcon("database", 17)}
      <span>${escapeHtml(tr("footer.dataExplorer"))}</span>
    </button>
    <p class="page-end-legal">
      <small>${escapeHtml(tr("footer.license"))} · <a href="https://www.meteo.be/" target="_blank" rel="noreferrer noopener">${escapeHtml(tr("footer.official"))}</a></small>
    </p>
  </footer>`;
}

/* ------------------------------------------------------------------ */
/* Main render                                                         */
/* ------------------------------------------------------------------ */

function renderApp(options = {}) {
  if (!state.weather) return;
  const weather = state.weather;
  const group = weatherGroup(weather.current.code);
  document.title = `${displayName(state.place)} — DFWMeteo`;

  const isNothing = state.theme === "nothing";
  const dashboardContent = isNothing
    ? `${hourlyMarkup(weather)}
       ${dailyMarkup(weather)}
       ${detailsMarkup(weather)}
       ${precipMapMarkup(weather, {
         tr,
         units: state.units,
         locale: state.locale,
         theme: state.theme,
         placeName: displayName(state.place),
         radarSource: state.radarSource,
       })}
       ${modelsMarkup(weather)}
       ${nowcastMarkup(weather)}
       ${briefMarkup(weather)}`
    : `${briefMarkup(weather)}
       ${modelsMarkup(weather)}
       ${hourlyMarkup(weather)}
       ${dailyMarkup(weather)}
       ${sunMarkup(weather)}
       ${precipMapMarkup(weather, {
         tr,
         units: state.units,
         locale: state.locale,
         theme: state.theme,
         placeName: displayName(state.place),
         radarSource: state.radarSource,
       })}
       ${airMarkup(weather)}
       ${nowcastMarkup(weather)}
       ${detailsMarkup(weather)}`;

  app.innerHTML = `${headerMarkup()}
    ${state.cached || weather.meta.mode === "cache" ? dataBannerMarkup(weather) : ""}
    <main id="main" class="shell">
      ${favoritesBarMarkup()}
      ${heroMarkup(weather)}
      ${advisoryMarkup(weather)}
      <div class="dashboard">
        ${dashboardContent}
      </div>
      ${footerMarkup()}
    </main>`;
  document.body.dataset.weather = group;
  document.body.dataset.day = weather.current.isDay ? "day" : "night";
  updateRefreshButton();
  initPrecipMap({
    weather,
    tr,
    units: state.units,
    locale: state.locale,
    theme: state.theme,
    placeName: displayName(state.place),
    force: options.force || false,
    radarSource: state.radarSource,
  });
  syncModalInert();
  requestAnimationFrame(() => {
    document.documentElement.classList.add("is-rendered");
    document.querySelectorAll(".card, .hero, .advisory-bar").forEach((element, index) => {
      element.style.setProperty("--reveal-index", String(index));
    });
    window.DFWMeteoGlass?.afterRender(state.theme);
    setTimeout(() => {
      document.documentElement.classList.add("has-rendered");
    }, 750);
  });
}

function dataBannerMarkup(weather) {
  return `<div class="data-banner" role="status">
    <span class="data-banner-icon">${uiIcon("info", 15)}</span>
    <p><b>${escapeHtml(tr("error.cachedTitle"))}</b> ${escapeHtml(
      tr("error.cachedBody"),
    )}</p>
    <span class="data-banner-time">${escapeHtml(relativeUpdated(weather))}</span>
    <button class="data-banner-action" data-action="refresh">${uiIcon("refresh", 13)} ${escapeHtml(
      tr("common.retry"),
    )}</button>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Modal shell & content                                               */
/* ------------------------------------------------------------------ */

function syncModalInert() {
  const modalOpen = Boolean(state.modal);
  app.inert = modalOpen;
  if (modalOpen) app.setAttribute("aria-hidden", "true");
  else app.removeAttribute("aria-hidden");
  document.body.classList.toggle("modal-open", modalOpen);
}

function openModal(type, payload = null, { pushHistory = true } = {}) {
  state.modalTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  state.modal = { type, payload };
  if (type === "search") {
    resetSearch();
  }
  syncModalInert();
  renderModal({ focus: true });
  if (pushHistory && window.history?.pushState) {
    try {
      window.history.pushState({ dfwModal: type }, "");
    } catch {}
  }
}

function closeModal({ popHistory = true } = {}) {
  if (!state.modal) return;
  if (state.modal.type === "search") cancelSearch();
  state.modal = null;
  state.modalPayload = null;
  modalRoot.innerHTML = "";
  syncModalInert();
  const trigger = state.modalTrigger;
  state.modalTrigger = null;
  if (trigger?.isConnected) trigger.focus();

  if (popHistory && window.history?.state?.dfwModal) {
    try {
      window.history.back();
    } catch {}
  }
}

function renderModal({ focus = false, focusSelector = null } = {}) {
  if (!state.modal) {
    modalRoot.innerHTML = "";
    return;
  }
  const content = modalContent(state.modal);
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal">
    <div class="modal modal--${state.modal.type}" role="dialog" aria-modal="true" aria-labelledby="modal-title" data-modal-panel tabindex="-1">
      ${content}
    </div>
  </div>`;
  syncModalInert();
  if (focus) {
    const resolveTarget = () => {
      const dialog = modalRoot.querySelector(".modal");
      return (
        (focusSelector && dialog?.querySelector(focusSelector)) ||
        dialog?.querySelector("[data-autofocus]") ||
        dialog?.querySelector("input, button, [href], [tabindex]")
      );
    };
    resolveTarget()?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      const target = resolveTarget();
      if (target && document.activeElement !== target && document.activeElement === document.body) {
        target.focus({ preventScroll: true });
      }
    });
  }
}

function modalContent(modal) {
  switch (modal.type) {
    case "search":
      return searchModalContent();
    case "settings":
      return settingsModalContent();
    case "method":
      return methodModalContent();
    case "data":
      return dataModalContent();
    case "day":
      return dayModalContent(modal.payload);
    case "model":
      return modelModalContent(modal.payload);
    default:
      return "";
  }
}

function modalHeader({ eyebrow, title, closeLabel }) {
  return `<div class="modal-top">
    <div><p class="eyebrow">${escapeHtml(eyebrow)}</p><h2 id="modal-title">${escapeHtml(
      title,
    )}</h2></div>
    <button class="icon-button modal-close" data-action="close-modal" aria-label="${escapeHtml(
      closeLabel || tr("common.close"),
    )}">${uiIcon("x", 18)}</button>
  </div>`;
}

/* Search modal ------------------------------------------------------- */

function resetSearch() {
  cancelSearch();
  state.search = {
    query: "",
    results: [],
    loading: false,
    error: null,
    items: [],
    activeIndex: 0,
    controller: null,
    timer: null,
    locating: false,
  };
}

function cancelSearch() {
  if (state.search.timer) clearTimeout(state.search.timer);
  state.search.timer = null;
  state.search.controller?.abort();
  state.search.controller = null;
}

function searchModalContent() {
  const body = searchBodyMarkup();
  return `<div class="search-shell">
    ${modalHeader({
      eyebrow: tr("search.quick"),
      title: tr("search.title"),
      closeLabel: tr("nav.close"),
    })}
    <div class="search-field">
      ${uiIcon("search", 19)}
      <input id="search-input" type="text" placeholder="${escapeHtml(
        tr("search.placeholder"),
      )}" value="${escapeHtml(state.search.query)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${escapeHtml(
        tr("search.placeholder"),
      )}" aria-controls="search-body" aria-autocomplete="list" aria-expanded="true" data-search-input data-autofocus>
      <button class="search-clear ${state.search.query ? "is-visible" : ""}" data-action="clear-search" aria-label="${escapeHtml(
        tr("common.close"),
      )}">${uiIcon("x", 14)}</button>
      <kbd>esc</kbd>
    </div>
    <div class="search-results" id="search-body">${body}</div>
    <div class="search-footer">
      <span>${escapeHtml(tr("search.footer"))}</span>
      <span>${escapeHtml(tr("footer.models"))}</span>
    </div>
  </div>`;
}

function cityChipsMarkup(list, startIndex) {
  return list
    .map((item, chipIndex) => {
      const itemIndex = startIndex + chipIndex;
      const name = displayName(item.place);
      return `<button class="city-chip ${state.search.activeIndex === itemIndex ? "is-active" : ""}" data-action="select-place" data-index="${itemIndex}" id="search-item-${itemIndex}" aria-label="${escapeHtml(
        tr("search.resultAria", {
          name,
          country: countryLabel(item.place),
        }),
      )}"><span>${escapeHtml(name)}</span><small>${escapeHtml(
        countryLabel(item.place),
      )}</small></button>`;
    })
    .join("");
}

function quickBelgianFallback() {
  const items = BELGIAN_CITIES.slice(0, 8).map((city) => ({
    type: "place",
    place: presetPlace(city),
    preset: true,
  }));
  state.search.items = items;
  state.search.activeIndex = 0;
  return `<section class="search-section"><div class="search-section-head"><h3>${escapeHtml(
    tr("search.belgian"),
  )}</h3><span>${escapeHtml(tr("search.belgium"))}</span></div><div class="city-grid">${cityChipsMarkup(
    items,
    0,
  )}</div></section>`;
}

function searchBodyMarkup() {
  const query = state.search.query.trim();
  const items = [];

  if (query.length < 2) {
    items.push({ type: "locate" });
    const favoriteItems = state.favorites.map((place) => ({ type: "place", place, favorite: true }));
    items.push(...favoriteItems);
    const belgianItems = BELGIAN_CITIES.map((city) => ({
      type: "place",
      place: presetPlace(city),
      preset: true,
    }));
    items.push(...belgianItems);
    const globalItems = GLOBAL_CITIES.map((city) => ({
      type: "place",
      place: presetPlace(city),
      preset: true,
    }));
    items.push(...globalItems);
    state.search.items = items;

    let index = 0;
    const locateMarkup = `<button class="place-row place-row--locate ${state.search.activeIndex === index ? "is-active" : ""}" data-action="locate" data-index="${index}" id="search-item-${index}">
      <span class="locate-icon">${uiIcon(state.search.locating ? "refresh" : "locate", 18)}</span>
      <span class="place-copy"><b>${escapeHtml(
        state.search.locating ? tr("search.locating") : tr("search.useLocation"),
      )}</b><small>${escapeHtml(tr("search.locationHint"))}</small></span>
      ${uiIcon("arrowRight", 15)}
    </button>`;
    index += 1;

    const favoritesMarkup = favoriteItems.length
      ? `<section class="search-section"><div class="search-section-head"><h3>${escapeHtml(
          tr("search.favorites"),
        )}</h3><span>${favoriteItems.length}</span></div><div class="place-list">${favoriteItems
          .map((item, favoriteIndex) => {
            const itemIndex = index + favoriteIndex;
            return placeRowMarkup(item.place, itemIndex, true);
          })
          .join("")}</div></section>`
      : `<section class="search-section"><div class="search-section-head"><h3>${escapeHtml(
          tr("search.favorites"),
        )}</h3></div><p class="search-empty">${escapeHtml(tr("search.noneFavorites"))}</p></section>`;
    index += favoriteItems.length;

    const belgianStart = index;
    index += belgianItems.length;
    const globalStart = index;

    return `${locateMarkup}
      ${favoritesMarkup}
      <section class="search-section"><div class="search-section-head"><h3>${escapeHtml(
        tr("search.belgian"),
      )}</h3><span>${escapeHtml(tr("search.belgium"))}</span></div><div class="city-grid">${cityChipsMarkup(
        belgianItems,
        belgianStart,
      )}</div></section>
      <section class="search-section"><div class="search-section-head"><h3>${escapeHtml(
        tr("search.global"),
      )}</h3><span>${escapeHtml(tr("search.quick"))}</span></div><div class="city-grid">${cityChipsMarkup(
        globalItems,
        globalStart,
      )}</div></section>`;
  }

  if (state.search.loading) {
    state.search.items = [];
    return `<div class="search-loading">${uiIcon("refresh", 16)}<span>${escapeHtml(
      tr("search.searching"),
    )}</span></div><div class="search-skeletons">${Array.from(
      { length: 3 },
      () => `<div class="search-skeleton"><span></span><div><i></i><i></i></div></div>`,
    ).join("")}</div>`;
  }

  if (state.search.error) {
    return `<div class="search-message search-message--error">${uiIcon("alert", 22)}<h3>${escapeHtml(
      tr("search.error"),
    )}</h3><p>${escapeHtml(state.search.error)}</p></div>${quickBelgianFallback()}`;
  }

  if (!state.search.results.length) {
    return `<div class="search-message">${uiIcon("search", 22)}<h3>${escapeHtml(
      tr("search.noResults", { query }),
    )}</h3><p>${escapeHtml(tr("search.hint"))}</p></div>${quickBelgianFallback()}`;
  }

  items.push(...state.search.results.map((place) => ({ type: "place", place })));
  state.search.items = items;
  return `<section class="search-section"><div class="search-section-head"><h3>${escapeHtml(
    tr("search.results"),
  )}</h3><span>${state.search.results.length}</span></div><div class="place-list">${state.search.results
    .map((place, index) => placeRowMarkup(place, index, false))
    .join("")}</div></section>`;
}

function placeRowMarkup(place, index, favorite) {
  const name = displayName(place);
  const country = countryLabel(place);
  return `<div class="place-row ${state.search.activeIndex === index ? "is-active" : ""}">
    <button class="place-main" data-action="select-place" data-index="${index}" id="search-item-${index}" aria-label="${escapeHtml(
      tr("search.resultAria", { name, country }),
    )}">
      <span class="country-tag">${escapeHtml(place.countryCode || "··")}</span>
      <span class="place-copy"><b>${escapeHtml(name)}</b><small>${escapeHtml(
        placeLocationLabel(place),
      )}</small></span>
      <span class="place-coords">${escapeHtml(formatPlaceCoords(place))}</span>
      ${uiIcon("arrowRight", 15)}
    </button>
    ${
      favorite
        ? `<button class="place-remove" data-action="remove-favorite" data-index="${index}" aria-label="${escapeHtml(
            tr("search.removeFavorite", { name }),
          )}" title="${escapeHtml(tr("search.removeFavorite", { name }))}">${uiIcon("x", 14)}</button>`
        : ""
    }
  </div>`;
}

function renderSearchBody() {
  const body = document.querySelector("#search-body");
  if (!body) return;
  body.innerHTML = searchBodyMarkup();
  const input = document.querySelector("#search-input");
  if (input) {
    input.setAttribute("aria-expanded", "true");
  }
  updateSearchActive(false);
}

function updateSearchActive(scroll = true) {
  const body = document.querySelector("#search-body");
  if (!body) return;
  body.querySelectorAll("[data-index]").forEach((element) => {
    element.classList.toggle(
      "is-active",
      Number(element.dataset.index) === state.search.activeIndex,
    );
  });
  const active = body.querySelector(
    `[data-index="${state.search.activeIndex}"]`,
  );
  const input = document.querySelector("#search-input");
  if (input) {
    input.setAttribute("aria-activedescendant", active?.id || "");
  }
  if (active && scroll) {
    active.scrollIntoView({ block: "nearest" });
  }
  document.querySelector(".search-clear")?.classList.toggle("is-visible", Boolean(state.search.query));
}

async function runSearch(query) {
  cancelSearch();
  if (query.trim().length < 2) return;
  state.search.loading = true;
  state.search.error = null;
  renderSearchBody();
  state.search.timer = setTimeout(async () => {
    const controller = new AbortController();
    state.search.controller = controller;
    try {
      const results = await searchPlaces(query.trim(), state.locale, {
        signal: controller.signal,
      });
      if (state.search.query.trim() !== query.trim()) return;
      state.search.results = results;
      state.search.loading = false;
      state.search.error = null;
      state.search.activeIndex = 0;
      renderSearchBody();
    } catch (error) {
      if (error.name === "AbortError") return;
      state.search.loading = false;
      state.search.error = error.message || tr("search.error");
      state.search.results = [];
      renderSearchBody();
    }
  }, 280);
}

function handleSearchInput(value) {
  state.search.query = value;
  state.search.activeIndex = 0;
  if (value.trim().length < 2) {
    cancelSearch();
    state.search.results = [];
    state.search.loading = false;
    state.search.error = null;
    renderSearchBody();
    return;
  }
  runSearch(value);
}

function selectSearchItem(index) {
  const item = state.search.items[index];
  if (!item) return;
  if (item.type === "locate") {
    locateMe();
    return;
  }
  const place = item.place;
  closeModal();
  changePlace(place);
}

function removeFavoriteByIndex(index) {
  const item = state.search.items[index];
  if (!item?.place) return;
  state.favorites = state.favorites.filter((favorite) => !isSamePlace(favorite, item.place));
  saveFavorites();
  renderSearchBody();
  if (state.weather) renderApp();
  document.querySelector("#search-input")?.focus();
  showToast(tr("search.removed", { name: displayName(item.place) }), "default");
}

async function locateMe() {
  if (!navigator.geolocation) {
    showToast(tr("search.locationError"), "error");
    return;
  }
  state.search.locating = true;
  renderSearchBody();
  navigator.geolocation.getCurrentPosition(
    async (position) => {
      try {
        const place = await reversePlace(
          position.coords.latitude,
          position.coords.longitude,
          state.locale,
        );
        state.search.locating = false;
        const resolved = normalisePlace({
          ...place,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          name: place.name || "Current location",
        });
        closeModal();
        await changePlace(resolved);
        showToast(tr("toast.located", { name: displayName(resolved) }), "success");
      } catch {
        state.search.locating = false;
        renderSearchBody();
        showToast(tr("search.locationError"), "error");
      }
    },
    () => {
      state.search.locating = false;
      renderSearchBody();
      showToast(tr("toast.geoDenied"), "error");
    },
    { enableHighAccuracy: false, timeout: 9000, maximumAge: 10 * 60 * 1000 },
  );
}

/* Settings modal ----------------------------------------------------- */

function settingsModalContent() {
  return `<div class="settings-shell">
    ${modalHeader({
      eyebrow: tr("settings.about"),
      title: tr("settings.title"),
      closeLabel: tr("settings.close"),
    })}
    <div class="settings-body">
      <section class="settings-section">
        <div class="settings-label"><h3>${escapeHtml(tr("settings.units"))}</h3><p>${escapeHtml(
          tr("settings.unitsSub"),
        )}</p></div>
        <div class="option-grid option-grid--2">
          ${optionCard({
            action: "set-units",
            attribute: "data-units",
            value: "metric",
            selected: state.units === "metric",
            icon: "thermometer",
            title: `°C · ${tr("settings.metric")}`,
            sub: tr("settings.metricSub"),
          })}
          ${optionCard({
            action: "set-units",
            attribute: "data-units",
            value: "imperial",
            selected: state.units === "imperial",
            icon: "globe",
            title: `°F · ${tr("settings.imperial")}`,
            sub: tr("settings.imperialSub"),
          })}
        </div>
      </section>
      <section class="settings-section">
        <div class="settings-label"><h3>${escapeHtml(tr("settings.language"))}</h3><p>${escapeHtml(
          tr("settings.languageSub"),
        )}</p></div>
        <div class="option-grid option-grid--3">
          ${[
            ["en", "English"],
            ["fr", "Français"],
            ["nl", "Nederlands"],
          ]
            .map(
              ([locale, label]) => `<button class="option-card option-card--compact ${
                state.locale === locale ? "is-selected" : ""
              }" data-action="set-locale" data-locale="${locale}" aria-pressed="${
                state.locale === locale
              }">
                <span class="option-flag">${locale.toUpperCase()}</span>
                <span class="option-copy"><b>${escapeHtml(label)}</b></span>
                ${state.locale === locale ? `<span class="option-check">${uiIcon("check", 13)}</span>` : ""}
              </button>`,
            )
            .join("")}
        </div>
      </section>
      <section class="settings-section">
        <div class="settings-label"><h3>${escapeHtml(tr("settings.appearance"))}</h3><p>${escapeHtml(
          tr("settings.appearanceSub"),
        )}</p></div>
        <div class="option-grid option-grid--2">
          ${optionCard({
            action: "set-theme",
            attribute: "data-theme",
            value: "aurora",
            selected: state.theme === "aurora",
            icon: "sparkles",
            title: tr("settings.themeAurora"),
            sub: tr("settings.themeAuroraSub"),
          })}
          ${optionCard({
            action: "set-theme",
            attribute: "data-theme",
            value: "liquid-glass",
            selected: state.theme === "liquid-glass",
            icon: "droplet",
            title: tr("settings.themeLiquidGlass"),
            sub: tr("settings.themeLiquidGlassSub"),
          })}
          ${optionCard({
            action: "set-theme",
            attribute: "data-theme",
            value: "pixel",
            selected: state.theme === "pixel",
            icon: "sun",
            title: tr("settings.themePixel"),
            sub: tr("settings.themePixelSub"),
          })}
          ${optionCard({
            action: "set-theme",
            attribute: "data-theme",
            value: "nothing",
            selected: state.theme === "nothing",
            icon: "dot",
            title: tr("settings.themeNothing"),
            sub: tr("settings.themeNothingSub"),
          })}
        </div>
      </section>
      ${
        isCapacitorNative()
          ? `<section class="settings-section">
              <div class="settings-label"><h3>${escapeHtml(tr("settings.widget"))}</h3><p>${escapeHtml(
                tr("settings.widgetSub"),
              )}</p></div>
              <button class="option-card" data-action="pin-widget">
                <span class="option-icon">${uiIcon("layers", 18)}</span>
                <span class="option-copy"><b>${escapeHtml(tr("settings.widgetPin"))}</b><small>${escapeHtml(
                  tr("settings.widgetHint"),
                )}</small></span>
                <span class="option-check">${uiIcon("arrowUpRight", 15)}</span>
              </button>
            </section>`
          : ""
      }
      <section class="settings-section">
        <div class="settings-label"><h3>${escapeHtml(tr("settings.motion"))}</h3><p>${escapeHtml(
          tr("settings.motionSub"),
        )}</p></div>
        <div class="option-grid option-grid--2">
          ${optionCard({
            action: "set-motion",
            attribute: "data-motion",
            value: "full",
            selected: state.motion === "full",
            icon: "sparkles",
            title: tr("settings.motionOn"),
            sub: tr("settings.motionSub"),
          })}
          ${optionCard({
            action: "set-motion",
            attribute: "data-motion",
            value: "reduced",
            selected: state.motion === "reduced",
            icon: "motion",
            title: tr("settings.motionReduced"),
            sub: tr("settings.motionSub"),
          })}
        </div>
      </section>
      <section class="settings-section">
        <div class="settings-label"><h3>${escapeHtml(tr("settings.radarSource"))}</h3><p>${escapeHtml(
          tr("settings.radarSourceSub"),
        )}</p></div>
        <div class="option-grid option-grid--2">
          ${optionCard({
            action: "set-radar-source",
            attribute: "data-radar-source",
            value: "carto",
            selected: state.radarSource === "carto",
            icon: "map",
            title: tr("settings.radarCarto"),
            sub: tr("settings.radarCartoSub"),
          })}
          ${optionCard({
            action: "set-radar-source",
            attribute: "data-radar-source",
            value: "irm",
            selected: state.radarSource === "irm",
            icon: "droplet",
            title: tr("settings.radarIrm"),
            sub: tr("settings.radarIrmSub"),
          })}
        </div>
      </section>
      <section class="settings-section settings-section--row">
        <div class="settings-label"><h3>${escapeHtml(tr("settings.data"))}</h3><p>${escapeHtml(
          tr("settings.dataSub"),
        )}</p></div>
        <div class="settings-actions">
          <button class="button button--ghost button--small" data-action="open-data">${uiIcon(
            "database",
            15,
          )} ${escapeHtml(tr("settings.openData"))}</button>
          <button class="button button--ghost button--small" data-action="method">${uiIcon(
            "layers",
            15,
          )} ${escapeHtml(tr("settings.method"))}</button>
        </div>
      </section>
      <section class="settings-section settings-section--row">
        <div class="settings-label"><h3>${escapeHtml(tr("settings.update"))}</h3><p>${escapeHtml(
          tr("settings.updateSub"),
        )}</p></div>
        <button class="button button--ghost button--small" data-action="force-update">${uiIcon(
          "refresh",
          15,
        )} ${escapeHtml(tr("settings.forceUpdate"))}</button>
      </section>
      <section class="settings-about">
        ${brandWordmark()}
        <p>${escapeHtml(tr("settings.aboutBody"))}</p>
        <small>${escapeHtml(tr("settings.version"))} · Open-Meteo</small>
      </section>
    </div>
  </div>`;
}

function optionCard({ action, attribute, value, selected, icon, title, sub }) {
  return `<button class="option-card ${selected ? "is-selected" : ""}" data-action="${action}" ${attribute}="${value}" aria-pressed="${selected}" ${
    selected ? "data-autofocus" : ""
  }>
    <span class="option-icon">${uiIcon(icon, 17)}</span>
    <span class="option-copy"><b>${escapeHtml(title)}</b><small>${escapeHtml(sub)}</small></span>
    ${selected ? `<span class="option-check">${uiIcon("check", 13)}</span>` : ""}
  </button>`;
}

/* Data explorer ------------------------------------------------------ */

function dataTable(columns, rows) {
  if (!rows.length) {
    return `<p class="data-empty">${escapeHtml(tr("data.empty"))}</p>`;
  }
  return `<div class="data-table-wrap"><table class="data-table">
    <thead><tr>${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead>
    <tbody>${rows
      .map(
        (row) =>
          `<tr>${row
            .map((cell) => `<td>${escapeHtml(cell == null ? "—" : String(cell))}</td>`)
            .join("")}</tr>`,
      )
      .join("")}</tbody>
  </table></div>`;
}

function dataBlock(title, body, { open = false, meta = "" } = {}) {
  return `<details class="data-block" ${open ? "open" : ""}>
    <summary><h3>${escapeHtml(title)}</h3><span class="data-block-meta">${escapeHtml(
      meta,
    )}${uiIcon("chevronDown", 14)}</span></summary>
    <div class="data-block-body">${body}</div>
  </details>`;
}

function dataModalContent() {
  const weather = state.weather;
  if (!weather) return "";
  const locale = state.locale;
  const units = state.units;
  const place = displayName(state.place);
  const temp = (value) => formatTemp(value, units, locale);
  const precip = (value) => formatPrecip(value, units, locale);
  const percent = (value) => formatPercent(value, locale);
  const wind = (value) => formatWind(value, units, locale);
  const pressure = (value) => formatPressure(value, units, locale);
  const visibility = (value) => formatVisibility(value, units, locale);
  const number = (value, digits = 1) => localeNumber(value, digits);
  const code = (value) => tr(`wx.${weatherKey(value)}`);
  const current = weather.current;

  const overviewRows = [
    [tr("data.temperature"), temp(current.temp)],
    [tr("data.apparent"), temp(current.apparent)],
    [tr("data.condition"), code(current.code)],
    [tr("data.precipitation"), precip(current.precipitation)],
    [tr("data.precipChance"), percent(current.precipitationProbability)],
    [tr("data.wind"), wind(current.windSpeed)],
    [tr("data.gust"), wind(current.windGust)],
    [tr("data.direction"), `${Math.round(current.windDirection)}° · ${compassPoint(current.windDirection)}`],
    [tr("data.humidity"), percent(current.humidity)],
    [tr("data.dewPoint"), temp(current.dewPoint)],
    [tr("data.pressure"), pressure(current.pressure)],
    [tr("data.visibility"), visibility(current.visibility)],
    [tr("data.uv"), number(current.uvIndex)],
    [tr("data.cloud"), percent(current.cloudCover)],
    [tr("data.high"), temp(current.high)],
    [tr("data.low"), temp(current.low)],
    [tr("data.confidence"), percent(current.confidence)],
    [tr("data.agreement"), percent(current.agreement)],
    [tr("data.spread"), formatDelta(current.spread, units, locale)],
    [tr("data.sources"), String(current.sourceCount)],
    [tr("data.updated"), formatHour(current.time, locale)],
  ];

  const meta = weather.meta;
  const metaRows = [
    [tr("data.generated"), new Date(meta.generatedAt).toLocaleString(LOCALE_TAGS[locale])],
    [tr("data.expires"), new Date(meta.expiresAt).toLocaleString(LOCALE_TAGS[locale])],
    [tr("data.mode"), meta.mode],
    [tr("data.timezone"), `${meta.timezone} (${meta.timezoneAbbreviation || "UTC"})`],
    [tr("data.utcOffset"), `${meta.utcOffsetSeconds / 3600 >= 0 ? "+" : ""}${number(
      meta.utcOffsetSeconds / 3600,
      1,
    )} h`],
    [tr("data.elevation"), `${Math.round(meta.elevation)} m`],
    [tr("data.coordinates"), `${meta.resolved.latitude.toFixed(4)}, ${meta.resolved.longitude.toFixed(4)}`],
    [tr("data.requested"), `${meta.requested.latitude.toFixed(4)}, ${meta.requested.longitude.toFixed(4)}`],
    [tr("data.modelCount"), String(meta.modelCount)],
    [tr("data.attribution"), meta.attribution],
  ];

  const hourlyColumns = [
    tr("data.time"),
    tr("data.temp"),
    tr("data.apparent"),
    tr("data.condition"),
    tr("data.precipitation"),
    tr("data.rain"),
    tr("data.showers"),
    tr("data.snow"),
    tr("data.precipChance"),
    tr("data.wind"),
    tr("data.gust"),
    tr("data.direction"),
    tr("data.humidity"),
    tr("data.dewPoint"),
    tr("data.pressure"),
    tr("data.visibility"),
    tr("data.uv"),
    tr("data.cloud"),
    tr("data.confidence"),
    tr("data.spread"),
  ];
  const hourlyRows = weather.hourly.slice(0, 48).map((hour) => [
    formatHour(hour.time, locale),
    temp(hour.temp),
    temp(hour.apparent),
    code(hour.code),
    precip(hour.precipitation),
    precip(hour.rain),
    precip(hour.showers),
    precip(hour.snow),
    percent(hour.precipitationProbability),
    wind(hour.windSpeed),
    wind(hour.windGust),
    `${Math.round(hour.windDirection)}°`,
    percent(hour.humidity),
    temp(hour.dewPoint),
    pressure(hour.pressure),
    visibility(hour.visibility),
    number(hour.uvIndex),
    percent(hour.cloudCover),
    percent(hour.confidence),
    formatDelta(hour.spread, units, locale),
  ]);

  const dailyColumns = [
    tr("data.date"),
    tr("data.condition"),
    tr("data.high"),
    tr("data.low"),
    tr("data.apparentHigh"),
    tr("data.apparentLow"),
    tr("data.precipTotal"),
    tr("data.precipChance"),
    tr("data.precipHours"),
    tr("data.wind"),
    tr("data.gust"),
    tr("data.direction"),
    tr("data.uv"),
    tr("data.sunrise"),
    tr("data.sunset"),
    tr("data.daylight"),
    tr("data.confidence"),
    tr("data.spread"),
  ];
  const dailyRows = weather.daily.map((day) => [
    formatDateLong(day.date, locale),
    code(day.code),
    temp(day.max),
    temp(day.min),
    temp(day.apparentMax),
    temp(day.apparentMin),
    precip(day.precipitationSum),
    percent(day.precipitationProbability),
    number(day.precipitationHours, 0),
    wind(day.windMax),
    wind(day.gustMax),
    `${Math.round(day.windDirection)}° · ${compassPoint(day.windDirection)}`,
    number(day.uvMax),
    formatHour(day.sunrise, locale),
    formatHour(day.sunset, locale),
    formatDaylight(day.daylightSeconds, locale),
    percent(day.confidence),
    formatDelta(day.spread, units, locale),
  ]);

  const modelColumns = [
    tr("data.source"),
    tr("data.available"),
    tr("data.temp"),
    tr("data.apparent"),
    tr("data.precipitation"),
    tr("data.wind"),
    tr("data.gust"),
    tr("data.direction"),
    tr("data.humidity"),
    tr("data.pressure"),
    tr("data.visibility"),
    tr("data.uv"),
    tr("data.cloud"),
    tr("data.influence"),
    tr("data.prior"),
    tr("data.deviation"),
    tr("data.meanDeviation"),
  ];
  const modelRows = weather.sources.map((source) => [
    source.shortName,
    source.available ? tr("data.yes") : tr("data.no"),
    temp(source.current.temp),
    temp(source.current.apparent),
    precip(source.current.precipitation),
    source.current.windSpeed == null ? "—" : wind(source.current.windSpeed),
    source.current.windGust == null ? "—" : wind(source.current.windGust),
    source.current.windDirection == null
      ? "—"
      : `${Math.round(source.current.windDirection)}° · ${compassPoint(source.current.windDirection)}`,
    source.current.humidity == null ? "—" : percent(source.current.humidity),
    source.current.pressure == null ? "—" : pressure(source.current.pressure),
    source.current.visibility == null ? "—" : visibility(source.current.visibility),
    source.current.uvIndex == null ? "—" : number(source.current.uvIndex),
    source.current.cloudCover == null ? "—" : percent(source.current.cloudCover),
    percent(source.influence * 100),
    percent(source.priorWeight * 100),
    source.deviation == null ? "—" : formatDelta(source.deviation, units, locale),
    source.meanAbsDeviation == null
      ? "—"
      : formatAbsDelta(source.meanAbsDeviation, units, locale, 2),
  ]);

  const modelSeries = weather.sources
    .map((source) => {
      const rows = weather.hourly.slice(0, 48).map((hour, index) => [
        formatHour(hour.time, locale),
        source.hourlyTemp[index] == null ? "—" : temp(source.hourlyTemp[index]),
        source.hourlyPrecip[index] == null ? "—" : precip(source.hourlyPrecip[index]),
        source.hourlyPrecipProbability[index] == null
          ? "—"
          : percent(source.hourlyPrecipProbability[index]),
        source.hourlyWind[index] == null ? "—" : wind(source.hourlyWind[index]),
        source.hourlyCode[index] == null ? "—" : code(source.hourlyCode[index]),
      ]);
      return `<details class="data-subblock">
        <summary><i class="model-swatch" style="--source-color:${source.color}"></i><b>${escapeHtml(
          source.shortName,
        )}</b><span>${escapeHtml(source.name)} · ${escapeHtml(
          source.center,
        )}</span>${uiIcon("chevronDown", 13)}</summary>
        ${dataTable(
          [
            tr("data.time"),
            tr("data.temp"),
            tr("data.precipitation"),
            tr("data.precipChance"),
            tr("data.wind"),
            tr("data.condition"),
          ],
          rows,
        )}
      </details>`;
    })
    .join("");

  const air = weather.airQuality;
  const airBody = air
    ? `${dataTable(
        [tr("data.metric"), tr("data.value")],
        [
          [tr("data.aqi"), number(air.aqi, 0)],
          [tr("data.usAqi"), air.usAqi == null ? "—" : number(air.usAqi, 0)],
          [tr("data.level"), tr(`air.level.${aqiKey(air.level)}`)],
          [tr("data.pm25"), air.pm2_5 == null ? "—" : `${number(air.pm2_5)} µg/m³`],
          [tr("data.pm10"), air.pm10 == null ? "—" : `${number(air.pm10)} µg/m³`],
          [tr("data.no2"), air.no2 == null ? "—" : `${number(air.no2)} µg/m³`],
          [tr("data.so2"), air.so2 == null ? "—" : `${number(air.so2)} µg/m³`],
          [tr("data.o3"), air.o3 == null ? "—" : `${number(air.o3)} µg/m³`],
          [tr("data.co"), air.co == null ? "—" : `${number(air.co)} µg/m³`],
          [tr("data.updated"), new Date(air.updatedAt).toLocaleString(LOCALE_TAGS[locale])],
        ],
      )}
      <h4 class="data-subtitle">${escapeHtml(tr("data.pollen"))}</h4>
      ${dataTable(
        [tr("data.species"), tr("data.value")],
        [
          [tr("data.alder"), air.pollen.alder == null ? "—" : number(air.pollen.alder)],
          [tr("data.birch"), air.pollen.birch == null ? "—" : number(air.pollen.birch)],
          [tr("data.grass"), air.pollen.grass == null ? "—" : number(air.pollen.grass)],
          [tr("data.mugwort"), air.pollen.mugwort == null ? "—" : number(air.pollen.mugwort)],
          [tr("data.olive"), air.pollen.olive == null ? "—" : number(air.pollen.olive)],
          [tr("data.ragweed"), air.pollen.ragweed == null ? "—" : number(air.pollen.ragweed)],
        ],
      )}
      <h4 class="data-subtitle">${escapeHtml(tr("data.hourlyAqi"))}</h4>
      <div class="data-inline">${air.hourlyAqi
        .map(
          (value, index) =>
            `<span><i>${escapeHtml(String(index).padStart(2, "0"))}</i>${escapeHtml(
              number(value, 0),
            )}</span>`,
        )
        .join("")}</div>`
    : `<p class="data-empty">${escapeHtml(tr("data.empty"))}</p>`;

  const nowcastRows = weather.nowcast.map((point) => [
    formatHour(point.time, locale),
    precip(point.precipitation),
    percent(point.probability),
  ]);

  const sun = weather.sun;
  const sunBody = dataTable(
    [tr("data.metric"), tr("data.value")],
    [
      [tr("data.sunrise"), formatHour(sun.sunrise, locale)],
      [tr("data.sunset"), formatHour(sun.sunset, locale)],
      [tr("data.solarNoon"), formatHour(sun.solarNoon, locale)],
      [tr("data.daylight"), formatDaylight(sun.daylightSeconds, locale)],
      [tr("data.moonPhase"), tr(`sun.phase.${sun.moon.nameKey}`)],
      [tr("data.moonIllumination"), percent(sun.moon.illumination)],
    ],
  );

  const official = weather.official;
  const officialBody = official
    ? `${dataTable(
        [tr("data.metric"), tr("data.value")],
        [
          [tr("data.provider"), official.provider],
          [tr("data.station"), official.name],
          [tr("data.distance"), `${number(official.distanceKm)} km`],
          [tr("data.updated"), new Date(official.updatedAt).toLocaleString(LOCALE_TAGS[locale])],
          [tr("data.mode"), official.mode],
          [tr("data.temperature"), temp(official.current.temp)],
          [tr("data.condition"), code(official.current.code)],
          [tr("data.wind"), official.current.windSpeed == null ? "—" : wind(official.current.windSpeed)],
          [tr("data.gust"), official.current.windGust == null ? "—" : wind(official.current.windGust)],
          [tr("data.precipitation"), official.current.precipitation == null ? "—" : precip(official.current.precipitation)],
          [tr("data.precipChance"), official.current.precipitationProbability == null ? "—" : percent(official.current.precipitationProbability)],
          [tr("data.pressure"), official.current.pressure == null ? "—" : pressure(official.current.pressure)],
          [tr("data.high"), official.daily?.max == null ? "—" : temp(official.daily.max)],
          [tr("data.low"), official.daily?.min == null ? "—" : temp(official.daily.min)],
        ],
      )}
      <h4 class="data-subtitle">${escapeHtml(tr("data.warnings"))}</h4>
      ${dataTable(
        [tr("data.warningLevel"), tr("data.warningTitle"), tr("data.period"), tr("data.text")],
        official.warnings.map((warning) => [
          warning.level == null ? "—" : String(warning.level),
          warning.title,
          `${formatHour(warning.startsAt, locale)} → ${formatHour(warning.endsAt, locale)}`,
          warning.text,
        ]),
      )}`
    : `<p class="data-empty">${escapeHtml(tr("data.noOfficial"))}</p>`;

  return `<div class="data-shell">
    ${modalHeader({
      eyebrow: tr("data.eyebrow"),
      title: tr("data.title"),
      closeLabel: tr("data.close"),
    })}
    <div class="data-intro">
      <p>${escapeHtml(tr("data.sub", { place }))}</p>
      <button class="button button--primary button--small" data-action="download-data">${uiIcon(
        "download",
        15,
      )} ${escapeHtml(tr("data.download"))}</button>
    </div>
    ${dataBlock(tr("data.overview"), dataTable([tr("data.metric"), tr("data.value")], overviewRows), {
      open: true,
      meta: tr("data.current"),
    })}
    ${dataBlock(tr("data.meta"), dataTable([tr("data.metric"), tr("data.value")], metaRows), {
      meta: meta.mode,
    })}
    ${dataBlock(
      tr("data.hourly"),
      dataTable(hourlyColumns, hourlyRows),
      { open: true, meta: `${hourlyRows.length} h` },
    )}
    ${dataBlock(tr("data.daily"), dataTable(dailyColumns, dailyRows), {
      meta: `${dailyRows.length} d`,
    })}
    ${dataBlock(
      tr("data.models"),
      `${dataTable(modelColumns, modelRows)}${modelSeries}`,
      { meta: `${modelRows.length}` },
    )}
    ${dataBlock(tr("data.air"), airBody)}
    ${dataBlock(
      tr("data.nowcast"),
      dataTable([tr("data.time"), tr("data.precipitation"), tr("data.precipChance")], nowcastRows),
      { meta: `${nowcastRows.length}` },
    )}
    ${dataBlock(tr("data.sun"), sunBody)}
    ${dataBlock(tr("data.official"), officialBody)}
    <div class="modal-actions">
      <button class="button button--ghost" data-action="download-data">${uiIcon(
        "download",
        15,
      )} ${escapeHtml(tr("data.download"))}</button>
      <button class="button button--primary" data-action="close-modal">${escapeHtml(
        tr("common.close"),
      )}</button>
    </div>
  </div>`;
}

function downloadWeatherData() {
  if (!state.weather) return;
  const payload = {
    app: "DFWMeteo",
    exportedAt: new Date().toISOString(),
    place: state.place,
    units: state.units,
    locale: state.locale,
    weather: state.weather,
  };
  const json = JSON.stringify(payload, null, 2);
  const slug = String(state.place.name || "weather")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const filename = `dfwmeteo-${slug || "weather"}-${new Date().toISOString().slice(0, 10)}.json`;
  const nativeSaver = window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.DFWSLauncher?.saveFile;
  if (typeof nativeSaver === "function") {
    nativeSaver({ filename, mimeType: "application/json", data: json, encoding: "utf8" })
      .then(() => showToast(tr("data.downloaded"), "success"))
      .catch(() => showToast("Erreur lors de l'export.", "error"));
    return;
  }
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast(tr("data.downloaded"), "success");
}

/* Method modal ------------------------------------------------------- */

function methodModalContent() {
  const weather = state.weather;
  const rawSources = weather?.sources || [];
  const sources = [...rawSources].sort((a, b) => {
    if (a.available && !b.available) return -1;
    if (!a.available && b.available) return 1;
    return (b.influence || 0) - (a.influence || 0);
  });
  const maxInfluence = Math.max(...sources.map((s) => s.influence || 0), 0.01);
  const region = weightRegionLabel();
  return `<div class="method-shell">
    ${modalHeader({
      eyebrow: tr("method.eyebrow"),
      title: tr("method.title"),
      closeLabel: tr("method.closeLabel"),
    })}
    <div class="method-intro"><span class="spark-badge">${uiIcon(
      "sparkles",
      19,
    )}</span><p>${escapeHtml(tr("method.intro"))}</p></div>
    <div class="method-steps">
      ${[
        ["method.step1", "method.step1Body"],
        ["method.step2", "method.step2Body"],
        ["method.step3", "method.step3Body"],
        ["method.step4", "method.step4Body"],
      ]
        .map(
          ([titleKey, bodyKey], index) => `<article class="method-step">
            <span class="method-step-number">0${index + 1}</span>
            <h3>${escapeHtml(tr(titleKey))}</h3>
            <p>${escapeHtml(tr(bodyKey))}</p>
          </article>`,
        )
        .join("")}
    </div>
    <section class="method-section">
      <div class="method-section-head"><h3>${escapeHtml(
        tr("method.sourcesTitle"),
      )}</h3><span>${escapeHtml(tr("method.weightNote", { region }))}</span></div>
      <div class="source-table">
        ${sources
          .map((source) => {
            const influencePct = Math.round((source.influence || 0) * 100);
            const normPercent = Math.min(100, Math.round(((source.influence || 0) / maxInfluence) * 100));
            const isAvailable = Boolean(source.available && influencePct > 0);
            return `<div class="source-table-row ${isAvailable ? "" : "is-inactive"}">
              <span class="model-swatch" style="--source-color:${source.color}"></span>
              <span class="source-name"><b>${escapeHtml(source.name)}</b><small>${escapeHtml(
                source.center,
              )} · ${escapeHtml(modelResolution(source, state.locale))}</small></span>
              ${
                isAvailable
                  ? `<span class="source-weight"><span class="weight-track"><i style="width:${normPercent}%;"></i><span class="weight-thumb" style="left:${normPercent}%;"></span></span><b>${influencePct}%</b></span>`
                  : `<span class="source-inactive-badge">${escapeHtml(tr("models.inactiveBadge"))}</span>`
              }
            </div>`;
          })
          .join("")}
      </div>
      ${
        weather
          ? `<div class="method-meta"><span>${escapeHtml(
              tr("method.generated", { time: localTimeFromIso(weather.meta.generatedAt, weather) }),
            )}</span><span>${escapeHtml(tr("method.mode"))}: ${escapeHtml(
              weatherMode(weather) === "cached" ? tr("method.modeCache") : tr("method.modeLive"),
            )}</span></div>`
          : ""
      }
    </section>
    <section class="method-section method-section--official">
      <span class="method-official-mark">IRM</span>
      <div>
        <h3>${escapeHtml(tr("method.irmTitle"))}</h3>
        <p>${escapeHtml(tr("method.irmBody"))}</p>
      </div>
    </section>
    <section class="method-section method-section--limits">
      <div class="method-section-head"><h3>${escapeHtml(tr("method.limitsTitle"))}</h3></div>
      <p>${escapeHtml(tr("method.limitsBody"))}</p>
    </section>
    <section class="method-section method-section--attribution">
      <div class="method-section-head"><h3>${escapeHtml(tr("method.attributionTitle"))}</h3></div>
      <p>${escapeHtml(tr("method.attributionBody"))}</p>
      <a class="official-link official-link--button" href="https://www.meteo.be/" target="_blank" rel="noreferrer noopener">${uiIcon(
        "external",
        13,
      )} ${escapeHtml(tr("method.official"))}</a>
    </section>
    <div class="modal-actions">
      <button class="button button--primary" data-action="close-modal">${escapeHtml(
        tr("method.close"),
      )}</button>
      <a class="button button--ghost" href="https://open-meteo.com/" target="_blank" rel="noreferrer noopener">${escapeHtml(
        tr("footer.openMeteo"),
      )} ${uiIcon("external", 13)}</a>
    </div>
  </div>`;
}

/* Day modal ---------------------------------------------------------- */

function dayModalContent(payload) {
  const date = payload?.date;
  const weather = state.weather;
  const rawIndex = weather.daily.findIndex((day) => day.date === date);
  const index = rawIndex >= 0 ? rawIndex : 0;
  const day = weather.daily[index] ?? weather.daily[0];
  const prevDay = index > 0 ? weather.daily[index - 1] : null;
  const nextDay = index < weather.daily.length - 1 ? weather.daily[index + 1] : null;
  const sources = activeSources(weather);
  const dayHours = (weather.hourly || []).filter((h) => String(h.time || "").startsWith(day.date));
  return `<div class="day-shell">
    <div class="modal-top">
      <div>
        <p class="eyebrow">${escapeHtml(tr("day.eyebrow"))} · ${index + 1}/${weather.daily.length}</p>
        <h2 id="modal-title">${escapeHtml(formatDateLong(day.date, state.locale))}</h2>
      </div>
      <div class="day-modal-nav">
        <button class="icon-button" data-action="select-day" data-date="${escapeHtml(
          prevDay?.date || "",
        )}" ${prevDay ? "" : "disabled"} aria-label="${escapeHtml(tr("day.prev"))}" title="${escapeHtml(
          tr("day.prev"),
        )}">${uiIcon("chevronLeft", 17)}</button>
        <button class="icon-button" data-action="select-day" data-date="${escapeHtml(
          nextDay?.date || "",
        )}" ${nextDay ? "" : "disabled"} aria-label="${escapeHtml(tr("day.next"))}" title="${escapeHtml(
          tr("day.next"),
        )}">${uiIcon("chevronRight", 17)}</button>
        <button class="icon-button modal-close" data-action="close-modal" aria-label="${escapeHtml(
          tr("day.close"),
        )}">${uiIcon("x", 18)}</button>
      </div>
    </div>
    <div class="day-hero">
      <div class="day-hero-glyph">${
        state.theme === "nothing"
          ? nothingWeatherDotGlyph(day.code, true, 80, dayCondition(day))
          : weatherGlyph(
              day.code,
              true,
              "lg",
              "",
              dayCondition(day),
            )
      }</div>
      <div class="day-hero-copy">
        <span class="subtle-pill">${escapeHtml(dayCondition(day))}</span>
        <div class="day-hero-temps"><strong>${escapeHtml(
          formatTemp(day.max, state.units, state.locale),
        )}</strong><span>${escapeHtml(formatTemp(day.min, state.units, state.locale))}</span></div>
        <p>${escapeHtml(tr("common.feels"))} ${escapeHtml(
          formatTemp(day.apparentMax, state.units, state.locale),
        )} / ${escapeHtml(formatTemp(day.apparentMin, state.units, state.locale))} · ${escapeHtml(
          tr("day.confidence", { n: day.confidence }),
        )} · ${escapeHtml(tr("day.spread"))} ${escapeHtml(formatDelta(day.spread))}</p>
      </div>
      <div class="day-confidence">${agreementRing(day.confidence, 68, confidenceColor(day.confidence))}</div>
    </div>
    <div class="day-metrics">
      <div><span>${uiIcon("umbrella", 14)} ${escapeHtml(tr("daily.precipTotal"))}</span><b>${escapeHtml(
        formatPrecip(day.precipitationSum, state.units, state.locale),
      )}</b></div>
      <div><span>${uiIcon("droplet", 14)} ${escapeHtml(tr("daily.rainChance"))}</span><b>${escapeHtml(
        formatPercent(day.precipitationProbability, state.locale),
      )}</b></div>
      <div><span>${uiIcon("wind", 14)} ${escapeHtml(tr("daily.gust"))}</span><b>${escapeHtml(
        formatWind(day.gustMax, state.units, state.locale),
      )}</b></div>
      <div><span>${uiIcon("sun", 14)} ${escapeHtml(tr("daily.uv"))}</span><b>${localeNumber(
        day.uvMax || 0,
        1,
      )}</b></div>
      <div><span>${uiIcon("sunrise", 14)} ${escapeHtml(tr("daily.sunrise"))}</span><b>${escapeHtml(
        formatHour(day.sunrise),
      )}</b></div>
      <div><span>${uiIcon("sunset", 14)} ${escapeHtml(tr("daily.sunset"))}</span><b>${escapeHtml(
        formatHour(day.sunset),
      )}</b></div>
    </div>
    ${
      dayHours.length
        ? `<section class="day-hourly-section">
            <div class="method-section-head"><h3>${escapeHtml(tr("day.hourlyTitle"))}</h3><span>${dayHours.length} h</span></div>
            <div class="hour-rail day-modal-hour-rail">
              ${dayHours
                .map((hour) => {
                  const glyph = weatherGlyph(
                    hour.code,
                    hour.isDay,
                    "xs",
                    "",
                    tr(`wx.${weatherKey(hour.code)}`),
                  );
                  return `<div class="hour-cell hour-cell--compact">
                    <span class="hour-label">${escapeHtml(formatHour(hour.time))}</span>
                    <span class="hour-glyph">${glyph}</span>
                    <strong class="hour-temp">${escapeHtml(
                      formatTemp(hour.temp, state.units, state.locale),
                    )}</strong>
                    <span class="hour-rain ${hour.precipitationProbability >= 40 ? "is-likely" : ""}">${Math.round(
                      hour.precipitationProbability,
                    )}%</span>
                  </div>`;
                })
                .join("")}
            </div>
          </section>`
        : ""
    }
    <section class="day-models">
      <div class="method-section-head"><h3>${escapeHtml(
        tr("day.models"),
      )}</h3><span>${escapeHtml(tr("day.modelNote"))}</span></div>
      <div class="day-model-table">
        <div class="day-model-head"><span>${escapeHtml(tr("day.source"))}</span><span>${escapeHtml(
          tr("day.high"),
        )}</span><span>${escapeHtml(tr("day.low"))}</span><span>${escapeHtml(
          tr("day.precip"),
        )}</span></div>
        <div class="day-model-row day-model-row--consensus">
          <span><i class="consensus-dot"></i><b>${escapeHtml(tr("day.consensus"))}</b></span>
          <b>${escapeHtml(formatTemp(day.max, state.units, state.locale))}</b>
          <b>${escapeHtml(formatTemp(day.min, state.units, state.locale))}</b>
          <b>${escapeHtml(formatPrecip(day.precipitationSum, state.units, state.locale))}</b>
        </div>
        ${sources
          .map(
            (source) => `<div class="day-model-row">
              <span><i class="model-swatch" style="--source-color:${source.color}"></i><b>${escapeHtml(
                source.shortName,
              )}</b></span>
              <b>${source.dailyHigh[index] == null ? "—" : escapeHtml(formatTemp(source.dailyHigh[index], state.units, state.locale))}</b>
              <b>${source.dailyLow[index] == null ? "—" : escapeHtml(formatTemp(source.dailyLow[index], state.units, state.locale))}</b>
              <b>${source.dailyPrecip[index] == null ? "—" : escapeHtml(formatPrecip(source.dailyPrecip[index], state.units, state.locale))}</b>
            </div>`,
          )
          .join("")}
      </div>
    </section>
    <div class="modal-actions"><button class="button button--primary" data-action="close-modal">${escapeHtml(
      tr("common.close"),
    )}</button></div>
  </div>`;
}

/* Model modal -------------------------------------------------------- */

function modelModalContent(payload) {
  const weather = state.weather;
  const source = weather.sources.find((item) => item.id === payload?.id);
  if (!source) return "";
  const index = source.current.temp;
  return `<div class="model-shell">
    ${modalHeader({
      eyebrow: tr("models.modalEyebrow"),
      title: source.name,
      closeLabel: tr("common.close"),
    })}
    <div class="model-hero">
      <span class="model-orb" style="--source-color:${source.color}">${modelGlyph(44)}</span>
      <div class="model-hero-copy">
        <p>${escapeHtml(modelDescription(source, state.locale))}</p>
        <div class="model-tags"><span>${escapeHtml(source.center)}</span><span>${escapeHtml(
          modelResolution(source, state.locale),
        )}</span><span>${escapeHtml(tr("models.available"))}</span></div>
      </div>
      <div class="model-hero-temp">${escapeHtml(
        formatTemp(index, state.units, state.locale),
      )}<small>${escapeHtml(tr("models.tempNow"))}</small></div>
    </div>
    <div class="model-stats">
      <div><span>${escapeHtml(tr("models.influence"))}</span><b>${Math.round(
        source.influence * 100,
      )}%</b></div>
      <div><span>${escapeHtml(tr("models.deviation"))}</span><b>${escapeHtml(
        formatDelta(source.deviation ?? 0),
      )}</b></div>
      <div><span>${escapeHtml(tr("models.meanDeviation"))}</span><b>${escapeHtml(
        formatAbsDelta(source.meanAbsDeviation ?? 0, state.units, state.locale, 2),
      )}</b></div>
      <div><span>${escapeHtml(tr("models.resolution"))}</span><b>${escapeHtml(
        modelResolution(source, state.locale),
      )}</b></div>
    </div>
    <section class="model-chart-section">
      <div class="method-section-head"><h3>${escapeHtml(tr("models.hourly"))}</h3><span>${escapeHtml(
        tr("models.chartNote"),
      )}</span></div>
      ${miniSourceChart(source, weather.hourly, state.units, state.locale, tr)}
    </section>
    <div class="model-note">${uiIcon("info", 15)}<p>${escapeHtml(
      tr("models.influenceBody", { n: Math.round(source.influence * 100) }),
    )}</p></div>
    <div class="modal-actions">
      <button class="button button--primary" data-action="close-modal">${escapeHtml(
        tr("common.close"),
      )}</button>
      <button class="button button--ghost" data-action="method">${escapeHtml(tr("nav.method"))}</button>
    </div>
  </div>`;
}

function miniSourceChart(source, hourly, units, locale, translate) {
  const points = hourly.slice(0, 12);
  const width = 640;
  const height = 170;
  const pad = { top: 18, right: 12, bottom: 26, left: 38 };
  const values = points.flatMap((point, index) => {
    const own = source.hourlyTemp[index] == null ? null : tempValue(source.hourlyTemp[index], units);
    const consensus = tempValue(point.temp, units);
    return [own, consensus].filter((value) => value != null);
  });
  let min = Math.min(...values);
  let max = Math.max(...values);
  const padding = Math.max(1, (max - min) * 0.22);
  min -= padding;
  max += padding;
  const step = niceAxisStep((max - min) / 3);
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const x = (index) => pad.left + (index / (points.length - 1)) * (width - pad.left - pad.right);
  const y = (value) => pad.top + ((max - value) / (max - min)) * (height - pad.top - pad.bottom);
  const sourcePath = points
    .map((_, index) => {
      const value = source.hourlyTemp[index] == null ? null : tempValue(source.hourlyTemp[index], units);
      return value == null ? null : `${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
    })
    .filter(Boolean);
  const consensusPath = points.map((point, index) => `${x(index).toFixed(1)} ${y(tempValue(point.temp, units)).toFixed(1)}`);
  const ticks = [];
  for (let value = min; value <= max + step * 0.01; value += step) {
    ticks.push(value);
  }
  const grid = ticks
    .map((value) => {
      const top = y(value);
      return `<line x1="${pad.left}" x2="${width - pad.right}" y1="${top}" y2="${top}" class="chart-grid"/><text x="${pad.left - 9}" y="${top + 3.5}" text-anchor="end" class="chart-axis">${Math.round(value)}°</text>`;
    })
    .join("");
  const labels = points.map((point, index) => {
    if (index % 3 !== 0 && index !== points.length - 1) return "";
    return `<text x="${x(index)}" y="${height - 8}" text-anchor="${index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}" class="chart-axis">${escapeHtml(index === 0 ? translate("common.now") : formatHour(point.time))}</text>`;
  }).join("");
  return `<svg class="mini-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(
    `${source.name} · ${translate("models.hourly")}`,
  )}">
    ${grid}
    <path d="M${sourcePath.map((point) => point).join(" L")}" fill="none" stroke="${source.color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M${consensusPath.join(" L")}" fill="none" stroke="rgba(255,255,255,.64)" stroke-width="1.4" stroke-dasharray="4 5" stroke-linecap="round"/>
    ${labels}
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* Interactions                                                       */
/* ------------------------------------------------------------------ */

function updateRefreshButton() {
  const button = document.querySelector(".refresh-button");
  if (!button) return;
  button.classList.toggle("is-spinning", state.refreshing);
  button.setAttribute("aria-busy", String(state.refreshing));
}

function updateLiveLabels() {
  if (!state.weather) return;
  const time = localClock(state.weather);
  document.querySelectorAll("[data-live-clock]").forEach((element) => {
    element.textContent = time;
  });
  document.querySelectorAll("[data-updated]").forEach((element) => {
    element.textContent = state.refreshing ? tr("common.updating") : updatedLabel(state.weather);
    element.classList.toggle("is-updating", state.refreshing);
  });

  const currentMinute = localTimeParts(state.weather).minutes;

  // Live update the Sun & Moon card arc and countdown
  const sunCard = document.querySelector(".sun-card");
  if (sunCard) {
    const sunriseMin = clockToMinutes(state.weather.sun.sunrise);
    const sunsetMin = clockToMinutes(state.weather.sun.sunset);
    const isDayNow = currentMinute >= (sunriseMin ?? 0) && currentMinute < (sunsetMin ?? 1440);
    const nextTarget = isDayNow ? sunsetMin : clockToMinutes(state.weather.daily[1]?.sunrise || state.weather.sun.sunrise);
    const countdown = nextTarget != null ? formatDurationFromNow(currentMinute, nextTarget) : "—";
    const pill = sunCard.querySelector(".card-head .subtle-pill");
    if (pill) {
      pill.textContent = isDayNow
        ? tr("sun.untilSunset", { time: countdown })
        : tr("sun.untilSunrise", { time: countdown });
    }
    const arcWrap = sunCard.querySelector(".sun-arc-wrap");
    if (arcWrap) {
      arcWrap.outerHTML = sunArc({
        sunrise: state.weather.sun.sunrise,
        sunset: state.weather.sun.sunset,
        nowMinutes: currentMinute,
        isDay: isDayNow,
        locale: state.locale,
        translate: tr,
      });
    }
  }

  // Live update Nothing sun tile dot
  const nothingSunTile = document.querySelector(".nothing-tile--sun");
  if (nothingSunTile) {
    const sunriseMin = clockToMinutes(state.weather.sun.sunrise) ?? 360;
    const sunsetMin = clockToMinutes(state.weather.sun.sunset) ?? 1080;
    const solarNoonMin = sunriseMin + (sunsetMin - sunriseMin) / 2;
    const angle = ((currentMinute - solarNoonMin) / 720) * Math.PI;
    const progress24 = (currentMinute % 1440) / 1440;
    const sunX = (12 + progress24 * 156).toFixed(1);
    const sunY = (55 - 27 * Math.cos(angle)).toFixed(1);
    const dot = nothingSunTile.querySelector(".nothing-sun-dot");
    if (dot) {
      dot.setAttribute("cx", sunX);
      dot.setAttribute("cy", sunY);
    }
  }

  if (
    state.lastRenderedMinute != null &&
    Math.floor(currentMinute / 60) !== Math.floor(state.lastRenderedMinute / 60)
  ) {
    state.lastRenderedMinute = currentMinute;
    if (!state.refreshing) {
      refreshForecast({ notify: false });
    }
  }
}

function showToast(message, tone = "default", duration = 3400) {
  if (!toastRoot) return;
  clearTimeout(showToast.timer);
  clearTimeout(showToast.cleanupTimer);
  toastRoot.innerHTML = `<div class="toast toast--${tone}">${
    tone === "error" ? uiIcon("alert", 16) : tone === "success" ? uiIcon("check", 16) : uiIcon("info", 16)
  }<span>${escapeHtml(message)}</span></div>`;
  requestAnimationFrame(() => toastRoot.querySelector(".toast")?.classList.add("is-visible"));
  showToast.timer = setTimeout(() => {
    toastRoot.querySelector(".toast")?.classList.remove("is-visible");
    showToast.cleanupTimer = setTimeout(() => {
      if (toastRoot.querySelector(".toast:not(.is-visible)")) toastRoot.innerHTML = "";
    }, 280);
  }, duration);
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    showToast(tr("toast.copy"), "success");
  } catch {
    const input = document.createElement("textarea");
    input.value = window.location.href;
    document.body.append(input);
    input.select();
    document.execCommand("copy");
    input.remove();
    showToast(tr("toast.copy"), "success");
  }
}

function focusMain() {
  document.querySelector("#main h1")?.focus?.();
}

function toggleFavorite() {
  if (!state.weather) return;
  const place = state.place;
  if (isFavorite(place)) {
    state.favorites = state.favorites.filter((favorite) => !isSamePlace(favorite, place));
    saveFavorites();
    showToast(tr("toast.favoriteRemoved"));
  } else {
    state.favorites.push(place);
    saveFavorites();
    showToast(tr("toast.favoriteAdded"), "success");
  }
  renderApp();
}

function setUnits(units) {
  state.units = units === "imperial" ? "imperial" : "metric";
  savePreferences();
  if (state.weather) {
    renderApp();
    syncNativeWidget(state.place, state.weather);
  }
  if (state.modal) renderModal();
  requestAnimationFrame(() => {
    document.querySelector(`[data-action="set-units"][data-units="${state.units}"]`)?.focus();
  });
}

function setLocale(locale) {
  if (!["en", "fr", "nl"].includes(locale)) return;
  state.locale = locale;
  savePreferences();
  applyPreferences();
  if (state.weather) renderApp();
  else if (state.status === "error") renderError(state.error);
  else if (state.status === "loading") renderSkeleton();
  if (state.modal) {
    renderModal();
    if (state.modal.type === "search" && state.search.query.trim().length >= 2) {
      runSearch(state.search.query);
    }
  }
  requestAnimationFrame(() => {
    document.querySelector(`[data-action="set-locale"][data-locale="${locale}"]`)?.focus();
  });
}

function setMotion(value) {
  state.motion = value === "reduced" ? "reduced" : "full";
  savePreferences();
  applyPreferences();
  if (state.modal) renderModal();
  requestAnimationFrame(() => {
    document.querySelector(`[data-action="set-motion"][data-motion="${state.motion}"]`)?.focus();
  });
}

function setTheme(value) {
  state.theme = ["aurora", "liquid-glass", "pixel", "nothing"].includes(value) ? value : "aurora";
  savePreferences();
  applyPreferences();
  if (state.modal) renderModal();
  if (state.weather) {
    renderApp();
    syncNativeWidget(state.place, state.weather);
  }
  requestAnimationFrame(() => {
    document.querySelector(`[data-action="set-theme"][data-theme="${state.theme}"]`)?.focus();
  });
}

function setRadarSource(value) {
  state.radarSource = value === "irm" ? "irm" : "carto";
  savePreferences();
  if (state.modal) renderModal();
  if (state.weather) renderApp();
  requestAnimationFrame(() => {
    document.querySelector(`[data-action="set-radar-source"][data-radar-source="${state.radarSource}"]`)?.focus();
  });
}

async function changePlace(place) {
  const normalized = normalisePlace(place);
  const changed = !isSamePlace(state.place, normalized);
  if (changed) document.documentElement.classList.remove("has-rendered");
  state.place = normalized;
  if (state.controller) state.controller.abort();
  state.error = null;
  state.cached = false;
  state.refreshing = false;
  saveLastPlace(normalized);
  writePlaceToUrl(normalized);
  const cached = loadWeatherCache(normalized);
  if (cached) {
    state.weather = cached;
    state.status = "ready";
    state.cached = true;
    renderApp();
    syncNativeWidget(normalized, cached);
  } else {
    state.weather = null;
    state.status = "loading";
    renderSkeleton();
  }
  if (changed) window.scrollTo({ top: 0, behavior: state.motion === "reduced" ? "auto" : "smooth" });
  await requestWeather({ silent: Boolean(cached), initial: false });
}

async function requestWeather({ silent = false, initial = false, notify = false, force = false } = {}) {
  const seq = ++state.requestSeq;
  state.controller?.abort();
  const controller = new AbortController();
  state.controller = controller;
  state.refreshing = true;
  updateRefreshButton();
  updateLiveLabels();
  try {
    const payload = await fetchWeather(state.place, {
      signal: controller.signal,
      force,
      lang: state.locale,
    });
    if (seq !== state.requestSeq) return;
    state.weather = payload;
    state.cached = payload.meta.mode === "cache";
    state.place = normalisePlace({
      ...state.place,
      timezone: payload.meta.timezone,
      elevation: payload.meta.elevation,
    });
    state.status = "ready";
    state.error = null;
    state.refreshing = false;
    state.lastFetchAt = Date.now();
    state.lastRenderedMinute = localTimeParts(payload).minutes;
    saveWeatherCache(state.place, payload);
    saveLastPlace(state.place);
    writePlaceToUrl(state.place);
    syncNativeWidget(state.place, payload);
    renderApp({ force });
    if (notify) showToast(tr("toast.refreshed"), "success");
  } catch (error) {
    if (seq !== state.requestSeq) return;
    state.refreshing = false;
    updateRefreshButton();
    if (error.name === "AbortError") return;
    if (state.weather) {
      state.cached = true;
      state.status = "ready";
      renderApp({ force });
      if (notify) showToast(tr("toast.cache"), "warn");
    } else {
      state.status = "error";
      state.error = error.message || tr("error.body");
      renderError(state.error);
    }
  }
}

function refreshForecast({ notify = true } = {}) {
  if (!state.weather && state.status !== "error") return;
  requestWeather({ silent: false, initial: false, notify, force: true });
}

function handleAction(event) {
  const actionElement = event.target.closest("[data-action]");
  if (!actionElement) return;
  const action = actionElement.dataset.action;

  if (action === "close-modal") {
    if (
      actionElement.classList.contains("modal-backdrop") &&
      event.target !== actionElement
    ) {
      return;
    }
    closeModal();
    return;
  }

  switch (action) {
    case "search":
      event.preventDefault();
      openModal("search");
      break;
    case "settings":
      event.preventDefault();
      openModal("settings");
      break;
    case "method":
      event.preventDefault();
      openModal("method");
      break;
    case "force-update":
      event.preventDefault();
      forceAppUpdate();
      break;
    case "refresh":
      event.preventDefault();
      refreshForecast({ notify: true });
      break;
    case "retry":
      event.preventDefault();
      if (state.weather) refreshForecast({ notify: true });
      else requestWeather({ silent: false, initial: false, notify: true, force: true });
      break;
    case "toggle-favorite":
      event.preventDefault();
      toggleFavorite();
      break;
    case "scroll-models":
      event.preventDefault();
      document.querySelector("#models")?.scrollIntoView({
        behavior: state.motion === "reduced" ? "auto" : "smooth",
        block: "center",
      });
      document.querySelector("#models")?.classList.add("is-flashing");
      setTimeout(() => document.querySelector("#models")?.classList.remove("is-flashing"), 1100);
      break;
    case "set-hourly-view":
      state.hourlyView = actionElement.dataset.view === "compare" ? "compare" : "overview";
      renderApp();
      break;
    case "set-hourly-window":
      state.hourlyWindow = Number(actionElement.dataset.hours) === 48 ? 48 : 24;
      renderApp();
      break;
    case "set-hourly-metric":
      state.hourlyMetric = ["temp", "rain", "wind"].includes(actionElement.dataset.metric)
        ? actionElement.dataset.metric
        : "temp";
      renderApp();
      break;
    case "toggle-brief":
      state.briefExpanded = !state.briefExpanded;
      renderApp();
      break;
    case "toggle-nothing-days":
      event.preventDefault();
      state.nothingDaysExpanded = !state.nothingDaysExpanded;
      renderApp();
      break;
    case "select-day":
      if (!actionElement.dataset.date) break;
      if (state.modal?.type === "day") {
        state.modal.payload = { date: actionElement.dataset.date };
        renderModal({ focus: false });
      } else {
        openModal("day", { date: actionElement.dataset.date });
      }
      break;
    case "quick-place": {
      const favIndex = Number(actionElement.dataset.favIndex);
      const favPlace = state.favorites[favIndex];
      if (favPlace && !isSamePlace(favPlace, state.place)) {
        changePlace(favPlace);
      }
      break;
    }
    case "model-info":
      openModal("model", { id: actionElement.dataset.model });
      break;
    case "set-units":
      setUnits(actionElement.dataset.units);
      break;
    case "toggle-units":
      setUnits(state.units === "metric" ? "imperial" : "metric");
      break;
    case "set-locale":
      setLocale(actionElement.dataset.locale);
      break;
    case "set-motion":
      setMotion(actionElement.dataset.motion);
      break;
    case "set-theme":
      setTheme(actionElement.dataset.theme);
      break;
    case "open-switcher":
      window.DFWMeteoGlass?.openSwitcher();
      break;
    case "pin-widget":
      window.Capacitor?.Plugins?.DFWMeteoWidget?.requestPinWidget()
        ?.then((res) => {
          showToast(res?.requested ? tr("settings.widgetPinned") : tr("settings.widgetHint"), res?.requested ? "success" : "default");
        })
        ?.catch(() => showToast(tr("settings.widgetHint"), "default"));
      break;
    case "set-radar-source":
      setRadarSource(actionElement.dataset.radarSource);
      break;
    case "open-data":
      event.preventDefault();
      openModal("data");
      break;
    case "download-data":
      event.preventDefault();
      downloadWeatherData();
      break;
    case "precip-play":
      togglePrecipPlay();
      break;
    case "precip-hour":
      setPrecipFrame(Number(actionElement.dataset.index));
      break;
    case "precip-zoom-in":
      zoomPrecip(1);
      break;
    case "precip-zoom-out":
      zoomPrecip(-1);
      break;
    case "precip-recenter":
      recenterPrecip();
      break;
    case "precip-retry":
      retryPrecip();
      break;
    case "select-place": {
      const index = Number(actionElement.dataset.index);
      selectSearchItem(index);
      break;
    }
    case "remove-favorite": {
      const index = Number(actionElement.dataset.index);
      removeFavoriteByIndex(index);
      break;
    }
    case "locate":
      locateMe();
      break;
    case "clear-search": {
      const input = document.querySelector("#search-input");
      if (input) {
        input.value = "";
        input.focus();
      }
      handleSearchInput("");
      break;
    }
    case "copy-link":
      copyLink();
      break;
    case "home":
      event.preventDefault();
      closeModal();
      changePlace({ ...DEFAULT_PLACE, name: presetPlace(BELGIAN_CITIES[0]).name });
      break;
    default:
      break;
  }
}

function handleKeydown(event) {
  const isInput =
    event.target instanceof HTMLElement &&
    (["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName) ||
      event.target.isContentEditable);

  if (state.modal) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key === "Tab") {
      trapFocus(event);
      return;
    }
    if (state.modal.type === "search") {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!state.search.items.length) return;
        const direction = event.key === "ArrowDown" ? 1 : -1;
        state.search.activeIndex =
          (state.search.activeIndex + direction + state.search.items.length) %
          state.search.items.length;
        updateSearchActive();
      } else if (event.key === "Enter") {
        event.preventDefault();
        selectSearchItem(state.search.activeIndex);
      }
    } else if (state.modal.type === "day" && state.weather?.daily) {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const currentIdx = state.weather.daily.findIndex(
          (d) => d.date === state.modal.payload?.date,
        );
        const nextIdx = currentIdx + (event.key === "ArrowRight" ? 1 : -1);
        if (nextIdx >= 0 && nextIdx < state.weather.daily.length) {
          state.modal.payload = { date: state.weather.daily[nextIdx].date };
          renderModal({ focus: false });
        }
      }
    }
    return;
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openModal("search");
    return;
  }
  if (isInput) return;
  if (event.key === "/") {
    event.preventDefault();
    openModal("search");
  } else if (event.key.toLowerCase() === "r") {
    event.preventDefault();
    refreshForecast({ notify: true });
  } else if (event.key.toLowerCase() === "u") {
    event.preventDefault();
    setUnits(state.units === "metric" ? "imperial" : "metric");
  }
}

function trapFocus(event) {
  const dialog = modalRoot.querySelector(".modal");
  if (!dialog) return;
  const focusables = [...dialog.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )].filter((element) => element.offsetParent !== null);
  if (!focusables.length) {
    event.preventDefault();
    dialog.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function handleDocumentInput(event) {
  if (event.target?.matches?.("[data-search-input]")) {
    handleSearchInput(event.target.value);
    return;
  }
  handlePrecipInput(event.target);
}

function bindEvents() {
  document.addEventListener("click", handleAction);
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener("input", handleDocumentInput);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.status === "ready") {
      if (Date.now() - state.lastFetchAt > 8 * 60 * 1000) {
        refreshForecast({ notify: false });
      }
    }
  });
  window.addEventListener("online", () => {
    if (state.status === "error") refreshForecast({ notify: false });
  });
  setInterval(updateLiveLabels, 30000);
  setInterval(() => {
    if (
      state.status === "ready" &&
      document.visibilityState === "visible" &&
      Date.now() - state.lastFetchAt > 8 * 60 * 1000
    ) {
      refreshForecast({ notify: false });
    }
  }, 120000);
}

function isCapacitorNative() {
  return Boolean(
    window.Capacitor?.isNativePlatform?.() ||
      (typeof window.Capacitor?.getPlatform === "function" &&
        window.Capacitor.getPlatform() !== "web"),
  );
}

function setupBackButtonHandler() {
  // 1. Android Capacitor Native Back Button listener
  const capacitorApp = window.CapacitorApp || window.Capacitor?.Plugins?.App;
  if (capacitorApp?.addListener) {
    try {
      capacitorApp.addListener("backButton", ({ canGoBack }) => {
        if (state.modal) {
          closeModal();
        } else if (canGoBack && window.history.length > 1) {
          window.history.back();
        } else if (capacitorApp.exitApp) {
          capacitorApp.exitApp();
        }
      });
    } catch (err) {
      console.warn("[dfwmeteo] Capacitor backButton listener error:", err);
    }
  }

  // 2. Web / PWA browser popstate listener
  window.addEventListener("popstate", () => {
    if (state.modal) {
      closeModal({ popHistory: false });
    }
  });
}

async function forceAppUpdate() {
  showToast(tr("settings.updating"), "default");

  // 1. Clear CacheStorage completely
  if ("caches" in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch (e) {
      console.warn("[dfwmeteo] Cache clear error:", e);
    }
  }

  // 2. Clear all weather caches from localStorage, preserving user preferences
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith(STORAGE.weatherPrefix) ||
          key.startsWith("dfwmeteo:weather") ||
          key.startsWith("dfwmeteo:cache") ||
          key.startsWith("dfwmeteo_weather") ||
          key.startsWith("dfwmeteo_cache"))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (e) {
    console.warn("[dfwmeteo] LocalStorage clear error:", e);
  }

  if (isCapacitorNative()) {
    // Native Android Capacitor App:
    // Close modal, force live weather refresh from all 12 models and IRM
    closeModal();
    try {
      await requestWeather({ silent: false, initial: false, notify: true, force: true });
      showToast(tr("settings.updated"), "success");
    } catch (err) {
      console.warn("[dfwmeteo] Native weather update error:", err);
      showToast(tr("settings.updated"), "default");
    }

    // Check remote GitHub releases for updated APK availability
    try {
      const releaseRes = await fetch(
        "https://api.github.com/repos/DualsFWShield/DFWMeteo/releases/latest",
        { cache: "no-store", headers: { Accept: "application/vnd.github.v3+json" } },
      ).catch(() => null);
      if (releaseRes?.ok) {
        const releaseData = await releaseRes.json();
        const apkAsset = releaseData.assets?.find((a) => a.name?.endsWith(".apk"));
        if (apkAsset?.browser_download_url) {
          const publishedDate = new Date(releaseData.published_at || Date.now()).toLocaleDateString();
          showToast(
            `APK disponible (${releaseData.tag_name || "v1"} · ${publishedDate})`,
            "default",
            7000,
          );
        }
      }
    } catch {}
    return;
  }

  // Web / PWA browser environment:
  // Unregister all service workers so there is no stale controller intercepting network
  if ("serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        await reg.unregister().catch(() => {});
      }
    } catch (e) {
      console.warn("[dfwmeteo] SW unregister error:", e);
    }
  }

  // Force clean reload bypassing cache with cache-busting timestamp
  const url = new URL(window.location.href);
  url.searchParams.set("v", Date.now().toString());
  window.location.replace(url.toString());
}

function registerServiceWorker() {
  if (isCapacitorNative()) {
    // In native Capacitor APK, static files are bundled inside the app package.
    // Unregister any stale web Service Workers that may linger in the WebView.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) reg.unregister();
        })
        .catch(() => {});
    }
    return;
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", async () => {
      try {
        const reg = await navigator.serviceWorker.register("./sw.js");
        reg.update().catch(() => {});
        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing;
          if (newWorker) {
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                showToast(tr("settings.updated"), "success");
              }
            });
          }
        });
      } catch (err) {
        console.warn("[dfwmeteo] SW registration error:", err);
      }
    });

    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!reloading) {
        reloading = true;
        window.location.reload();
      }
    });
  }
}

async function init() {
  loadPreferences();
  bindEvents();
  setupBackButtonHandler();
  registerServiceWorker();
  updateBootText();

  // Expose global callback for widget launches
  window.__dfwmeteo_change_place = (p) => {
    changePlace(p);
  };

  let widgetPlace = null;
  if (window.__dfwmeteo_pending_place) {
    widgetPlace = normalisePlace(window.__dfwmeteo_pending_place);
    window.__dfwmeteo_pending_place = null;
  }
  const storedPlace = loadLastPlace();
  const urlPlace = placeFromUrl();

  // The app must open with the last searched location:
  // 1. Explicit widget click intent
  // 2. Last stored/searched place
  // 3. URL place query
  // 4. Default Brussels
  const initialPlace = normalisePlace(widgetPlace || storedPlace || urlPlace || DEFAULT_PLACE);
  state.place = initialPlace;
  writePlaceToUrl(initialPlace);
  saveLastPlace(initialPlace);

  const cached = loadWeatherCache(initialPlace);
  if (cached) {
    state.weather = cached;
    state.cached = true;
    state.status = "ready";
    state.lastRenderedMinute = localTimeParts(cached).minutes;
    renderApp();
    syncNativeWidget(initialPlace, cached);
  } else {
    state.status = "booting";
    updateBootText();
  }

  try {
    await requestWeather({ silent: Boolean(cached), initial: true, notify: false });
  } catch (err) {
    console.warn("[dfwmeteo] Init weather request error:", err);
    if (cached) {
      state.weather = cached;
      state.cached = true;
      state.status = "ready";
      renderApp();
    } else {
      state.status = "error";
      state.error = err.message || tr("error.body");
      renderError(state.error);
    }
  }
}

init().catch((error) => {
  console.error(error);
  state.status = "error";
  state.error = error.message;
  renderError(error.message);
});

function capitalize(value) {
  return String(value || "").charAt(0).toUpperCase() + String(value || "").slice(1);
}
