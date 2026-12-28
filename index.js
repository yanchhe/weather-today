/**
 * Host half of dsh-weather-today.
 *
 * Resolves the user's place (IP geolocation, or an explicit `location` / `latitude` + `longitude`
 * in the plugin config), then serves today's Open-Meteo forecast to the Client half through one
 * authenticated same-origin route, `POST /api/weather-today/today`.
 *
 * The route is registered on `ctx.connection.fetch`, the same carrier other UI plugins use, so the
 * page reaches it with an ordinary same-origin `fetch()` and no key of its own. Open-Meteo and the
 * IP lookup need no credentials.
 */

/** Cached forecast lifetime; also the polling interval of the Client widget. */
const CACHE_TTL_MS = 10 * 60 * 1000

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'

/** Used only when neither the config nor IP geolocation names a place. */
const FALLBACK_PLACE = {
  name: '北京',
  region: '',
  country: '中国',
  latitude: 39.9042,
  longitude: 116.4074,
  timezone: 'Asia/Shanghai',
}

/** Every value the Client reads is produced by `snapshot()`; this caches the whole document. */
let cache = { at: 0, value: null }

function jsonReply(body) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function failure(error) {
  const message = error instanceof Error ? error.message : String(error)
  return jsonReply({ ok: false, error: { code: 'weather-unavailable', message } })
}

/** Bound external reads so a hanging upstream cannot hold the route open. */
async function readJson(url, timeoutMs) {
  const signal = typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(timeoutMs)
    : undefined
  const response = await fetch(url, {
    signal,
    headers: { accept: 'application/json', 'user-agent': 'dsh-weather-today/1.0' },
  })
  if (!response.ok) throw new Error(`${new URL(url).host} answered HTTP ${response.status}`)
  return await response.json()
}

async function geocode(query) {
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(query)}&count=1&language=zh&format=json`
  const data = await readJson(url, 8000)
  const hit = Array.isArray(data?.results) ? data.results[0] : null
  if (!hit || !Number.isFinite(Number(hit.latitude))) throw new Error(`未找到地点：${query}`)
  return {
    name: String(hit.name || query),
    region: String(hit.admin1 || ''),
    country: String(hit.country || ''),
    latitude: Number(hit.latitude),
    longitude: Number(hit.longitude),
    timezone: String(hit.timezone || 'auto'),
  }
}

async function locateByIp() {
  try {
    const data = await readJson(
      'http://ip-api.com/json/?lang=zh-CN&fields=status,city,regionName,country,lat,lon,timezone',
      6000,
    )
    if (data?.status === 'success' && Number.isFinite(Number(data.lat))) {
      return {
        name: String(data.city || data.regionName || '本地'),
        region: String(data.regionName || ''),
        country: String(data.country || ''),
        latitude: Number(data.lat),
        longitude: Number(data.lon),
        timezone: String(data.timezone || 'auto'),
      }
    }
  } catch {
    // Fall through to the next provider.
  }
  try {
    const data = await readJson('https://ipapi.co/json/', 6000)
    if (data && Number.isFinite(Number(data.latitude))) {
      return {
        name: String(data.city || '本地'),
        region: String(data.region || ''),
        country: String(data.country_name || ''),
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
        timezone: String(data.timezone || 'auto'),
      }
    }
  } catch {
    // Fall through to the configured default.
  }
  return null
}

/**
 * Resolve the place once per refresh. An explicit config always wins; the fallback keeps the View
 * usable on an offline or blocked network.
 */
async function resolvePlace(config) {
  const preset = config && typeof config === 'object' ? config : {}
  if (Number.isFinite(Number(preset.latitude)) && Number.isFinite(Number(preset.longitude))) {
    return {
      name: String(preset.name || '本地'),
      region: String(preset.region || ''),
      country: String(preset.country || ''),
      latitude: Number(preset.latitude),
      longitude: Number(preset.longitude),
      timezone: String(preset.timezone || 'auto'),
    }
  }
  if (typeof preset.location === 'string' && preset.location.trim() !== '') {
    return await geocode(preset.location.trim())
  }
  return (await locateByIp()) || FALLBACK_PLACE
}

function pickFirst(list) {
  return Array.isArray(list) && list.length > 0 ? list[0] : null
}

function buildSnapshot(place, data) {
  const current = data?.current || {}
  const daily = data?.daily || {}
  const hourly = data?.hourly || {}
  const times = Array.isArray(hourly.time) ? hourly.time : []

  return {
    location: {
      name: place.name,
      region: place.region,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: String(data?.timezone || place.timezone || 'auto'),
    },
    date: String(pickFirst(daily.time) || String(current.time || '').slice(0, 10)),
    current: {
      time: String(current.time || ''),
      temperature: current.temperature_2m ?? null,
      apparent: current.apparent_temperature ?? null,
      humidity: current.relative_humidity_2m ?? null,
      precipitation: current.precipitation ?? null,
      wind: current.wind_speed_10m ?? null,
      code: current.weather_code ?? null,
      isDay: current.is_day === 1 || current.is_day === true,
    },
    daily: {
      code: pickFirst(daily.weather_code),
      max: pickFirst(daily.temperature_2m_max),
      min: pickFirst(daily.temperature_2m_min),
      precipProb: pickFirst(daily.precipitation_probability_max),
      sunrise: pickFirst(daily.sunrise),
      sunset: pickFirst(daily.sunset),
    },
    hourly: times.map((time, index) => ({
      time,
      temperature: hourly.temperature_2m?.[index] ?? null,
      code: hourly.weather_code?.[index] ?? null,
      precipProb: hourly.precipitation_probability?.[index] ?? null,
    })),
    units: { temperature: '°C', wind: 'km/h', precipitation: 'mm' },
    source: 'Open-Meteo',
    fetchedAt: new Date().toISOString(),
  }
}

async function fetchSnapshot(config, force) {
  const fresh = !force && cache.value !== null && Date.now() - cache.at < CACHE_TTL_MS
  if (fresh) return cache.value

  const place = await resolvePlace(config)
  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    timezone: 'auto',
    forecast_days: '1',
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'is_day',
      'precipitation',
      'weather_code',
      'wind_speed_10m',
    ].join(','),
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_probability_max',
      'sunrise',
      'sunset',
    ].join(','),
    hourly: 'temperature_2m,weather_code,precipitation_probability',
  })

  const data = await readJson(`${FORECAST_URL}?${params.toString()}`, 12000)
  const value = buildSnapshot(place, data)
  cache = { at: Date.now(), value }
  return value
}

export const inject = ['connection']

export function apply(ctx, config) {
  const options = config && typeof config === 'object' ? config : {}

  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: '/api/weather-today/today',
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: async (request) => {
          let force = false
          try {
            const body = await request.json()
            force = body?.refresh === true
          } catch {
            force = false
          }
          try {
            return jsonReply({ ok: true, value: await fetchSnapshot(options, force) })
          } catch (error) {
            return failure(error)
          }
        },
      }),
    'weather-today: weather route',
  )
}
