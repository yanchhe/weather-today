/**
 * Client half of dsh-weather-today.
 *
 * Registers one Conversation target View ("天气" / "Weather") beside the shipped Chat and
 * Trajectory views, and fills it with today's realtime conditions, an hourly strip and sun times.
 * Data comes from the package's own Host route, so the page never talks to a third party directly.
 */

window.__ModuleLoader__.load({
  id: 'dsh-weather-today',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const NS = 'weather-today'
    const ENDPOINT = 'api/weather-today/today'
    const AUTO_REFRESH_MS = 10 * 60 * 1000

    /** Set by `apply`; the component reads them at render time so a locale switch re-reads. */
    let localeFace = null
    let translate = (key) => key

    const ZH = {
      tab: '天气',
      title: '今日天气',
      loading: '正在获取天气…',
      errorTitle: '天气暂时不可用',
      retry: '重试',
      refresh: '刷新',
      refreshing: '刷新中…',
      feels: '体感',
      humidity: '湿度',
      wind: '风速',
      rainChance: '降水概率',
      sunrise: '日出',
      sunset: '日落',
      highLow: '最高 {high}° · 最低 {low}°',
      hourly: '逐小时',
      source: '数据来源：{source}',
      updated: '更新于 {time}',
      staleNote: '更新失败，显示的是上次获取的数据',
      now: '现在',
      unknown: '未知天气',
      noLocation: '未识别所在城市',
      c0: '晴',
      c1: '晴间少云',
      c2: '多云',
      c3: '阴',
      c45: '雾',
      c48: '雾凇',
      c51: '小毛毛雨',
      c53: '毛毛雨',
      c55: '浓毛毛雨',
      c56: '冻毛毛雨',
      c57: '强冻毛毛雨',
      c61: '小雨',
      c63: '中雨',
      c65: '大雨',
      c66: '冻雨',
      c67: '强冻雨',
      c71: '小雪',
      c73: '中雪',
      c75: '大雪',
      c77: '雪粒',
      c80: '小阵雨',
      c81: '阵雨',
      c82: '强阵雨',
      c85: '小阵雪',
      c86: '强阵雪',
      c95: '雷暴',
      c96: '雷暴伴冰雹',
      c99: '强雷暴伴冰雹',
    }

    const EN = {
      tab: 'Weather',
      title: 'Today',
      loading: 'Fetching the weather…',
      errorTitle: 'Weather is unavailable',
      retry: 'Retry',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      feels: 'Feels like',
      humidity: 'Humidity',
      wind: 'Wind',
      rainChance: 'Rain chance',
      sunrise: 'Sunrise',
      sunset: 'Sunset',
      highLow: 'High {high}° · Low {low}°',
      hourly: 'Hourly',
      source: 'Source: {source}',
      updated: 'Updated {time}',
      staleNote: 'Refresh failed — showing the last result',
      now: 'Now',
      unknown: 'Unknown conditions',
      noLocation: 'Unknown location',
      c0: 'Clear sky',
      c1: 'Mainly clear',
      c2: 'Partly cloudy',
      c3: 'Overcast',
      c45: 'Fog',
      c48: 'Rime fog',
      c51: 'Light drizzle',
      c53: 'Drizzle',
      c55: 'Dense drizzle',
      c56: 'Freezing drizzle',
      c57: 'Dense freezing drizzle',
      c61: 'Light rain',
      c63: 'Rain',
      c65: 'Heavy rain',
      c66: 'Freezing rain',
      c67: 'Heavy freezing rain',
      c71: 'Light snow',
      c73: 'Snow',
      c75: 'Heavy snow',
      c77: 'Snow grains',
      c80: 'Light showers',
      c81: 'Showers',
      c82: 'Violent showers',
      c85: 'Light snow showers',
      c86: 'Heavy snow showers',
      c95: 'Thunderstorm',
      c96: 'Thunderstorm with hail',
      c99: 'Severe thunderstorm with hail',
    }

    const CLOCK = {
      sun: '#FFB020',
      sunShadow: '#FF9A1F',
      moon: '#A9BEE0',
      cloud: '#B9C6D6',
      cloudDark: '#94A6BC',
      rain: '#4AA3FF',
      snow: '#D6E8FF',
      bolt: '#FFC53D',
    }

    const CSS = `
.wt-root{box-sizing:border-box;height:100%;min-height:0;overflow-y:auto;display:flex;justify-content:center;padding:24px 20px 40px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.wt-page{box-sizing:border-box;width:100%;max-width:760px;display:flex;flex-direction:column;gap:14px}
.wt-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding:0 2px}
.wt-place{font-size:15px;font-weight:600;letter-spacing:.2px}
.wt-sub{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.wt-refresh{box-sizing:border-box;flex:0 0 auto;height:28px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;transition:color .15s,border-color .15s}
.wt-refresh:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.wt-refresh:disabled{cursor:default;opacity:.6}
.wt-card{box-sizing:border-box;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:18px;padding:20px 22px}
.wt-hero{display:flex;align-items:center;gap:22px;flex-wrap:wrap}
.wt-hero-main{display:flex;align-items:center;gap:14px;flex:1 1 260px;min-width:0}
.wt-hero-text{min-width:0}
.wt-temp{font-size:54px;line-height:1;font-weight:600;letter-spacing:-2px;display:flex;align-items:flex-start}
.wt-deg{font-size:24px;font-weight:500;color:var(--dsw-alias-label-secondary);margin:4px 0 0 2px}
.wt-cond{font-size:14.5px;font-weight:500;margin-top:8px}
.wt-range{font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:3px}
.wt-stats{display:grid;grid-template-columns:repeat(3,minmax(74px,1fr));gap:12px 16px;flex:1 1 240px;min-width:0}
.wt-stat-label{font-size:10.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.wt-stat-value{font-size:13px;font-weight:500;margin-top:1px;white-space:nowrap}
.wt-hours{display:flex;gap:4px;overflow-x:auto;padding:2px 0 4px;scrollbar-width:thin}
.wt-hour{flex:0 0 auto;width:52px;display:flex;flex-direction:column;align-items:center;gap:5px;padding:7px 0 8px;border-radius:12px}
.wt-hour[data-now="true"]{background:var(--dsw-alias-bg-layer-2)}
.wt-hour-time{font-size:10.5px;color:var(--dsw-alias-label-secondary)}
.wt-hour-temp{font-size:12.5px;font-weight:600}
.wt-hour-rain{font-size:9.5px;color:var(--dsw-alias-brand-primary);min-height:12px}
.wt-section-title{font-size:11px;color:var(--dsw-alias-label-secondary);margin:0 0 6px 2px}
.wt-foot{display:flex;justify-content:space-between;gap:12px;font-size:10.5px;color:var(--dsw-alias-label-secondary);padding:0 2px;flex-wrap:wrap}
.wt-message{display:flex;flex-direction:column;align-items:center;gap:10px;padding:44px 20px;color:var(--dsw-alias-label-secondary);text-align:center}
.wt-message-title{font-size:13.5px;font-weight:500;color:var(--dsw-alias-label-primary)}
.wt-message-detail{font-size:11.5px;word-break:break-word;max-width:440px}
.wt-button{box-sizing:border-box;height:30px;padding:0 16px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}
.wt-button:hover{border-color:var(--dsw-alias-brand-primary)}
`

    function fill(template, params) {
      const text = String(template == null ? '' : template)
      if (!params) return text
      return text.replace(/\{(\w+)\}/g, (whole, key) => (key in params ? String(params[key]) : whole))
    }

    function numberText(value, digits) {
      const numeric = typeof value === 'number' ? value : Number(value)
      if (!Number.isFinite(numeric)) return '–'
      return digits ? numeric.toFixed(digits) : String(Math.round(numeric))
    }

    function clockText(iso) {
      const date = new Date(String(iso))
      if (Number.isNaN(date.getTime())) return '–'
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    }

    function hourText(value) {
      const text = String(value == null ? '' : value)
      return text.length >= 16 ? text.slice(11, 16) : '–'
    }

    function dateLabel(date, language) {
      const parts = String(date || '').split('-')
      if (parts.length !== 3) return String(date || '')
      const parsed = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
      if (Number.isNaN(parsed.getTime())) return String(date)
      if (String(language || '').toLowerCase().startsWith('zh')) {
        const weekday = '日一二三四五六'[parsed.getDay()]
        return `${Number(parts[1])} 月 ${Number(parts[2])} 日 · 周${weekday}`
      }
      return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', weekday: 'short' })
    }

    function conditionKey(code) {
      const key = `c${Number(code)}`
      return ZH[key] ? key : 'unknown'
    }

    function iconKind(code, isDay) {
      const value = Number(code)
      if (value === 0 || value === 1) return isDay ? 'sun' : 'moon'
      if (value === 2) return isDay ? 'sunCloud' : 'moonCloud'
      if (value === 3) return 'cloud'
      if (value === 45 || value === 48) return 'fog'
      if (value >= 51 && value <= 57) return 'drizzle'
      if ((value >= 61 && value <= 67) || (value >= 80 && value <= 82)) return 'rain'
      if ((value >= 71 && value <= 77) || value === 85 || value === 86) return 'snow'
      if (value >= 95) return 'thunder'
      return 'cloud'
    }

    function cloudShape(key, offsetY, color) {
      return h('g', { key, fill: color || CLOCK.cloud }, [
        h('circle', { key: 'a', cx: 24, cy: 40 + offsetY, r: 8 }),
        h('circle', { key: 'b', cx: 34, cy: 35 + offsetY, r: 11 }),
        h('circle', { key: 'c', cx: 44, cy: 41 + offsetY, r: 7 }),
        h('rect', { key: 'd', x: 20, y: 41 + offsetY, width: 28, height: 8, rx: 4 }),
      ])
    }

    function sunShape(key, cx, cy, radius, rays) {
      const children = [h('circle', { key: 'c', cx, cy, r: radius, fill: CLOCK.sun })]
      if (rays) {
        for (let index = 0; index < 8; index += 1) {
          const angle = (Math.PI / 4) * index
          const inner = radius + 4
          const outer = radius + 10
          children.push(h('line', {
            key: `r${index}`,
            x1: cx + Math.cos(angle) * inner,
            y1: cy + Math.sin(angle) * inner,
            x2: cx + Math.cos(angle) * outer,
            y2: cy + Math.sin(angle) * outer,
            stroke: CLOCK.sun,
            strokeWidth: 3,
            strokeLinecap: 'round',
          }))
        }
      }
      return h('g', { key }, children)
    }

    function moonShape(key, cx, cy, radius) {
      return h('g', { key, fill: CLOCK.moon }, [
        h('path', {
          key: 'm',
          d: `M${cx} ${cy - radius} A${radius} ${radius} 0 1 0 ${cx} ${cy + radius} A${radius * 0.8} ${radius * 0.8} 0 1 1 ${cx} ${cy - radius} Z`,
        }),
        h('circle', { key: 's1', cx: cx + radius + 6, cy: cy - radius - 2, r: 1.7, opacity: 0.85 }),
        h('circle', { key: 's2', cx: cx + radius + 13, cy: cy + 3, r: 1.2, opacity: 0.7 }),
      ])
    }

    function WeatherIcon(props) {
      const size = props && props.size ? props.size : 64
      const kind = (props && props.kind) || 'cloud'
      const children = []

      if (kind === 'sun') {
        children.push(sunShape('sun', 32, 32, 12, true))
      } else if (kind === 'sunCloud') {
        children.push(sunShape('sun', 23, 22, 8, true))
        children.push(cloudShape('cloud', 3))
      } else if (kind === 'moon') {
        children.push(moonShape('moon', 31, 32, 13))
      } else if (kind === 'moonCloud') {
        children.push(moonShape('moon', 23, 22, 8))
        children.push(cloudShape('cloud', 3))
      } else if (kind === 'fog') {
        children.push(cloudShape('cloud', -6))
        children.push(h('g', { key: 'fog', stroke: CLOCK.cloudDark, strokeWidth: 3, strokeLinecap: 'round' }, [
          h('line', { key: 'f1', x1: 16, y1: 52, x2: 48, y2: 52 }),
          h('line', { key: 'f2', x1: 22, y1: 59, x2: 42, y2: 59 }),
        ]))
      } else if (kind === 'drizzle' || kind === 'rain') {
        children.push(cloudShape('cloud', -4))
        const drops = [22, 32, 42]
        children.push(h('g', {
          key: 'drops',
          stroke: CLOCK.rain,
          strokeWidth: 3,
          strokeLinecap: 'round',
        }, drops.map((x, index) => {
          const y = 49 + (index % 2) * 3
          return kind === 'rain'
            ? h('line', { key: `d${index}`, x1: x, y1: y, x2: x - 3, y2: y + 8 })
            : h('line', { key: `d${index}`, x1: x, y1: y, x2: x - 1, y2: y + 4 })
        })))
      } else if (kind === 'snow') {
        children.push(cloudShape('cloud', -4))
        children.push(h('g', { key: 'flakes', fill: CLOCK.snow, stroke: CLOCK.rain, strokeWidth: 1 }, [22, 32, 42].map((x, index) =>
          h('circle', { key: `s${index}`, cx: x, cy: 52 + (index % 2) * 3, r: 2.4 }))))
      } else if (kind === 'thunder') {
        children.push(cloudShape('cloud', -6))
        children.push(h('path', {
          key: 'bolt',
          d: 'M35 44 L25 56 h6 l-2 9 11-13 h-6 z',
          fill: CLOCK.bolt,
        }))
      } else {
        children.push(cloudShape('cloud', 0))
      }

      return h('svg', {
        viewBox: '0 0 64 64',
        width: size,
        height: size,
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block', flex: '0 0 auto' },
      }, children)
    }

    function Stat(props) {
      return h('div', { className: 'wt-stat' }, [
        h('div', { className: 'wt-stat-label', key: 'l' }, props.label),
        h('div', { className: 'wt-stat-value', key: 'v' }, props.value),
      ])
    }

    function useLocaleRevision(face) {
      const [, bump] = useState(0)
      useEffect(() => {
        if (!face || typeof face.subscribe !== 'function') return undefined
        return face.subscribe(() => bump((value) => value + 1))
      }, [face])
    }

    function WeatherView(props) {
      const t = props && typeof props.t === 'function' ? props.t : translate
      useLocaleRevision(localeFace)

      const [state, setState] = useState({ status: 'loading' })
      const [request, setRequest] = useState({ count: 0, force: false })

      useEffect(() => {
        let alive = true
        const controller = new AbortController()
        setState((previous) => (previous.status === 'ready'
          ? { status: 'ready', data: previous.data, busy: true }
          : { status: 'loading' }))

        const fail = (message) => {
          if (!alive) return
          setState((previous) => (previous.status === 'ready' && previous.data
            ? { status: 'ready', data: previous.data, busy: false, stale: true }
            : { status: 'error', message }))
        }

        fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refresh: request.force === true }),
          signal: controller.signal,
        })
          .then((response) => response.json())
          .then((payload) => {
            if (!alive) return
            if (payload && payload.ok === true && payload.value) {
              setState({ status: 'ready', data: payload.value, busy: false })
              return
            }
            fail(payload && payload.error && payload.error.message ? payload.error.message : '')
          })
          .catch((error) => {
            if (!alive || (error && error.name === 'AbortError')) return
            fail(String((error && error.message) || error))
          })

        return () => {
          alive = false
          controller.abort()
        }
      }, [request])

      useEffect(() => {
        const timer = setInterval(() => {
          setRequest((previous) => ({ count: previous.count + 1, force: false }))
        }, AUTO_REFRESH_MS)
        return () => clearInterval(timer)
      }, [])

      const reload = (force) => setRequest((previous) => ({ count: previous.count + 1, force: force === true }))

      const head = h('div', { className: 'wt-head', key: 'head' }, [
        h('div', { key: 'place' }, [
          h('div', { className: 'wt-place', key: 'n' }, (state.data && state.data.location && state.data.location.name) || t('title')),
          h('div', { className: 'wt-sub', key: 's' }, state.data
            ? dateLabel(state.data.date, localeFace && typeof localeFace.getLocale === 'function' ? localeFace.getLocale().active : '')
            : (state.status === 'loading' ? t('loading') : '')),
        ]),
        h('button', {
          key: 'refresh',
          type: 'button',
          className: 'wt-refresh',
          onClick: () => reload(true),
          disabled: state.status === 'loading' || state.busy === true,
        }, state.busy === true ? t('refreshing') : t('refresh')),
      ])

      if (state.status === 'error' && !state.data) {
        return h('div', { className: 'wt-root' }, [
          h('style', { key: 'css' }, CSS),
          h('div', { className: 'wt-page', key: 'page' }, [
            head,
            h('div', { className: 'wt-card wt-message', key: 'body' }, [
              h(WeatherIcon, { key: 'icon', kind: 'cloud', size: 56 }),
              h('div', { className: 'wt-message-title', key: 'title' }, t('errorTitle')),
              h('div', { className: 'wt-message-detail', key: 'detail' }, state.message || ''),
              h('button', {
                key: 'retry',
                type: 'button',
                className: 'wt-button',
                onClick: () => reload(true),
              }, t('retry')),
            ]),
          ]),
        ])
      }

      if (state.status === 'loading' || !state.data) {
        return h('div', { className: 'wt-root' }, [
          h('style', { key: 'css' }, CSS),
          h('div', { className: 'wt-page', key: 'page' }, [
            head,
            h('div', { className: 'wt-card wt-message', key: 'body' }, t('loading')),
          ]),
        ])
      }

      const data = state.data
      const current = data.current || {}
      const daily = data.daily || {}
      const hours = Array.isArray(data.hourly) ? data.hourly : []
      const currentHour = String(current.time || '').slice(0, 13)
      let startIndex = 0
      if (currentHour) {
        const found = hours.findIndex((entry) => String(entry.time || '').slice(0, 13) === currentHour)
        if (found >= 0) startIndex = Math.min(found, Math.max(0, hours.length - 12))
      }
      const shown = hours.slice(startIndex, startIndex + 12)

      const hero = h('section', { className: 'wt-card wt-hero', key: 'hero' }, [
        h('div', { className: 'wt-hero-main', key: 'main' }, [
          h(WeatherIcon, { key: 'icon', kind: iconKind(current.code, current.isDay), size: 78 }),
          h('div', { className: 'wt-hero-text', key: 'text' }, [
            h('div', { className: 'wt-temp', key: 'temp' }, [
              numberText(current.temperature),
              h('span', { className: 'wt-deg', key: 'deg' }, '°'),
            ]),
            h('div', { className: 'wt-cond', key: 'cond' }, t(conditionKey(current.code))),
            h('div', { className: 'wt-range', key: 'range' }, fill(t('highLow'), {
              high: numberText(daily.max),
              low: numberText(daily.min),
            })),
          ]),
        ]),
        h('div', { className: 'wt-stats', key: 'stats' }, [
          h(Stat, { key: 'feels', label: t('feels'), value: `${numberText(current.apparent)}°` }),
          h(Stat, { key: 'humidity', label: t('humidity'), value: `${numberText(current.humidity)}%` }),
          h(Stat, { key: 'wind', label: t('wind'), value: `${numberText(current.wind)} km/h` }),
          h(Stat, { key: 'rain', label: t('rainChance'), value: `${numberText(daily.precipProb)}%` }),
          h(Stat, { key: 'sunrise', label: t('sunrise'), value: hourText(daily.sunrise) }),
          h(Stat, { key: 'sunset', label: t('sunset'), value: hourText(daily.sunset) }),
        ]),
      ])

      const hourly = shown.length === 0 ? null : h('section', { className: 'wt-card', key: 'hourly' }, [
        h('div', { className: 'wt-section-title', key: 'title' }, t('hourly')),
        h('div', { className: 'wt-hours', key: 'hours' }, shown.map((entry) => {
          const isNow = currentHour !== '' && String(entry.time || '').slice(0, 13) === currentHour
          const chance = Number(entry.precipProb)
          return h('div', { key: entry.time, className: 'wt-hour', 'data-now': isNow ? 'true' : 'false' }, [
            h('div', { className: 'wt-hour-time', key: 'time' }, isNow ? t('now') : hourText(entry.time)),
            h(WeatherIcon, { key: 'icon', kind: iconKind(entry.code, true), size: 26 }),
            h('div', { className: 'wt-hour-temp', key: 'temp' }, `${numberText(entry.temperature)}°`),
            h('div', { className: 'wt-hour-rain', key: 'rain' }, Number.isFinite(chance) && chance >= 20 ? `${Math.round(chance)}%` : ''),
          ])
        })),
      ])

      const foot = h('div', { className: 'wt-foot', key: 'foot' }, [
        h('span', { key: 'src' }, fill(t('source'), { source: data.source || 'Open-Meteo' })),
        h('span', { key: 'upd' }, state.stale === true
          ? `${fill(t('updated'), { time: clockText(data.fetchedAt) })} · ${t('staleNote')}`
          : fill(t('updated'), { time: clockText(data.fetchedAt) })),
      ])

      return h('div', { className: 'wt-root' }, [
        h('style', { key: 'css' }, CSS),
        h('div', { className: 'wt-page', key: 'page' }, [head, hero, hourly, foot]),
      ])
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        localeFace = ctx.locale
        translate = ctx.locale.bind(NS)

        ctx.effect(
          () => ctx.locale.register(NS, { zh: ZH, en: EN }),
          'weather-today: dictionaries',
        )

        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: 'weather',
          order: 40,
          locale: NS,
          label: () => translate('tab'),
        }, WeatherView))
      },
    }
  },
})
