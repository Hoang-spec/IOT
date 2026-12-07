import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'

const USE_NATIVE_DRIVER = Platform.OS !== 'web'
const TABULAR_NUMS = { fontVariant: ['tabular-nums'] }
const HIT_SLOP_8 = { top: 8, bottom: 8, left: 8, right: 8 }
const webCursor = Platform.OS === 'web' ? { cursor: 'pointer', transitionDuration: '180ms' } : null

const isWebBrowser = Platform.OS === 'web' && typeof window !== 'undefined' && Boolean(window.location?.hostname)
const isExpoDevPort = isWebBrowser && ['8081', '19006', '19000'].includes(window.location.port)
const FALLBACK_API =
  process.env.EXPO_PUBLIC_API_URL ||
  (isWebBrowser
    ? isExpoDevPort
      ? `${window.location.protocol}//${window.location.hostname}:5173`
      : window.location.origin
    : 'http://192.168.1.139:5173')

const DEVICE_SPECS = [
  {
    id: 'lamp',
    watts: 15,
    nameVi: 'Đèn',
    nameEn: 'Light',
    accent: '#D97706',
    renderIcon: (isOn, idleColor) => (
      <Ionicons name={isOn ? 'bulb' : 'bulb-outline'} size={17} color={isOn ? '#FFFFFF' : idleColor} />
    ),
  },
  {
    id: 'fan',
    watts: 50,
    nameVi: 'Quạt',
    nameEn: 'Fan',
    accent: '#0284C7',
    renderIcon: (isOn, idleColor) => (
      <MaterialCommunityIcons name={isOn ? 'fan' : 'fan-off'} size={17} color={isOn ? '#FFFFFF' : idleColor} />
    ),
  },
  {
    id: 'door',
    watts: 10,
    nameVi: 'Cửa',
    nameEn: 'Door',
    accent: '#0369A1',
    renderIcon: (isOn, idleColor) => (
      <MaterialCommunityIcons name={isOn ? 'door-open' : 'door-closed'} size={17} color={isOn ? '#FFFFFF' : idleColor} />
    ),
  },
  {
    id: 'arm',
    watts: 5,
    nameVi: 'Bảo vệ',
    nameEn: 'Security',
    accent: '#0D9488',
    renderIcon: (isOn, idleColor) => (
      <Ionicons name={isOn ? 'shield-checkmark' : 'shield-outline'} size={17} color={isOn ? '#FFFFFF' : idleColor} />
    ),
  },
]

function getEnergyTheme(dark) {
  if (dark) {
    return {
      dark: true,
      card: '#152033',
      cardAlt: '#1C2A42',
      hoverCard: '#1F314D',
      border: '#2B3D58',
      borderSoft: '#223149',
      text: '#F8FAFC',
      muted: '#94A3B8',
      primary: '#0284C7',
      primaryText: '#38BDF8',
      pillBg: '#17334E',
      pillText: '#7DD3FC',
      track: '#19263B',
      iconIdle: '#94A3B8',
      liveGreen: '#22C55E',
      barIdle: '#254264',
      barToday: '#38BDF8',
      barSelected: '#0EA5E9',
      ecoBg: '#102A25',
      ecoBorder: '#059669',
      ecoText: '#6EE7B7',
      warnBg: '#2E210E',
      warnBorder: '#B45309',
      warnText: '#FCD34D',
    }
  }
  return {
    dark: false,
    card: '#FFFFFF',
    cardAlt: '#F5FAFE',
    hoverCard: '#EDF6FC',
    border: '#D5E5F2',
    borderSoft: '#E8F2F9',
    text: '#0F172A',
    muted: '#475569',
    primary: '#0369A1',
    primaryText: '#0369A1',
    pillBg: '#E0F2FE',
    pillText: '#0369A1',
    track: '#E9F2F9',
    iconIdle: '#475569',
    liveGreen: '#16A34A',
    barIdle: '#BAE6FD',
    barToday: '#0284C7',
    barSelected: '#0369A1',
    ecoBg: '#ECFDF5',
    ecoBorder: '#6EE7B7',
    ecoText: '#065F46',
    warnBg: '#FFFBEB',
    warnBorder: '#FCD34D',
    warnText: '#92400E',
  }
}

function cardElevation(th) {
  if (Platform.OS === 'web') {
    return {
      boxShadow: th.dark
        ? '0 8px 24px rgba(2, 6, 23, 0.42)'
        : '0 4px 16px rgba(12, 74, 110, 0.06), 0 1px 3px rgba(12, 74, 110, 0.04)',
    }
  }
  return {
    shadowColor: th.dark ? '#000000' : '#0C4A6E',
    shadowOpacity: th.dark ? 0.3 : 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  }
}

function formatVnd(value, lang = 'vi') {
  const rounded = Math.max(0, Math.round(Number(value) || 0))
  const sep = lang === 'en' ? ',' : '.'
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, sep)
}

function getLiveDeviceOn(latestState, id, fallback = false) {
  if (!latestState || typeof latestState !== 'object') return Boolean(fallback)
  if (id === 'arm') return Boolean(latestState.armed ?? latestState.arm)
  return Boolean(latestState[id])
}

function buildFallbackEnergy(latestState) {
  const tariffVndPerKwh = 2500
  const lampOn = getLiveDeviceOn(latestState, 'lamp', false)
  const fanOn = getLiveDeviceOn(latestState, 'fan', false)
  const doorOn = getLiveDeviceOn(latestState, 'door', false)
  const armOn = getLiveDeviceOn(latestState, 'arm', false)

  const devices = [
    { id: 'lamp', watts: 15, isOn: lampOn, minutesToday: lampOn ? 160 : 120, whToday: lampOn ? 40.0 : 30.0 },
    { id: 'fan', watts: 50, isOn: fanOn, minutesToday: fanOn ? 195 : 135, whToday: fanOn ? 162.5 : 112.5 },
    { id: 'door', watts: 10, isOn: doorOn, minutesToday: 12, whToday: 2.0 },
    { id: 'arm', watts: 5, isOn: armOn, minutesToday: armOn ? 420 : 300, whToday: armOn ? 35.0 : 25.0 },
  ]

  const activePowerWatts = devices.reduce((sum, d) => sum + (d.isOn ? d.watts : 0), 0)
  const deviceKwh = devices.reduce((sum, d) => sum + d.whToday, 0) / 1000
  const todayKwh = Number((0.78 + deviceKwh).toFixed(2))
  const todayCostVnd = Math.round(todayKwh * tariffVndPerKwh)

  const viLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
  const enLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const sampleKwh = [1.08, 1.34, 0.96, 1.42, 1.18, 1.29]
  const now = new Date()
  const days = []

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now)
    d.setDate(now.getDate() - offset)
    const dow = d.getDay()
    const kwh = offset === 0 ? todayKwh : sampleKwh[6 - offset]
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    days.push({
      date: `${yyyy}-${mm}-${dd}`,
      labelVi: viLabels[dow],
      labelEn: enLabels[dow],
      kwh,
      costVnd: Math.round(kwh * tariffVndPerKwh),
    })
  }

  const avgDailyKwh = days.reduce((sum, d) => sum + d.kwh, 0) / days.length
  const monthEstimateKwh = Number((avgDailyKwh * 30).toFixed(1))
  const monthEstimateVnd = Math.round(monthEstimateKwh * tariffVndPerKwh)

  return {
    tariffVndPerKwh,
    todayKwh,
    todayCostVnd,
    monthEstimateKwh,
    monthEstimateVnd,
    activePowerWatts,
    devices,
    days,
    tips: [
      {
        vi: 'Mẹo tiết kiệm: Đặt quạt ở chế độ Tự động (AUTO ≥ 30°C) và bật chế độ Đi ngủ ban đêm giúp giảm tới 20% điện năng.',
        en: 'Smart Tip: Keep the fan on Auto mode (≥ 30°C) and use Sleep scene at night to cut power usage by up to 20%.',
      },
    ],
  }
}

const LiveDot = memo(function LiveDot({ color, active }) {
  const pulse = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!active) {
      pulse.setValue(0)
      return
    }
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1500,
        easing: Easing.out(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    )
    loop.start()
    return () => loop.stop()
  }, [active, pulse])

  return (
    <View style={styles.liveDotBox}>
      {active && (
        <Animated.View
          style={[
            styles.liveDotRing,
            {
              backgroundColor: color,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
            },
          ]}
        />
      )}
      <View style={[styles.liveDotCore, { backgroundColor: color }]} />
    </View>
  )
})

export default function EnergySection({
  token,
  apiBaseUrl,
  latestState,
  lang = 'vi',
  isDark = false,
  largeMode = false,
}) {
  const th = useMemo(() => getEnergyTheme(Boolean(isDark)), [isDark])
  const t = useCallback((vi, en) => (lang === 'en' ? en : vi), [lang])
  const sz = useCallback((base) => (largeMode ? base + 2 : base), [largeMode])

  const [apiData, setApiData] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [selectedDayIdx, setSelectedDayIdx] = useState(null)
  const [tipIndex, setTipIndex] = useState(0)

  const mountedRef = useRef(true)
  const lastFetchAtRef = useRef(0)
  const prevDeviceSigRef = useRef('')
  const abortRef = useRef(null)

  const resolvedBaseUrl = useMemo(() => {
    const raw = typeof apiBaseUrl === 'string' && apiBaseUrl.trim() !== '' ? apiBaseUrl : FALLBACK_API
    return raw.replace(/\/+$/, '')
  }, [apiBaseUrl])

  const fetchEnergy = useCallback(
    async ({ manual = false } = {}) => {
      if (!token) return
      if (manual) setRefreshing(true)
      lastFetchAtRef.current = Date.now()

      abortRef.current?.abort?.()
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      abortRef.current = controller

      try {
        const res = await fetch(`${resolvedBaseUrl}/api/energy`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller?.signal,
        })
        if (!res.ok) return
        const json = await res.json()
        if (mountedRef.current && json && typeof json === 'object') {
          setApiData(json)
        }
      } catch {
        // Fallback calculation from latestState keeps dashboard smooth when offline
      } finally {
        if (mountedRef.current && manual) {
          setRefreshing(false)
        }
      }
    },
    [resolvedBaseUrl, token]
  )

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort?.()
    }
  }, [])

  // Fetch on mount or when token / apiBaseUrl changes
  useEffect(() => {
    if (!token) return
    fetchEnergy({ manual: false })
  }, [token, resolvedBaseUrl, fetchEnergy])

  // Debounced / throttled refresh when latestState changes
  const deviceSig = latestState
    ? `${Boolean(latestState.lamp)}-${Boolean(latestState.fan)}-${Boolean(latestState.door)}-${Boolean(
        latestState.armed ?? latestState.arm
      )}`
    : 'none'

  useEffect(() => {
    if (!token || !latestState) return
    const sigChanged = prevDeviceSigRef.current !== '' && prevDeviceSigRef.current !== deviceSig
    prevDeviceSigRef.current = deviceSig

    if (sigChanged) {
      const timer = setTimeout(() => {
        fetchEnergy({ manual: false })
      }, 380)
      return () => clearTimeout(timer)
    }

    const elapsed = Date.now() - lastFetchAtRef.current
    if (elapsed >= 15000) {
      const timer = setTimeout(() => {
        fetchEnergy({ manual: false })
      }, 450)
      return () => clearTimeout(timer)
    }
  }, [latestState, deviceSig, token, fetchEnergy])

  const fallbackData = useMemo(() => buildFallbackEnergy(latestState), [latestState])
  const baseData = apiData || fallbackData

  const normalizedDevices = useMemo(() => {
    const apiMap = new Map()
    if (Array.isArray(baseData.devices)) {
      for (const item of baseData.devices) {
        if (item?.id) apiMap.set(item.id, item)
      }
    }
    const rawList = DEVICE_SPECS.map((spec) => {
      const d = apiMap.get(spec.id)
      const isOn = latestState
        ? getLiveDeviceOn(latestState, spec.id, d?.isOn)
        : Boolean(d?.isOn)
      const watts = Number(d?.watts) || spec.watts
      const minutesToday = Math.max(0, Math.round(Number(d?.minutesToday) || 0))
      const whToday = Math.max(0, Number(d?.whToday) || 0)
      return {
        ...spec,
        watts,
        isOn,
        minutesToday,
        whToday,
      }
    })
    const totalWh = rawList.reduce((sum, item) => sum + item.whToday, 0)
    const activeW = rawList.reduce((sum, item) => sum + (item.isOn ? item.watts : 0), 0)

    return rawList.map((item) => {
      let pct = 0
      if (totalWh > 0) {
        pct = Math.round((item.whToday / totalWh) * 100)
      } else if (activeW > 0 && item.isOn) {
        pct = Math.round((item.watts / activeW) * 100)
      }
      return {
        ...item,
        pct: Math.min(100, Math.max(0, pct)),
      }
    })
  }, [baseData.devices, latestState])

  const activePowerWatts = useMemo(() => {
    if (latestState && typeof latestState === 'object') {
      return normalizedDevices.reduce((sum, d) => sum + (d.isOn ? d.watts : 0), 0)
    }
    if (typeof baseData.activePowerWatts === 'number') {
      return Math.max(0, Math.round(baseData.activePowerWatts))
    }
    return normalizedDevices.reduce((sum, d) => sum + (d.isOn ? d.watts : 0), 0)
  }, [latestState, baseData.activePowerWatts, normalizedDevices])

  const days = useMemo(() => {
    if (Array.isArray(baseData.days) && baseData.days.length > 0) {
      return baseData.days.slice(-7).map((d) => ({
        date: d.date || '',
        labelVi: d.labelVi || d.label || (d.date ? d.date.slice(-5) : '—'),
        labelEn: d.labelEn || d.label || (d.date ? d.date.slice(-5) : '—'),
        kwh: Math.max(0, Number(d.kwh) || 0),
        costVnd: Math.max(0, Math.round(Number(d.costVnd) || (Number(d.kwh) || 0) * (baseData.tariffVndPerKwh || 2500))),
      }))
    }
    return fallbackData.days
  }, [baseData.days, baseData.tariffVndPerKwh, fallbackData.days])

  const todayKwh = Number(baseData.todayKwh ?? fallbackData.todayKwh) || 0
  const todayCostVnd = Math.round(Number(baseData.todayCostVnd ?? todayKwh * (baseData.tariffVndPerKwh || 2500)) || 0)
  const monthEstimateKwh = Number(baseData.monthEstimateKwh ?? fallbackData.monthEstimateKwh) || 0
  const monthEstimateVnd = Math.round(
    Number(baseData.monthEstimateVnd ?? monthEstimateKwh * (baseData.tariffVndPerKwh || 2500)) || 0
  )
  const tariffVnd = Math.round(Number(baseData.tariffVndPerKwh) || 2500)

  const maxDayKwh = useMemo(() => {
    const peak = days.reduce((m, d) => Math.max(m, d.kwh), 0)
    return peak > 0 ? peak : 1
  }, [days])

  const activeBarIndex = selectedDayIdx !== null && days[selectedDayIdx] ? selectedDayIdx : days.length - 1
  const inspectedDay = days[activeBarIndex] || days[days.length - 1]
  const totalDeviceWh = useMemo(
    () => normalizedDevices.reduce((sum, d) => sum + d.whToday, 0),
    [normalizedDevices]
  )

  const idleHighWattsWarning = Boolean(
    activePowerWatts > 50 && latestState && typeof latestState === 'object' && latestState.motion === false
  )

  const normalizedTips = useMemo(() => {
    if (!Array.isArray(baseData.tips) || !baseData.tips.length) return fallbackData.tips
    return baseData.tips
      .map((item) => {
        if (typeof item === 'string') return { vi: item, en: item }
        if (item && typeof item === 'object') {
          return {
            vi: item.vi || item.text || item.en || '',
            en: item.en || item.text || item.vi || '',
          }
        }
        return null
      })
      .filter((item) => item && (item.vi || item.en))
  }, [baseData.tips, fallbackData.tips])

  const currentTip = normalizedTips.length
    ? normalizedTips[tipIndex % normalizedTips.length]
    : fallbackData.tips[0]

  const tipBannerText = idleHighWattsWarning
    ? t(
        `Cảnh báo lãng phí: Đang tiêu thụ ${activePowerWatts} W khi phòng yên tĩnh không có người. Hãy tắt bớt quạt hoặc đèn để tiết kiệm điện!`,
        `Idle Power Alert: Drawing ${activePowerWatts} W with no motion detected. Turn off the fan or light to save energy!`
      )
    : lang === 'en'
      ? currentTip.en
      : currentTip.vi

  return (
    <View style={styles.sectionWrap}>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: th.text }, largeMode && { fontSize: 13.5 }]}>
          {t('GIÁM SÁT ĐIỆN NĂNG', 'ENERGY DASHBOARD')}
        </Text>
        <Text style={[styles.sectionCaption, TABULAR_NUMS, { color: th.muted }, largeMode && { fontSize: 12.5 }]}>
          {`${formatVnd(tariffVnd, lang)} đ/kWh`}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
        {/* 1. Header + Live Active Draw Badge + Refresh Button */}
        <View style={styles.headerTopRow}>
          <View style={styles.headerTitleGroup}>
            <View style={[styles.headerIconWrap, { backgroundColor: th.pillBg }]}>
              <Ionicons name="flash" size={19} color={th.primaryText} />
              <View style={[styles.leafBadge, { backgroundColor: th.liveGreen, borderColor: th.card }]}>
                <Ionicons name="leaf" size={9} color="#FFFFFF" />
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: th.text, fontSize: sz(16) }]} numberOfLines={1}>
                {t('Theo dõi điện năng', 'Energy Monitoring')}
              </Text>
              <Text style={[styles.cardSub, { color: th.muted, fontSize: sz(12) }]} numberOfLines={1}>
                {apiData
                  ? t('Đồng bộ thời gian thực từ nhà thông minh', 'Real-time smart home telemetry')
                  : t('Ước tính trực tiếp từ thiết bị', 'Live device estimation')}
              </Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Làm mới dữ liệu điện năng', 'Refresh energy usage')}
            hitSlop={HIT_SLOP_8}
            disabled={refreshing}
            onPress={() => fetchEnergy({ manual: true })}
            style={({ pressed, hovered }) => [
              styles.refreshBtn,
              { backgroundColor: th.cardAlt, borderColor: th.border },
              hovered && { backgroundColor: th.hoverCard },
              webCursor,
              pressed && styles.pressed,
            ]}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={th.primaryText} />
            ) : (
              <Ionicons name="refresh" size={17} color={th.primaryText} />
            )}
          </Pressable>
        </View>

        <View style={styles.activeBadgeRow}>
          <View
            style={[
              styles.activeDrawPill,
              {
                backgroundColor: activePowerWatts > 0 ? th.pillBg : th.track,
                borderColor: activePowerWatts > 50 ? th.primary : th.borderSoft,
              },
            ]}
          >
            <LiveDot
              color={activePowerWatts > 50 ? '#F59E0B' : activePowerWatts > 0 ? th.liveGreen : th.muted}
              active={activePowerWatts > 0}
            />
            <Text style={[styles.activeDrawText, TABULAR_NUMS, { color: activePowerWatts > 0 ? th.pillText : th.muted, fontSize: sz(12.5) }]}>
              {t(`Đang tiêu thụ: ${activePowerWatts} W`, `Active: ${activePowerWatts} W`)}
            </Text>
          </View>

          <Text style={[styles.capacityText, TABULAR_NUMS, { color: th.muted, fontSize: sz(11.5) }]}>
            {`${normalizedDevices.filter((d) => d.isOn).length}/4 ${t('thiết bị bật', 'devices on')}`}
          </Text>
        </View>

        {/* 2. Summary KPI Row */}
        <View style={styles.kpiRow}>
          <View style={[styles.kpiBox, { backgroundColor: th.cardAlt, borderColor: th.borderSoft }]}>
            <View style={styles.kpiLabelRow}>
              <Ionicons name="flash-outline" size={14} color={th.primaryText} />
              <Text style={[styles.kpiLabel, { color: th.muted, fontSize: sz(12) }]}>
                {t('Hôm nay', 'Today')}
              </Text>
            </View>
            <Text style={[styles.kpiMainVal, TABULAR_NUMS, { color: th.text, fontSize: sz(19) }]}>
              {todayKwh.toFixed(2)}{' '}
              <Text style={[styles.kpiUnit, { color: th.muted, fontSize: sz(12.5) }]}>kWh</Text>
            </Text>
            <Text style={[styles.kpiCost, TABULAR_NUMS, { color: th.primaryText, fontSize: sz(13) }]}>
              {`${formatVnd(todayCostVnd, lang)} đ`}
            </Text>
          </View>

          <View style={[styles.kpiBox, { backgroundColor: th.cardAlt, borderColor: th.borderSoft }]}>
            <View style={styles.kpiLabelRow}>
              <Ionicons name="calendar-outline" size={14} color={th.liveGreen} />
              <Text style={[styles.kpiLabel, { color: th.muted, fontSize: sz(12) }]}>
                {t('Ước tính tháng', 'Est. Month')}
              </Text>
            </View>
            <Text style={[styles.kpiMainVal, TABULAR_NUMS, { color: th.text, fontSize: sz(19) }]}>
              {monthEstimateKwh.toFixed(1)}{' '}
              <Text style={[styles.kpiUnit, { color: th.muted, fontSize: sz(12.5) }]}>kWh</Text>
            </Text>
            <Text style={[styles.kpiCost, TABULAR_NUMS, { color: th.liveGreen, fontSize: sz(13) }]}>
              {`${formatVnd(monthEstimateVnd, lang)} đ`}
            </Text>
          </View>
        </View>

        {/* 3. 7-Day Consumption Bar Chart */}
        <View style={[styles.chartBlock, { borderTopColor: th.borderSoft }]}>
          <View style={styles.subHeaderRow}>
            <Text style={[styles.subHeaderTitle, { color: th.text, fontSize: sz(13.5) }]}>
              {t('Biểu đồ 7 ngày gần nhất', '7-Day Consumption')}
            </Text>
            {inspectedDay && (
              <Text style={[styles.subHeaderMeta, TABULAR_NUMS, { color: th.primaryText, fontSize: sz(12) }]}>
                {`${activeBarIndex === days.length - 1 ? t('Hôm nay', 'Today') : lang === 'en' ? inspectedDay.labelEn : inspectedDay.labelVi}: ${inspectedDay.kwh.toFixed(2)} kWh · ${formatVnd(inspectedDay.costVnd, lang)} đ`}
              </Text>
            )}
          </View>

          <View style={styles.barsRow}>
            {days.map((day, idx) => {
              const isToday = idx === days.length - 1
              const isSelected = idx === activeBarIndex
              const ratio = Math.min(1, Math.max(0.08, day.kwh / maxDayKwh))
              const barHeight = Math.round(ratio * 84)
              const dayLabel = lang === 'en' ? day.labelEn : day.labelVi

              return (
                <Pressable
                  key={`${day.date || dayLabel}-${idx}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${dayLabel}: ${day.kwh.toFixed(2)} kWh, ${formatVnd(day.costVnd, lang)} đ`}
                  onPress={() => setSelectedDayIdx(idx)}
                  style={({ pressed }) => [
                    styles.barCol,
                    webCursor,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text
                    style={[
                      styles.barValueTop,
                      TABULAR_NUMS,
                      {
                        color: isToday || isSelected ? th.primaryText : th.muted,
                        fontWeight: isToday || isSelected ? '800' : '600',
                        fontSize: sz(10.5),
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {day.kwh.toFixed(2)}
                  </Text>

                  <View style={[styles.barTrack, { backgroundColor: th.track }]}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: barHeight,
                          backgroundColor: isToday
                            ? th.barToday
                            : isSelected
                              ? th.barSelected
                              : th.barIdle,
                        },
                        isSelected && !isToday && { borderWidth: 1.5, borderColor: th.primaryText },
                      ]}
                    />
                  </View>

                  <View style={styles.barDayWrap}>
                    <Text
                      style={[
                        styles.barDayLabel,
                        {
                          color: isToday ? th.primaryText : isSelected ? th.text : th.muted,
                          fontWeight: isToday || isSelected ? '800' : '600',
                          fontSize: sz(11.5),
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {dayLabel}
                    </Text>
                    {isToday && <View style={[styles.todayIndicatorDot, { backgroundColor: th.barToday }]} />}
                  </View>
                </Pressable>
              )
            })}
          </View>
        </View>

        {/* 4. Per-Device Breakdown */}
        <View style={[styles.devicesBlock, { borderTopColor: th.borderSoft }]}>
          <View style={styles.subHeaderRow}>
            <Text style={[styles.subHeaderTitle, { color: th.text, fontSize: sz(13.5) }]}>
              {t('Chi tiết theo thiết bị', 'Per-Device Breakdown')}
            </Text>
            <Text style={[styles.subHeaderMeta, TABULAR_NUMS, { color: th.muted, fontSize: sz(12) }]}>
              {`${t('Tổng', 'Total')}: ${totalDeviceWh.toFixed(1)} Wh`}
            </Text>
          </View>

          <View style={styles.deviceList}>
            {normalizedDevices.map((dev) => {
              const title = lang === 'en' ? dev.nameEn : dev.nameVi
              return (
                <View
                  key={dev.id}
                  style={[styles.deviceItem, { backgroundColor: th.cardAlt, borderColor: th.borderSoft }]}
                >
                  <View style={styles.deviceRowTop}>
                    <View style={styles.deviceLeft}>
                      <View
                        style={[
                          styles.deviceSmallIcon,
                          { backgroundColor: dev.isOn ? dev.accent : th.track },
                        ]}
                      >
                        {dev.renderIcon(dev.isOn, th.iconIdle)}
                      </View>
                      <View>
                        <View style={styles.deviceNameLine}>
                          <Text style={[styles.deviceName, { color: th.text, fontSize: sz(13.5) }]}>
                            {title}
                          </Text>
                          <Text style={[styles.deviceWattTag, TABULAR_NUMS, { color: th.muted, fontSize: sz(11.5) }]}>
                            {`${dev.watts}W`}
                          </Text>
                          <View
                            style={[
                              styles.onOffPill,
                              { backgroundColor: dev.isOn ? `${th.liveGreen}22` : th.track },
                            ]}
                          >
                            <View
                              style={[
                                styles.onOffDot,
                                { backgroundColor: dev.isOn ? th.liveGreen : th.muted },
                              ]}
                            />
                            <Text
                              style={[
                                styles.onOffLabel,
                                {
                                  color: dev.isOn ? th.liveGreen : th.muted,
                                  fontSize: sz(10.5),
                                },
                              ]}
                            >
                              {dev.isOn ? t('BẬT', 'ON') : t('TẮT', 'OFF')}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.deviceRuntime, TABULAR_NUMS, { color: th.muted, fontSize: sz(11.5) }]}>
                          {t(`Hoạt động: ${dev.minutesToday} phút`, `Runtime: ${dev.minutesToday} min`)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.deviceRight}>
                      <Text style={[styles.deviceWhVal, TABULAR_NUMS, { color: th.text, fontSize: sz(13) }]}>
                        {`${dev.whToday.toFixed(1)} Wh`}
                      </Text>
                      <Text style={[styles.devicePctVal, TABULAR_NUMS, { color: dev.accent, fontSize: sz(11.5) }]}>
                        {`${dev.pct}%`}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.progressTrack, { backgroundColor: th.track }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${Math.max(dev.pct, dev.whToday > 0 ? 4 : 0)}%`,
                          backgroundColor: dev.accent,
                        },
                      ]}
                    />
                  </View>
                </View>
              )
            })}
          </View>
        </View>

        {/* 5. Smart Energy Tip Banner */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Mẹo tiết kiệm điện thông minh', 'Smart energy saving tip')}
          disabled={idleHighWattsWarning || normalizedTips.length <= 1}
          onPress={() => setTipIndex((i) => i + 1)}
          style={({ pressed }) => [
            styles.tipBanner,
            idleHighWattsWarning
              ? { backgroundColor: th.warnBg, borderColor: th.warnBorder }
              : { backgroundColor: th.ecoBg, borderColor: th.ecoBorder },
            !idleHighWattsWarning && normalizedTips.length > 1 && webCursor,
            pressed && !idleHighWattsWarning && normalizedTips.length > 1 && { opacity: 0.88 },
          ]}
        >
          <View
            style={[
              styles.tipIconWrap,
              {
                backgroundColor: idleHighWattsWarning
                  ? 'rgba(217, 119, 6, 0.16)'
                  : 'rgba(16, 185, 129, 0.16)',
              },
            ]}
          >
            <Ionicons
              name={idleHighWattsWarning ? 'warning' : 'leaf'}
              size={17}
              color={idleHighWattsWarning ? '#D97706' : '#10B981'}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.tipTitle,
                {
                  color: idleHighWattsWarning ? th.warnText : th.ecoText,
                  fontSize: sz(12),
                },
              ]}
            >
              {idleHighWattsWarning
                ? t('Cảnh báo tiêu thụ cao khi vắng người', 'High Idle Power Warning')
                : t('Gợi ý tiết kiệm điện thông minh', 'Smart Energy Tip')}
            </Text>
            <Text
              style={[
                styles.tipBody,
                {
                  color: idleHighWattsWarning ? th.warnText : th.ecoText,
                  fontSize: sz(12),
                },
              ]}
            >
              {tipBannerText}
            </Text>
          </View>
          {!idleHighWattsWarning && normalizedTips.length > 1 && (
            <Ionicons name="chevron-forward" size={15} color={th.ecoText} />
          )}
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sectionWrap: {
    marginBottom: 20,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  sectionCaption: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  card: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.985 }],
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
  },
  headerIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leafBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontWeight: '800',
  },
  cardSub: {
    marginTop: 2,
    fontWeight: '600',
  },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 8,
  },
  activeDrawPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  activeDrawText: {
    fontWeight: '800',
  },
  capacityText: {
    fontWeight: '600',
  },
  liveDotBox: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDotRing: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  liveDotCore: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  kpiBox: {
    flex: 1,
    borderRadius: 15,
    paddingVertical: 12,
    paddingHorizontal: 13,
    borderWidth: 1,
  },
  kpiLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 5,
  },
  kpiLabel: {
    fontWeight: '700',
  },
  kpiMainVal: {
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  kpiUnit: {
    fontWeight: '700',
  },
  kpiCost: {
    marginTop: 3,
    fontWeight: '800',
  },
  chartBlock: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: 12,
  },
  subHeaderTitle: {
    fontWeight: '800',
  },
  subHeaderMeta: {
    fontWeight: '700',
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    paddingTop: 2,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
  },
  barValueTop: {
    marginBottom: 5,
  },
  barTrack: {
    width: '100%',
    maxWidth: 32,
    height: 86,
    borderRadius: 9,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 9,
    minHeight: 6,
  },
  barDayWrap: {
    alignItems: 'center',
    marginTop: 6,
    minHeight: 20,
  },
  barDayLabel: {
    textAlign: 'center',
  },
  todayIndicatorDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 2,
  },
  devicesBlock: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  deviceList: {
    gap: 9,
  },
  deviceItem: {
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 11,
    borderWidth: 1,
  },
  deviceRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  deviceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  deviceSmallIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  deviceName: {
    fontWeight: '800',
  },
  deviceWattTag: {
    fontWeight: '700',
  },
  onOffPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  onOffDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  onOffLabel: {
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  deviceRuntime: {
    marginTop: 2,
    fontWeight: '600',
  },
  deviceRight: {
    alignItems: 'flex-end',
  },
  deviceWhVal: {
    fontWeight: '800',
  },
  devicePctVal: {
    marginTop: 2,
    fontWeight: '800',
  },
  progressTrack: {
    height: 6,
    borderRadius: 99,
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
  },
  tipBanner: {
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tipIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipTitle: {
    fontWeight: '800',
    marginBottom: 2,
  },
  tipBody: {
    lineHeight: 17.5,
    fontWeight: '600',
  },
})
