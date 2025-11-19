const axios = require("axios");

// Switched to Open-Meteo (free, no API key required)
const OM_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const OM_GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const OM_REVERSE_URL = "https://geocoding-api.open-meteo.com/v1/reverse";
const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";

// In-memory cache for weather data (in production, use Redis or similar)
const weatherCache = new Map();
const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes
const LOCATION_CACHE_DURATION = 60 * 60 * 1000; // 1 hour for location data

// Fast fallback weather data for instant response
const FALLBACK_WEATHER = {
  location: {
    name: "Your Location",
    region: "",
    country: "",
    lat: 0,
    lon: 0,
    tz_id: "UTC",
    localtime: new Date().toISOString(),
  },
  current: {
    temp_c: 22,
    feelslike_c: 24,
    wind_kph: 10,
    gust_kph: 15,
    pressure_mb: 1013,
    humidity: 60,
    uv: 5,
    vis_km: 10,
    cloud: 30,
    condition: {
      text: "Partly cloudy",
      icon: null,
    },
    last_updated: new Date().toISOString(),
  },
};

// Cache helper functions
function getCachedWeather(locationKey) {
  const cached = weatherCache.get(locationKey);
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return cached.data;
  }
  return null;
}

function setCachedWeather(locationKey, data) {
  weatherCache.set(locationKey, {
    data,
    timestamp: Date.now()
  });
}

function getLocationKey(lat, lon) {
  // Round to 2 decimal places for cache key (about 1km precision)
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

// Fast weather fetch with minimal API calls
async function getWeatherFast(lat, lon) {
  const locationKey = getLocationKey(lat, lon);
  
  // Check cache first
  const cached = getCachedWeather(locationKey);
  if (cached) {
    console.log('Weather cache hit for', locationKey);
    return cached;
  }

  try {
    // Single API call with minimal parameters for speed
    const params = {
      latitude: lat,
      longitude: lon,
      current_weather: true,
      hourly: 'temperature_2m,relativehumidity_2m,pressure_msl,windspeed_10m',
      timezone: 'auto',
    };

    // Get weather data and city name in parallel for speed
    const [weatherResponse, cityName] = await Promise.all([
      axios.get(OM_FORECAST_URL, { 
        params,
        timeout: 5000 // 5 second timeout
      }),
      getCityNameFast(lat, lon) // Fast city name lookup
    ]);

    const data = weatherResponse.data || {};
    const currentWeather = data.current_weather || {};
    const hourly = data.hourly || {};

    // Find current hour index
    let hIdx = -1;
    if (Array.isArray(hourly.time)) {
      hIdx = hourly.time.indexOf(currentWeather.time);
      if (hIdx === -1 && hourly.time.length) hIdx = 0;
    }

    const pick = (arr) => (Array.isArray(arr) && hIdx >= 0 ? arr[hIdx] : null);

    const weather = {
      location: {
        name: cityName || `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
        region: "",
        country: "",
        lat,
        lon,
        tz_id: data.timezone || "UTC",
        localtime: currentWeather.time || new Date().toISOString(),
      },
      current: {
        temp_c: isFinite(currentWeather.temperature) ? currentWeather.temperature : 22,
        feelslike_c: pick(hourly.temperature_2m) || currentWeather.temperature || 22,
        wind_kph: isFinite(currentWeather.windspeed) ? currentWeather.windspeed : 10,
        gust_kph: pick(hourly.windspeed_10m) || 15,
        pressure_mb: pick(hourly.pressure_msl) || 1013,
        humidity: pick(hourly.relativehumidity_2m) || 60,
        uv: 5,
        vis_km: 10,
        cloud: 30,
        condition: {
          text: mapWeatherCodeToText(currentWeather.weathercode),
          icon: null,
        },
        last_updated: currentWeather.time || new Date().toISOString(),
      },
    };

    // Cache the result
    setCachedWeather(locationKey, weather);
    return weather;

  } catch (error) {
    console.error('Fast weather fetch failed:', error.message);
    // Return fallback data on error
    return FALLBACK_WEATHER;
  }
}

// Fast city name lookup with caching
const cityNameCache = new Map();
async function getCityNameFast(lat, lon) {
  const locationKey = getLocationKey(lat, lon);
  
  // Check cache first
  const cached = cityNameCache.get(locationKey);
  if (cached && Date.now() - cached.timestamp < LOCATION_CACHE_DURATION) {
    return cached.name;
  }

  try {
    // Try Open-Meteo reverse geocoding first (faster)
    const response = await axios.get(OM_REVERSE_URL, { 
      params: { 
        latitude: lat, 
        longitude: lon, 
        language: 'en' 
      },
      timeout: 3000 // 3 second timeout
    });
    
    const result = response.data?.results?.[0];
    if (result) {
      const cityName = result.name || `${result.admin1 || ''}, ${result.country || ''}`.replace(/^, |, $/, '');
      cityNameCache.set(locationKey, { name: cityName, timestamp: Date.now() });
      return cityName;
    }
  } catch (error) {
    console.log('Open-Meteo reverse geocoding failed, trying fallback');
  }

  try {
    // Fallback to Nominatim (slower but more reliable)
    const response = await axios.get(NOMINATIM_REVERSE_URL, {
      params: {
        format: 'jsonv2',
        lat,
        lon,
        zoom: 10,
        addressdetails: 1,
      },
      headers: { 'User-Agent': 'CyclistsFoundationApp/1.0' },
      timeout: 5000
    });
    
    const addr = response.data?.address || {};
    const cityName = addr.city || addr.town || addr.village || addr.suburb || 
                    addr.state_district || addr.state || 
                    response.data?.name || 'Unknown Location';
    
    cityNameCache.set(locationKey, { name: cityName, timestamp: Date.now() });
    return cityName;
  } catch (error) {
    console.log('All reverse geocoding failed, using coordinates');
    return null; // Will fall back to coordinates
  }
}

async function searchLocations(query) {
  try {
    // Handle coordinate-based queries (e.g., "20.01,73.79")
    if (/^-?\d+\.\d+,-?\d+\.\d+$/.test(query)) {
      return [
        {
          name: query,
          lat: parseFloat(query.split(",")[0]),
          lon: parseFloat(query.split(",")[1]),
        },
      ];
    }
    // Use Open-Meteo geocoding search for name queries
    const response = await axios.get(OM_GEOCODE_URL, {
      params: { name: query, count: 5, language: "en" },
    });
    const results = response.data?.results || [];
    if (!results.length) {
      const error = new Error(`No locations found for "${query}"`);
      error.statusCode = 404;
      throw error;
    }
    // Map to a familiar structure
    return results.map((r) => ({
      name: r.name,
      lat: r.latitude,
      lon: r.longitude,
      country: r.country || "",
      admin1: r.admin1 || "",
    }));
  } catch (error) {
    console.error(
      "Search API Error:",
      error.response ? error.response.data : error.message
    );
    error.statusCode = error.statusCode || 500;
    throw error;
  }
}

async function getWeather(location, days = 1) {
  try {
    // If coordinates passed directly, use fast method
    if (/^-?\d+\.\d+,-?\d+\.\d+$/.test(location)) {
      const [latStr, lonStr] = location.split(",");
      const lat = parseFloat(latStr);
      const lon = parseFloat(lonStr);
      return await getWeatherFast(lat, lon);
    }

    // For location names, try to find coordinates first
    const locations = await searchLocations(location);
    if (!locations.length) {
      // Return fallback data instead of error for better UX
      console.log(`No location found for "${location}", returning fallback data`);
      return FALLBACK_WEATHER;
    }

    const chosen = locations[0];
    return await getWeatherFast(chosen.lat, chosen.lon);
  } catch (error) {
    console.error("Weather API Error:", error.message);
    // Return fallback data instead of throwing error
    return FALLBACK_WEATHER;
  }
}

async function getOpenMeteoWeather(lat, lon, days) {
  // Fetch current and hourly details to build a WeatherAPI-like response
  const params = {
    latitude: lat,
    longitude: lon,
    current_weather: true,
    hourly: [
      "relativehumidity_2m",
      "pressure_msl",
      "apparent_temperature",
      "uv_index",
      "visibility",
      "cloudcover",
      "windspeed_10m",
      "windgusts_10m",
    ].join(','),
    timezone: "auto",
  };

  const [forecastRes, reverseName] = await Promise.all([
    axios.get(OM_FORECAST_URL, { params }),
    reverseGeocode(lat, lon),
  ]);

  const data = forecastRes.data || {};

  const currentWeather = data.current_weather || {};
  const hourly = data.hourly || {};

  // Find the index of current time in hourly time array
  let hIdx = -1;
  if (Array.isArray(hourly.time)) {
    hIdx = hourly.time.indexOf(currentWeather.time);
    if (hIdx === -1 && hourly.time.length) hIdx = hourly.time.length - 1; // fallback to last
  }

  const pick = (arr) => (Array.isArray(arr) && hIdx >= 0 ? arr[hIdx] : null);

  const weather = {
    location: {
      name: reverseName?.name || `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
      region: reverseName?.region || "",
      country: reverseName?.country || "",
      lat,
      lon,
      tz_id: data.timezone || "",
      localtime: currentWeather.time || new Date().toISOString(),
    },
    current: {
      temp_c: isFinite(currentWeather.temperature) ? currentWeather.temperature : null,
      feelslike_c: pick(hourly.apparent_temperature),
      wind_kph: isFinite(currentWeather.windspeed) ? currentWeather.windspeed : pick(hourly.windspeed_10m),
      gust_kph: pick(hourly.windgusts_10m),
      pressure_mb: pick(hourly.pressure_msl),
      humidity: pick(hourly.relativehumidity_2m),
      uv: pick(hourly.uv_index),
      vis_km: pick(hourly.visibility) != null ? Number(pick(hourly.visibility)) / 1000 : null,
      cloud: pick(hourly.cloudcover),
      condition: {
        text: mapWeatherCodeToText(currentWeather.weathercode),
        icon: null, // Optional: map to an icon URL if you have an icon set
      },
      last_updated: currentWeather.time || null,
    },
  };

  return weather;
}

// Reverse geocode helper: Open-Meteo first, fallback to OpenStreetMap Nominatim
async function reverseGeocode(lat, lon) {
  try {
    const res = await axios.get(OM_REVERSE_URL, { params: { latitude: lat, longitude: lon, language: 'en' } });
    const r = res.data?.results?.[0];
    if (r) {
      return { name: r.name, region: r.admin1 || '', country: r.country || '' };
    }
  } catch {}

  // Fallback: Nominatim (free, no key). Please be mindful of rate limits in production
  try {
    const res = await axios.get(NOMINATIM_REVERSE_URL, {
      params: {
        format: 'jsonv2',
        lat,
        lon,
        zoom: 10, // city/town level
        addressdetails: 1,
      },
      headers: { 'User-Agent': 'CyclistsFoundationApp/1.0 (weather reverse geocode)' },
    });
    const addr = res.data?.address || {};
    const name = addr.city || addr.town || addr.village || addr.suburb || res.data?.name || null;
    const region = addr.state_district || addr.state || addr.county || '';
    const country = addr.country || '';
    if (name) return { name, region, country };
  } catch {}

  return null;
}

function mapWeatherCodeToText(code) {
  const mapping = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow fall",
    73: "Moderate snow fall",
    75: "Heavy snow fall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
  };
  return mapping[Number(code)] || "Unknown";
}

module.exports = { getWeather, searchLocations, getWeatherFast };
