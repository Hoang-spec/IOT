import React, { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'
import { Buffer } from 'buffer'
import mqtt from 'mqtt'
import EnergySection from './EnergySection'
import VoiceControl, { VoiceMicButton, VoiceQuickStrip, getSpeechRecognitionCtor } from './VoiceControl'

global.Buffer = global.Buffer || Buffer

const USE_NATIVE_DRIVER = Platform.OS !== 'web'

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false)
  useEffect(() => {
    let mounted = true
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
      if (mounted) setReduceMotion(Boolean(mq.matches))
      const onChange = (e) => setReduceMotion(Boolean(e.matches))
      mq.addEventListener?.('change', onChange)
      return () => {
        mounted = false
        mq.removeEventListener?.('change', onChange)
      }
    }
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => mounted && setReduceMotion(Boolean(v))).catch(() => {})
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => setReduceMotion(Boolean(v)))
    return () => {
      mounted = false
      sub?.remove?.()
    }
  }, [])
  return reduceMotion
}

const FadeSlideIn = memo(function FadeSlideIn({ children, delay = 0, y = 10, triggerKey, style }) {
  const reduceMotion = useReduceMotion()
  const anim = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current

  useEffect(() => {
    if (reduceMotion) {
      anim.setValue(1)
      return
    }
    anim.setValue(0)
    Animated.timing(anim, {
      toValue: 1,
      duration: 240,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start()
  }, [anim, delay, reduceMotion, triggerKey])

  if (reduceMotion) return <View style={style}>{children}</View>

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: anim,
          transform: [
            {
              translateY: anim.interpolate({
                inputRange: [0, 1],
                outputRange: [y, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  )
})

const SkeletonBox = memo(function SkeletonBox({ width = '100%', height = 14, borderRadius = 8, color, style }) {
  const reduceMotion = useReduceMotion()
  const pulse = useRef(new Animated.Value(0.65)).current

  useEffect(() => {
    if (reduceMotion) return
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(pulse, { toValue: 0.42, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [pulse, reduceMotion])

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: color || 'rgba(148, 163, 184, 0.25)',
          opacity: pulse,
        },
        style,
      ]}
    />
  )
})

const PulseStatusDot = memo(function PulseStatusDot({ color, active = true, size = 8 }) {
  const reduceMotion = useReduceMotion()
  const ring = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!active || reduceMotion) {
      ring.setValue(0)
      return
    }
    const loop = Animated.loop(
      Animated.timing(ring, {
        toValue: 1,
        duration: 1500,
        easing: Easing.out(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    )
    loop.start()
    return () => loop.stop()
  }, [active, reduceMotion, ring])

  return (
    <View style={{ width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'center' }}>
      {active && !reduceMotion && (
        <Animated.View
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0] }),
            transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 2.2] }) }],
          }}
        />
      )}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  )
})

const SpinningIcon = memo(function SpinningIcon({ active, children }) {
  const reduceMotion = useReduceMotion()
  const spin = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!active || reduceMotion) {
      spin.setValue(0)
      return
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1200,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    )
    loop.start()
    return () => loop.stop()
  }, [active, reduceMotion, spin])

  if (!active || reduceMotion) return children

  return (
    <Animated.View
      style={{
        transform: [
          {
            rotate: spin.interpolate({
              inputRange: [0, 1],
              outputRange: ['0deg', '360deg'],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  )
})

const AnimatedToggle = memo(function AnimatedToggle({ value, onToggle, theme: th, label }) {
  const reduceMotion = useReduceMotion()
  const pos = useRef(new Animated.Value(value ? 1 : 0)).current

  useEffect(() => {
    if (reduceMotion) {
      pos.setValue(value ? 1 : 0)
      return
    }
    Animated.spring(pos, {
      toValue: value ? 1 : 0,
      friction: 7,
      tension: 90,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start()
  }, [pos, reduceMotion, value])

  return (
    <Pressable
      role="switch"
      aria-checked={Boolean(value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: Boolean(value) }}
      hitSlop={HIT_SLOP_8}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.toggle,
        { backgroundColor: value ? '#0284C7' : th.toggleOff },
        webCursor,
        pressed && styles.pressed,
      ]}
    >
      <Animated.View
        style={[
          styles.toggleKnob,
          {
            transform: [
              {
                translateX: pos.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 22],
                }),
              },
            ],
          },
        ]}
      />
    </Pressable>
  )
})

const isWebBrowser = Platform.OS === 'web' && typeof window !== 'undefined' && Boolean(window.location?.hostname)
const isExpoDevPort = isWebBrowser && ['8081', '19006', '19000'].includes(window.location.port)

const DEFAULT_TOPIC = process.env.EXPO_PUBLIC_HOME_TOPIC || 'nhathongminh/esp32-ec2d91386fb37524'
const DEFAULT_API =
  process.env.EXPO_PUBLIC_API_URL ||
  (isWebBrowser
    ? isExpoDevPort
      ? `${window.location.protocol}//${window.location.hostname}:5173`
      : window.location.origin
    : 'http://192.168.1.139:5173')
const DEFAULT_URL =
  process.env.EXPO_PUBLIC_MQTT_URL ||
  (isWebBrowser
    ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${
        isExpoDevPort ? `${window.location.hostname}:5173` : window.location.host
      }/mqtt`
    : 'ws://192.168.1.139:5173/mqtt')

const WEB_FONT_FAMILY =
  Platform.OS === 'web'
    ? "'Be Vietnam Pro', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    : undefined

const TABULAR_NUMS = { fontVariant: ['tabular-nums'] }
const HIT_SLOP_8 = { top: 8, bottom: 8, left: 8, right: 8 }

const webCursor = Platform.OS === 'web' ? { cursor: 'pointer', transitionDuration: '180ms' } : null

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

function heroElevation() {
  if (Platform.OS === 'web') {
    return { boxShadow: '0 14px 30px rgba(3, 105, 161, 0.26)' }
  }
  return {
    shadowColor: '#0369A1',
    shadowOpacity: 0.26,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  }
}

const scenes = {
  'Ở nhà': { en: 'At Home', icon: 'home', hint: 'Đèn, quạt tự động', hintEn: 'Auto light & fan', color: '#0369A1', bg: '#E0F2FE', cmds: [['lamp', 'AUTO'], ['fan', 'AUTO'], ['arm', 'OFF']] },
  'Ra ngoài': { en: 'Away', icon: 'briefcase', hint: 'Tắt hết & khóa cửa', hintEn: 'All off & arm home', color: '#0284C7', bg: '#E0F2FE', cmds: [['lamp', 'OFF'], ['fan', 'OFF'], ['door', 'CLOSE'], ['arm', 'ON']] },
  'Đi ngủ': { en: 'Sleep', icon: 'moon', hint: 'Tắt quạt & bảo vệ', hintEn: 'Fan off & armed', color: '#4338CA', bg: '#EEF2FF', cmds: [['lamp', 'AUTO'], ['fan', 'OFF'], ['arm', 'ON']] },
  'Thư giãn': { en: 'Relax', icon: 'sparkles', hint: 'Bật đèn dịu nhẹ', hintEn: 'Cozy lighting', color: '#B45309', bg: '#FEF3C7', cmds: [['lamp', 'ON'], ['fan', 'AUTO']] },
  'Đón khách': { en: 'Guests', icon: 'people', hint: 'Bật đèn & mở cửa', hintEn: 'Lights on & open door', color: '#0F766E', bg: '#CCFBF1', cmds: [['lamp', 'ON'], ['door', 'OPEN'], ['arm', 'OFF']] },
  'Tắt tất cả': { en: 'All Off', icon: 'power', hint: 'Đóng cửa, tắt mọi thứ', hintEn: 'Close & turn all off', color: '#DC2626', bg: '#FEE2E2', cmds: [['lamp', 'OFF'], ['fan', 'OFF'], ['door', 'CLOSE']] },
}

const rooms = [
  { id: 'all', label: 'Tất cả', en: 'All' },
  { id: 'living', label: 'Phòng khách', en: 'Living Room' },
  { id: 'entry', label: 'Cửa chính', en: 'Entrance' },
  { id: 'security', label: 'An toàn', en: 'Security' },
]

function getTheme(dark) {
  if (dark) {
    return {
      dark: true,
      bg: '#0B1120',
      card: '#152033',
      cardAlt: '#1C2A42',
      hoverCard: '#1F314D',
      border: '#2B3D58',
      borderSoft: '#223149',
      text: '#F8FAFC',
      muted: '#94A3B8',
      primary: '#0284C7',
      primaryText: '#38BDF8',
      primaryDeep: '#0369A1',
      pillBg: '#17334E',
      pillText: '#7DD3FC',
      track: '#19263B',
      backdrop: '#050914',
      bezel: '#111C2D',
      indicator: '#475569',
      iconIdle: '#94A3B8',
      liveGreen: '#22C55E',
      dangerBg: '#33151B',
      dangerBorder: '#991B1B',
      dangerText: '#FCA5A5',
      warnBg: '#2E210E',
      warnBorder: '#B45309',
      warnText: '#FCD34D',
      toggleOff: '#334155',
      focusRing: '#38BDF8',
    }
  }
  return {
    dark: false,
    bg: '#F0F7FC',
    card: '#FFFFFF',
    cardAlt: '#F5FAFE',
    hoverCard: '#EDF6FC',
    border: '#D5E5F2',
    borderSoft: '#E8F2F9',
    text: '#0F172A',
    muted: '#475569',
    primary: '#0369A1',
    primaryText: '#0369A1',
    primaryDeep: '#0C4A6E',
    pillBg: '#E0F2FE',
    pillText: '#0369A1',
    track: '#E9F2F9',
    backdrop: '#D5E6F3',
    bezel: '#172330',
    indicator: '#C5D3DF',
    iconIdle: '#475569',
    liveGreen: '#16A34A',
    dangerBg: '#FEF2F2',
    dangerBorder: '#FCA5A5',
    dangerText: '#B91C1C',
    warnBg: '#FFFBEB',
    warnBorder: '#FCD34D',
    warnText: '#92400E',
    toggleOff: '#C2D6E6',
    focusRing: '#0284C7',
  }
}

export default function App() {
  const clientRef = useRef(null)
  const scrollRef = useRef(null)
  const prevAlarmRef = useRef(false)
  const autoCoolSentRef = useRef(false)
  const [url, setUrl] = useState(DEFAULT_URL)
  const [topic, setTopic] = useState(DEFAULT_TOPIC)
  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [state, setState] = useState(null)
  const [lastUpdatedAt, setLastUpdatedAt] = useState('')
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [chartMetric, setChartMetric] = useState('temperature')
  const [logs, setLogs] = useState([])
  const [alarmCount, setAlarmCount] = useState(0)
  const [selectedScene, setSelectedScene] = useState('')
  const [selectedRoom, setSelectedRoom] = useState('all')
  const [largeMode, setLargeMode] = useState(false)
  const [darkMode, setDarkMode] = useState(false)
  const [lang, setLang] = useState('vi')
  const [showSettings, setShowSettings] = useState(false)
  const [settingsSection, setSettingsSection] = useState('')
  const [activeTab, setActiveTab] = useState('home')
  const [authMode, setAuthMode] = useState('login')
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [family, setFamily] = useState(null)
  const [familyLoading, setFamilyLoading] = useState(false)
  const [authToken, setAuthToken] = useState('')
  const [paired, setPaired] = useState(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [notice, setNotice] = useState('')
  const [fanTempCfg, setFanTempCfg] = useState(30)
  const [lampLuxCfg, setLampLuxCfg] = useState(2400)
  const [autoCloseCfg, setAutoCloseCfg] = useState(true)
  const [showDoorModal, setShowDoorModal] = useState(false)
  const [doorPinInput, setDoorPinInput] = useState('')
  const [doorPinErr, setDoorPinErr] = useState('')
  const [doorPinBusy, setDoorPinBusy] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [chatTab, setChatTab] = useState('bot')
  const [botMessages, setBotMessages] = useState(() => [
    {
      id: 'bot-welcome',
      sender: 'bot',
      text: 'Xin chào! Mình là Trợ lý HomeHub. Bạn có thể bấm Mic để nói hoặc nhắn hỏi nhiệt độ, "tiền điện hôm nay", "bật đèn", "tắt quạt", "đi ngủ", "mở cửa 1234".',
      at: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    },
  ])
  const [familyChat, setFamilyChat] = useState([])
  const [chatLoading, setChatLoading] = useState(false)
  const [chatBusy, setChatBusy] = useState(false)
  const [unreadChat, setUnreadChat] = useState(0)
  const [energySyncKey, setEnergySyncKey] = useState(0)
  const showChatRef = useRef(false)
  useEffect(() => {
    showChatRef.current = showChat
    if (showChat) setUnreadChat(0)
  }, [showChat])
  const [rules, setRules] = useState({
    autoCool: true,
    intrusionAlert: true,
    morning: true,
    night: true,
  })

  const th = useMemo(() => getTheme(darkMode), [darkMode])
  const t = (vi, en) => (lang === 'en' ? en : vi)
  const modes = { AUTO: t('Tự động', 'Auto'), ON: t('Bật', 'On'), OFF: t('Tắt', 'Off') }

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return
    if (document.getElementById('homehub-web-fonts')) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
    document.head.appendChild(link)
    const styleEl = document.createElement('style')
    styleEl.id = 'homehub-web-fonts'
    styleEl.textContent = `
      body, input, button, textarea { font-family: ${WEB_FONT_FAMILY}; }
      input:focus, textarea:focus { outline: none; }
      * { -webkit-font-smoothing: antialiased; }
    `
    document.head.appendChild(styleEl)
  }, [])

  const notify = (title, message) => {
    setNotice(`${title}: ${message}`)
    if (Platform.OS !== 'web') Alert.alert(title, message)
  }

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4500)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false })
  }, [activeTab])

  const addLog = (message, kind = 'info') =>
    setLogs((items) => [{ message, kind, time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }, ...items].slice(0, 20))

  const connect = (targetTopic = topic) => {
    clientRef.current?.end(true)
    setConnecting(true)
    const client = mqtt.connect(url.trim(), { reconnectPeriod: 3000, connectTimeout: 7000, keepalive: 20, queueQoSZero: false })
    clientRef.current = client
    client.on('connect', () => {
      setConnected(true)
      setConnecting(false)
      client.subscribe(`${targetTopic}/state`)
      client.subscribe(`${targetTopic}/chat`)
      addLog(t('Đã kết nối với ngôi nhà', 'Connected to smart home broker'), 'ok')
    })
    client.on('close', () => {
      setConnected(false)
      setConnecting(false)
    })
    client.on('error', (error) => {
      setConnected(false)
      setConnecting(false)
      addLog(`${t('Mất kết nối', 'Disconnected')}: ${error.message || t('không xác định', 'unknown')}`, 'warn')
    })
    client.on('message', (incoming, payload) => {
      if (incoming === `${targetTopic}/chat`) {
        try {
          const msg = JSON.parse(payload.toString())
          setFamilyChat((items) => (items.some((x) => x.id === msg.id) ? items : [...items, msg].slice(-80)))
          if (!showChatRef.current && msg.senderEmail !== user) {
            setUnreadChat((c) => c + 1)
          }
        } catch {}
        return
      }
      if (incoming !== `${targetTopic}/state`) return
      try {
        const next = JSON.parse(payload.toString())
        const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        setState(next)
        setLastUpdatedAt(nowStr)
        if (typeof next.fanTemp === 'number') setFanTempCfg(next.fanTemp)
        if (typeof next.lampLux === 'number') setLampLuxCfg(next.lampLux)
        if (typeof next.autoClose === 'boolean') setAutoCloseCfg(next.autoClose)
        setHistory((items) =>
          [
            ...items,
            {
              temperature: typeof next.temperature === 'number' ? next.temperature : null,
              humidity: typeof next.humidity === 'number' ? next.humidity : null,
              light: typeof next.light === 'number' ? next.light : null,
              at: nowStr,
            },
          ].slice(-30)
        )
      } catch {
        addLog(t('Dữ liệu từ thiết bị không hợp lệ', 'Invalid device payload'), 'warn')
      }
    })
  }

  useEffect(() => () => clientRef.current?.end(true), [])

  const isOwner = (profile?.role || 'Chủ nhà') === 'Chủ nhà'

  const openDoorPrompt = () => {
    setDoorPinInput('')
    setDoorPinErr('')
    setShowDoorModal(true)
  }

  const publish = (device, value) => {
    if (!isOwner && ['arm', 'alarm', 'config'].includes(device)) {
      notify(t('Chỉ dành cho Chủ nhà', 'Owner only'), t('Tài khoản Thành viên không thể đổi bảo vệ hoặc ngưỡng tự động.', 'Members cannot change security or thresholds.'))
      return false
    }
    if (device === 'door' && value === 'OPEN') {
      openDoorPrompt()
      return false
    }
    if (!connected) {
      notify(t('Chưa kết nối', 'Not connected'), t('Vào Cài đặt để kết nối lại.', 'Open Settings to reconnect.'))
      return false
    }
    clientRef.current.publish(`${topic}/cmd/${device}`, String(value))
    const friendly = { lamp: t('Đèn', 'Lamp'), fan: t('Quạt', 'Fan'), door: t('Cửa', 'Door'), arm: t('Bảo vệ', 'Security'), alarm: t('Còi', 'Alarm'), config: t('Cấu hình', 'Config') }[device] || device
    addLog(`${t('Đã điều chỉnh', 'Updated')} ${friendly}: ${modes[value] || value}`, 'cmd')
    return true
  }

  useEffect(() => {
    if (!state) return
    if (state.alarm && !prevAlarmRef.current) {
      setAlarmCount((c) => c + 1)
      if (rules.intrusionAlert) {
        addLog(t('CẢNH BÁO: Có người đi qua khi đang bật bảo vệ!', 'ALERT: Motion detected while armed!'), 'alert')
        notify(t('Cảnh báo an toàn', 'Security Alert'), t('Còi báo động đang kêu!', 'Siren triggered!'))
      }
    }
    prevAlarmRef.current = Boolean(state.alarm)

    if (rules.autoCool && typeof state.temperature === 'number') {
      if (state.temperature >= 33 && !state.fan && !autoCoolSentRef.current && connected) {
        autoCoolSentRef.current = true
        clientRef.current.publish(`${topic}/cmd/fan`, 'ON')
        addLog(`${t('Trời nóng', 'High temp')} (${state.temperature}°C): ${t('tự bật quạt', 'fan auto-on')}`, 'cmd')
        notify(t('Tự động làm mát', 'Auto Cooling'), `${state.temperature}°C`)
      } else if (state.temperature < 31) {
        autoCoolSentRef.current = false
      }
    }
  }, [state, rules.autoCool, rules.intrusionAlert, connected, topic])

  const applyScene = (name) => {
    const list = scenes[name].cmds.filter(([device]) => isOwner || device !== 'arm')
    const needsDoorPin = list.some(([d, v]) => d === 'door' && v === 'OPEN')
    const nonDoorOpen = list.filter(([d, v]) => !(d === 'door' && v === 'OPEN'))
    const ok = nonDoorOpen.every(([device, value]) => publish(device, value))
    if (!ok) return
    setSelectedScene(name)
    const displayName = lang === 'en' ? scenes[name].en : name
    addLog(`${t('Đã chọn chế độ', 'Scene activated')} "${displayName}"`, 'ok')
    if (needsDoorPin) {
      openDoorPrompt()
    } else {
      notify(t('Chế độ nhà', 'Scene'), displayName)
    }
  }

  const sendConfig = () => {
    if (!isOwner) {
      notify(t('Chỉ dành cho Chủ nhà', 'Owner only'), t('Thành viên không thể thay đổi cài đặt ngưỡng.', 'Members cannot change thresholds.'))
      return
    }
    const payload = `fanTemp=${fanTempCfg}&lampLux=${lampLuxCfg}&autoClose=${autoCloseCfg ? 1 : 0}`
    if (publish('config', payload)) {
      notify(t('Đã lưu cài đặt', 'Saved'), `${t('Quạt', 'Fan')} ≥ ${fanTempCfg}°C`)
    }
  }

  const sensor = useMemo(() => state || {}, [state])

  const apiGet = async (path, token = authToken) => {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    const response = await fetch(DEFAULT_API + path, { headers })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || t('Không thể kết nối máy chủ.', 'Cannot reach server.'))
    return data
  }

  const apiPost = async (path, body, token = authToken) => {
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    const response = await fetch(DEFAULT_API + path, { method: 'POST', headers, body: JSON.stringify(body) })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || t('Không thể kết nối máy chủ.', 'Cannot reach server.'))
    return data
  }

  const authenticate = async (email, password) => {
    setAuthBusy(true)
    setAuthError('')
    try {
      const data = await apiPost(authMode === 'login' ? '/api/login' : '/api/register', { email, password })
      setUser(data.email)
      setProfile(data.profile || { email: data.email, name: 'Chủ nhà', phone: '', homeName: 'Nhà ESP32', role: 'Chủ nhà' })
      setAuthToken(data.accessToken)
      if (authMode === 'register') setAuthMode('login')
    } catch (error) {
      setAuthError(error.message)
    } finally {
      setAuthBusy(false)
    }
  }

  const loadHistory = async (token = authToken) => {
    setHistoryLoading(true)
    try {
      const res = await apiGet('/api/history', token)
      if (Array.isArray(res.history) && res.history.length) {
        setHistory(res.history.slice(-30))
      }
    } catch {
    } finally {
      setHistoryLoading(false)
    }
  }

  const submitDoorPin = async () => {
    setDoorPinErr('')
    setDoorPinBusy(true)
    try {
      await apiPost('/api/door/unlock', { pin: doorPinInput }, authToken)
      setShowDoorModal(false)
      setDoorPinInput('')
      addLog(t('Đã nhập đúng mật khẩu mở cửa', 'Door unlocked with PIN'), 'ok')
      notify(t('Cửa chính', 'Door'), t('Đã mở cửa thành công.', 'Door unlocked.'))
    } catch (e) {
      setDoorPinErr(e.message)
    } finally {
      setDoorPinBusy(false)
    }
  }

  const changeDoorPin = async (currentPin, newPin) => {
    const res = await apiPost('/api/door/pin', { currentPin, newPin }, authToken)
    addLog(t('Đã đổi mật khẩu mở cửa', 'Door PIN updated'), 'ok')
    notify(t('Mật khẩu cửa', 'Door PIN'), res.message || t('Đã cập nhật mật khẩu mở cửa.', 'Door PIN updated.'))
    return res
  }

  const loadChat = async (token = authToken) => {
    setChatLoading(true)
    try {
      const res = await apiGet('/api/chat', token)
      if (Array.isArray(res.messages)) setFamilyChat(res.messages)
    } catch {
    } finally {
      setChatLoading(false)
    }
  }

  const sendChatMessage = async (text, mode = chatTab) => {
    const clean = String(text ?? '').trim()
    if (!clean) return
    const nowAt = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    if (mode === 'bot') {
      const userMsg = { id: `u-${Date.now()}`, sender: 'user', text: clean, at: nowAt }
      setBotMessages((items) => [...items, userMsg].slice(-60))
    }
    setChatBusy(true)
    try {
      const channel = mode === 'family' ? 'family' : 'assistant'
      const res = await apiPost('/api/chat', { channel, text: clean, mode, lang }, authToken)
      if (mode === 'family') {
        if (Array.isArray(res.messages)) setFamilyChat(res.messages)
      } else if (res.reply) {
        const botMsg = {
          id: `b-${Date.now()}`,
          sender: 'bot',
          text: res.reply.text,
          at: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        }
        setBotMessages((items) => [...items, botMsg].slice(-60))
        if (res.reply.executedCommand) {
          addLog(`${t('Trợ lý', 'Assistant')}: ${res.reply.executedCommand.device} → ${res.reply.executedCommand.value}`, 'cmd')
          if (!state) setEnergySyncKey((k) => k + 1)
        }
      }
    } catch (e) {
      if (mode === 'bot') {
        setBotMessages((items) => [...items, { id: `e-${Date.now()}`, sender: 'bot', text: e.message, at: nowAt }].slice(-60))
      } else {
        notify(t('Chat gia đình', 'Family Chat'), e.message)
      }
    } finally {
      setChatBusy(false)
    }
  }

  const handleVoiceBotExchange = ({ userText, replyText, at }) => {
    const stamp = at || new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    setBotMessages((items) =>
      [
        ...items,
        { id: `vu-${Date.now()}`, sender: 'user', text: `🎙️ ${userText}`, at: stamp },
        { id: `vb-${Date.now() + 1}`, sender: 'bot', text: replyText, at: stamp },
      ].slice(-60)
    )
  }

  const handleVoiceCommandExecuted = (executedCommand, freshState) => {
    if (executedCommand?.device) {
      addLog(`${t('Giọng nói', 'Voice')}: ${executedCommand.device} → ${executedCommand.value}`, 'cmd')
    }
    if (freshState && typeof freshState === 'object') {
      const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      setState(freshState)
      setLastUpdatedAt(nowStr)
    } else if (executedCommand?.device && !state) {
      setEnergySyncKey((k) => k + 1)
    }
  }

  const pairHome = async (code) => {
    setAuthBusy(true)
    setAuthError('')
    try {
      const data = await apiPost('/api/pair', { code }, authToken)
      setPaired(data)
      setTopic(data.topic)
      connect(data.topic)
      Promise.allSettled([loadHistory(authToken), refreshFamily(), loadChat(authToken)])
    } catch (error) {
      setAuthError(error.message)
    } finally {
      setAuthBusy(false)
    }
  }

  const refreshFamily = async () => {
    setFamilyLoading(true)
    try {
      const fam = await apiGet('/api/family', authToken)
      setFamily(fam)
      return fam
    } finally {
      setFamilyLoading(false)
    }
  }

  const addFamilyMember = async (payload) => {
    const fam = await apiPost('/api/family/members', payload, authToken)
    setFamily(fam)
    addLog(`${t('Đã thêm', 'Added')} ${payload.name} (${payload.role})`, 'ok')
    notify(t('Gia đình', 'Family'), `${payload.name}`)
    return fam
  }

  const toggleMemberRole = async (memberEmail, nextRole) => {
    const fam = await apiPost('/api/family/role', { memberEmail, role: nextRole }, authToken)
    setFamily(fam)
    addLog(`${t('Đã đổi quyền', 'Updated role')} ${memberEmail} → ${nextRole}`, 'ok')
    return fam
  }

  const removeFamilyMember = async (memberEmail) => {
    const fam = await apiPost('/api/family/remove', { memberEmail }, authToken)
    setFamily(fam)
    addLog(`${t('Đã xóa', 'Removed')} ${memberEmail}`, 'warn')
    return fam
  }

  const rotatePairingCode = async () => {
    const fam = await apiPost('/api/family/code', {}, authToken)
    setFamily(fam)
    addLog(`${t('Mã ghép nối mới', 'New pairing code')}: ${fam.pairingCode}`, 'ok')
    notify(t('Mã ghép nối mới', 'New Code'), fam.pairingCode)
    return fam
  }

  const saveProfile = async (payload) => {
    const updated = await apiPost('/api/profile', payload, authToken)
    setProfile(updated)
    setPaired((prev) => (prev ? { ...prev, name: updated.homeName } : prev))
    refreshFamily().catch(() => {})
    addLog(`${t('Đã cập nhật hồ sơ', 'Updated profile')} (${updated.name})`, 'ok')
    notify(t('Tài khoản', 'Account'), t('Đã lưu thông tin cá nhân.', 'Profile saved.'))
    return updated
  }

  const changePassword = async (currentPassword, newPassword) => {
    const res = await apiPost('/api/password', { currentPassword, newPassword }, authToken)
    addLog(t('Đã đổi mật khẩu tài khoản', 'Password updated'), 'ok')
    notify(t('Bảo mật', 'Security'), t('Đổi mật khẩu thành công.', 'Password updated successfully.'))
    return res
  }

  const logout = () => {
    clientRef.current?.end(true)
    setConnected(false)
    setState(null)
    setLastUpdatedAt('')
    setHistory([])
    setFamilyChat([])
    setShowChat(false)
    setUnreadChat(0)
    setPaired(null)
    setProfile(null)
    setFamily(null)
    setShowSettings(false)
    setAuthToken('')
    setUser(null)
    setAuthError('')
  }

  const openSettings = (section = '') => {
    setSettingsSection(section)
    setShowSettings(true)
  }

  if (!user) {
    return (
      <AppShell darkStatus theme={th}>
        <AuthGate
          mode={authMode}
          busy={authBusy}
          error={authError}
          lang={lang}
          onSubmit={authenticate}
          onValidationError={(msg) => setAuthError(msg)}
          onModeChange={(mode) => {
            setAuthMode(mode)
            setAuthError('')
          }}
        />
      </AppShell>
    )
  }

  if (!paired) {
    return (
      <AppShell darkStatus theme={th}>
        <PairGate busy={authBusy} error={authError} lang={lang} onSubmit={pairHome} onLogout={logout} />
      </AppShell>
    )
  }

  const highTemp = typeof sensor.temperature === 'number' && sensor.temperature >= 34
  const tempFeeling =
    typeof sensor.temperature !== 'number'
      ? t('Đang chờ số liệu', 'Waiting for data')
      : sensor.temperature >= 32
        ? t('Trời hơi nóng', 'Warm')
        : sensor.temperature <= 22
          ? t('Trời mát lạnh', 'Cool')
          : t('Dễ chịu', 'Comfortable')
  const lightFeeling =
    typeof sensor.light !== 'number' ? '—' : sensor.light >= lampLuxCfg ? t('Trời tối', 'Dark') : t('Đủ sáng', 'Bright')

  const quickDevices = [
    {
      id: 'lamp',
      room: 'living',
      title: t('Đèn chính', 'Main Light'),
      active: Boolean(state?.lamp),
      subtitle: state ? (state.lamp ? t('Đang sáng · Bấm để tắt', 'On · Tap to off') : t('Đang tắt · Bấm để bật', 'Off · Tap to on')) : t('Chờ thiết bị', 'Waiting'),
      accent: '#D97706',
      activeBg: th.dark ? '#2B2212' : '#FFFBEB',
      activeBorder: th.dark ? '#92400E' : '#FCD34D',
      icon: <Ionicons name={state?.lamp ? 'bulb' : 'bulb-outline'} size={largeMode ? 24 : 22} color={state?.lamp ? '#fff' : th.iconIdle} />,
      onToggle: () => publish('lamp', state?.lamp ? 'OFF' : 'ON'),
    },
    {
      id: 'fan',
      room: 'living',
      title: t('Quạt gió', 'Smart Fan'),
      active: Boolean(state?.fan),
      subtitle: state ? (state.fan ? t('Đang chạy · Bấm để tắt', 'Running · Tap to off') : t('Đang tắt · Bấm để bật', 'Off · Tap to on')) : connecting ? t('Đang kết nối…', 'Connecting…') : t('Chờ thiết bị', 'Waiting'),
      accent: '#0284C7',
      activeBg: th.dark ? '#11293D' : '#F0F9FF',
      activeBorder: th.dark ? '#0369A1' : '#7DD3FC',
      icon: (
        <SpinningIcon active={Boolean(state?.fan)}>
          <MaterialCommunityIcons name={state?.fan ? 'fan' : 'fan-off'} size={largeMode ? 24 : 22} color={state?.fan ? '#fff' : th.iconIdle} />
        </SpinningIcon>
      ),
      onToggle: () => publish('fan', state?.fan ? 'OFF' : 'ON'),
    },
    {
      id: 'door',
      room: 'entry',
      title: t('Cửa chính', 'Main Door'),
      active: Boolean(state?.door),
      subtitle: state ? (state.door ? t('Đang mở · Bấm để đóng', 'Open · Tap to close') : t('Đã đóng · Bấm để mở', 'Closed · Tap to open')) : t('Chờ thiết bị', 'Waiting'),
      accent: '#0369A1',
      activeBg: th.dark ? '#10273B' : '#EFF8FF',
      activeBorder: th.dark ? '#0284C7' : '#93C5FD',
      icon: <MaterialCommunityIcons name={state?.door ? 'door-open' : 'door-closed'} size={largeMode ? 24 : 22} color={state?.door ? '#fff' : th.iconIdle} />,
      onToggle: () => publish('door', state?.door ? 'CLOSE' : 'OPEN'),
    },
    {
      id: 'arm',
      room: 'security',
      title: t('Bảo vệ nhà', 'Security'),
      active: Boolean(state?.armed),
      subtitle: state ? (state.alarm ? t('Đang báo động!', 'Alarm active!') : state.armed ? t('Đang bật · Bấm để tắt', 'Armed · Tap to off') : t('Đang tắt · Bấm để bật', 'Off · Tap to arm')) : t('Chờ thiết bị', 'Waiting'),
      accent: state?.alarm ? '#DC2626' : '#0284C7',
      activeBg: state?.alarm ? th.dangerBg : th.dark ? '#10273B' : '#EBF6FD',
      activeBorder: state?.alarm ? th.dangerBorder : th.dark ? '#0284C7' : '#93C5FD',
      icon: <Ionicons name={state?.armed ? 'shield-checkmark' : 'shield-outline'} size={largeMode ? 24 : 22} color={state?.armed ? '#fff' : th.iconIdle} />,
      onToggle: () => publish('arm', state?.armed ? 'OFF' : 'ON'),
    },
  ].filter((d) => selectedRoom === 'all' || d.room === selectedRoom)

  const activeDeviceCount = [state?.lamp, state?.fan, state?.door, state?.armed].filter(Boolean).length
  const sz = (base) => (largeMode ? base + 3 : base)

  return (
    <AppShell theme={th}>
      <SafeAreaView style={[styles.safe, { backgroundColor: th.bg }]}>
        <StatusBar style={darkMode ? 'light' : 'dark'} />

        {showSettings ? (
          <SettingsView
            theme={th}
            darkMode={darkMode}
            largeMode={largeMode}
            lang={lang}
            t={t}
            sz={sz}
            url={url}
            topic={topic}
            connected={connected}
            connecting={connecting}
            hasState={Boolean(state)}
            isOwner={isOwner}
            family={family}
            initialSection={settingsSection}
            onChangeUrl={setUrl}
            onChangeTopic={setTopic}
            onReconnect={() => connect()}
            onToggleDark={() => setDarkMode((v) => !v)}
            onToggleLarge={() => setLargeMode((v) => !v)}
            onChangeLang={setLang}
            onChangePassword={changePassword}
            onChangeDoorPin={changeDoorPin}
            onAddMember={addFamilyMember}
            onRotateCode={rotatePairingCode}
            onLogout={logout}
            onClose={() => setShowSettings(false)}
          />
        ) : (
          <>
            <ScrollView ref={scrollRef} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
              {/* Top App Bar */}
              <View style={styles.header}>
                <View style={styles.homePill}>
                  <View style={[styles.homeIconCircle, { backgroundColor: th.primary }]}>
                    <Ionicons name="home" size={18} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.homeTitle, { fontSize: sz(16.5), color: th.text }]} numberOfLines={1}>
                      {paired.name || t('Ngôi nhà của tôi', 'My Smart Home')}
                    </Text>
                    <View style={styles.homeSubRow}>
                      <PulseStatusDot
                        color={state ? th.liveGreen : connecting || connected ? '#38BDF8' : '#F59E0B'}
                        active={Boolean(state || connecting || connected)}
                        size={7}
                      />
                      <Text style={[styles.homeSubText, { fontSize: sz(12.5), color: th.muted }]} numberOfLines={1}>
                        {connecting
                          ? t('Đang kết nối…', 'Connecting…')
                          : connected
                            ? state
                              ? `${activeDeviceCount} ${t('đang bật', 'active')}`
                              : t('Chờ ESP32…', 'Waiting ESP32…')
                            : t('Mất kết nối', 'Offline')}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.headerActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Bật hoặc tắt chế độ chữ lớn', 'Toggle large text mode')}
                    accessibilityState={{ selected: largeMode }}
                    hitSlop={HIT_SLOP_8}
                    style={({ pressed, hovered }) => [
                      styles.sizeBtn,
                      { backgroundColor: th.card, borderColor: th.border },
                      hovered && !largeMode && { backgroundColor: th.hoverCard },
                      largeMode && { backgroundColor: th.primary, borderColor: th.primary },
                      webCursor,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => setLargeMode((v) => !v)}
                  >
                    <Text style={[styles.sizeBtnText, { color: th.text }, largeMode && { color: '#FFFFFF' }]}>Aa</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Xem thông báo an toàn', 'View safety alerts')}
                    hitSlop={HIT_SLOP_8}
                    style={({ pressed, hovered }) => [
                      styles.iconBtn,
                      { backgroundColor: th.card, borderColor: th.border },
                      hovered && { backgroundColor: th.hoverCard },
                      webCursor,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => setActiveTab('security')}
                  >
                    <Ionicons name="notifications-outline" size={20} color={th.text} />
                    {(state?.alarm || alarmCount > 0) && <View style={styles.bellBadge} />}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Mở cài đặt', 'Open settings')}
                    hitSlop={HIT_SLOP_8}
                    style={({ pressed, hovered }) => [
                      styles.iconBtn,
                      { backgroundColor: th.card, borderColor: th.border },
                      hovered && { backgroundColor: th.hoverCard },
                      webCursor,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => openSettings('')}
                  >
                    <Ionicons name="settings-outline" size={20} color={th.text} />
                  </Pressable>
                </View>
              </View>

              {!!notice && (
                <FadeSlideIn y={-8} triggerKey={notice}>
                  <View style={styles.toast} accessibilityLiveRegion="polite">
                    <Ionicons name="checkmark-circle" size={18} color="#7DD3FC" />
                    <Text style={[styles.toastText, { fontSize: sz(13) }]}>{notice}</Text>
                  </View>
                </FadeSlideIn>
              )}

              {state?.alarm && (
                <View style={[styles.alertBanner, { backgroundColor: th.dangerBg, borderColor: th.dangerBorder }]}>
                  <Ionicons name="warning" size={22} color="#DC2626" style={{ marginRight: 10 }} />
                  <View style={styles.alertBannerTextWrap}>
                    <Text style={[styles.alertBannerTitle, { fontSize: sz(14), color: th.dangerText }]}>{t('Có báo động an toàn!', 'Security Alarm!')}</Text>
                    <Text style={[styles.alertBannerSub, { fontSize: sz(12.5), color: th.dangerText }]}>{t('Phát hiện có người đi qua khi bật bảo vệ.', 'Motion detected while armed.')}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.alertBannerBtn, webCursor, pressed && styles.pressed]}
                    onPress={() => publish('alarm', 'OFF')}
                  >
                    <Text style={[styles.alertBannerBtnText, { fontSize: sz(12.5) }]}>{t('Tắt còi', 'Mute')}</Text>
                  </Pressable>
                </View>
              )}

              {!state?.alarm && highTemp && (
                <View style={[styles.alertBanner, { backgroundColor: th.warnBg, borderColor: th.warnBorder }]}>
                  <Ionicons name="thermometer" size={22} color="#D97706" style={{ marginRight: 10 }} />
                  <View style={styles.alertBannerTextWrap}>
                    <Text style={[styles.warnBannerTitle, { fontSize: sz(14), color: th.warnText }]}>
                      {t('Phòng đang nóng', 'High Temperature')} ({sensor.temperature}°C)
                    </Text>
                    <Text style={[styles.warnBannerSub, { fontSize: sz(12.5), color: th.warnText }]}>{t('Nên bật quạt để phòng mát hơn.', 'Tap to cool down the room.')}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.warnBannerBtn, webCursor, pressed && styles.pressed]}
                    onPress={() => publish('fan', 'ON')}
                  >
                    <Text style={[styles.warnBannerBtnText, { fontSize: sz(12.5) }]}>{t('Bật quạt', 'Fan On')}</Text>
                  </Pressable>
                </View>
              )}

              {/* TAB: HOME */}
              {activeTab === 'home' && (
                <FadeSlideIn triggerKey="tab-home">
                  <View style={[styles.hero, heroElevation()]}>
                    <View style={styles.heroGlow} />
                    <View style={styles.heroGlowSmall} />
                    <View style={styles.heroTopRow}>
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <Text style={[styles.heroLocation, { fontSize: sz(12.5) }]}>
                          {t('Thời tiết trong nhà', 'Indoor Climate')} · {tempFeeling}
                        </Text>
                        {typeof sensor.temperature === 'number' ? (
                          <View style={styles.heroTempRow}>
                            <Text style={[styles.heroTemp, TABULAR_NUMS, largeMode && { fontSize: 44 }]}>
                              {sensor.temperature.toFixed(1)}
                            </Text>
                            <Text style={styles.heroTempUnit}>°C</Text>
                          </View>
                        ) : (
                          <View style={{ marginTop: 10, marginBottom: 4, gap: 6 }}>
                            <SkeletonBox width={118} height={36} borderRadius={12} color="rgba(255,255,255,0.22)" />
                          </View>
                        )}
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('Kiểm tra và kết nối lại ESP32', 'Check and reconnect ESP32')}
                          onPress={() => connect()}
                          style={({ pressed }) => [styles.livePill, state && styles.livePillOn, webCursor, pressed && styles.pressed]}
                        >
                          {connecting ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <PulseStatusDot color={state ? '#4ADE80' : '#FDE047'} active={Boolean(state || connected)} size={7} />
                          )}
                          <Text style={[styles.livePillText, { fontSize: sz(12) }]}>
                            {connecting ? t('Đang nối…', 'Connecting') : state ? t('Trực tuyến', 'Live') : connected ? t('Đang chờ', 'Waiting') : t('Kết nối lại', 'Reconnect')}
                          </Text>
                        </Pressable>
                        <Text style={[styles.heroUpdatedText, TABULAR_NUMS, { fontSize: sz(11.5) }]}>
                          {lastUpdatedAt ? `${t('Cập nhật', 'Updated')} ${lastUpdatedAt.slice(0, 5)}` : connecting ? t('Đang tìm thiết bị…', 'Searching…') : t('Chưa có tín hiệu', 'Awaiting telemetry')}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.heroMetricsRow}>
                      <View style={styles.heroMetricItem}>
                        <Ionicons name="water-outline" size={16} color="#BAE6FD" />
                        {typeof sensor.humidity === 'number' ? (
                          <Text style={[styles.heroMetricText, TABULAR_NUMS, { fontSize: sz(12.5) }]}>{t('Độ ẩm', 'Humidity')} {sensor.humidity}%</Text>
                        ) : (
                          <SkeletonBox width={68} height={14} borderRadius={6} color="rgba(255,255,255,0.25)" />
                        )}
                      </View>
                      <View style={styles.heroMetricDivider} />
                      <View style={styles.heroMetricItem}>
                        <Ionicons name="sunny-outline" size={16} color="#FDE68A" />
                        {typeof sensor.light === 'number' ? (
                          <Text style={[styles.heroMetricText, { fontSize: sz(12.5) }]}>{lightFeeling}</Text>
                        ) : (
                          <SkeletonBox width={54} height={14} borderRadius={6} color="rgba(255,255,255,0.25)" />
                        )}
                      </View>
                      <View style={styles.heroMetricDivider} />
                      <View style={styles.heroMetricItem}>
                        <Ionicons name="walk-outline" size={16} color="#E0F2FE" />
                        {state ? (
                          <Text style={[styles.heroMetricText, { fontSize: sz(12.5) }]}>
                            {sensor.motion ? t('Có người', 'Motion') : t('Yên tĩnh', 'Quiet')}
                          </Text>
                        ) : (
                          <SkeletonBox width={54} height={14} borderRadius={6} color="rgba(255,255,255,0.25)" />
                        )}
                      </View>
                    </View>
                  </View>

                  <Section
                    title={t('ĐIỀU KHIỂN GIỌNG NÓI', 'VOICE CONTROL')}
                    caption={t('Nói tiếng Việt / Anh hoặc chạm mẫu', 'Speak VI / EN or tap sample')}
                    largeMode={largeMode}
                    theme={th}
                  >
                    <VoiceControl
                      token={authToken}
                      apiBaseUrl={DEFAULT_API}
                      lang={lang}
                      isDark={darkMode}
                      largeMode={largeMode}
                      onCommandExecuted={handleVoiceCommandExecuted}
                      onBotExchange={handleVoiceBotExchange}
                    />
                  </Section>

                  <Section title={t('CHẾ ĐỘ NHANH', 'QUICK SCENES')} caption={t('Chạm để bật', 'Tap to apply')} largeMode={largeMode} theme={th}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sceneScroll}>
                      {Object.entries(scenes).map(([name, info]) => {
                        const selected = selectedScene === name
                        return (
                          <Pressable
                            key={name}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            onPress={() => applyScene(name)}
                            style={({ pressed, hovered }) => [
                              styles.scenePillCard,
                              { backgroundColor: th.card, borderColor: th.border },
                              cardElevation(th),
                              hovered && !selected && { backgroundColor: th.hoverCard },
                              selected && { borderColor: info.color, borderWidth: 1.8, backgroundColor: th.dark ? th.pillBg : info.bg },
                              webCursor,
                              pressed && styles.pressed,
                            ]}
                          >
                            <View style={[styles.sceneCircle, { backgroundColor: selected ? info.color : th.dark ? th.cardAlt : info.bg }]}>
                              <Ionicons name={info.icon} size={19} color={selected ? '#fff' : info.color} />
                            </View>
                            <View>
                              <Text style={[styles.scenePillName, { fontSize: sz(14), color: th.text }]}>{lang === 'en' ? info.en : name}</Text>
                              <Text style={[styles.scenePillHint, { fontSize: sz(12), color: th.muted }]}>{lang === 'en' ? info.hintEn : info.hint}</Text>
                            </View>
                          </Pressable>
                        )
                      })}
                    </ScrollView>
                  </Section>

                  <Section title={t('ĐIỀU KHIỂN NHANH', 'QUICK CONTROLS')} caption={t('Bấm vào ô để bật hoặc tắt', 'Tap to toggle')} largeMode={largeMode} theme={th}>
                    <View style={styles.roomChips}>
                      {rooms.map((room) => {
                        const active = selectedRoom === room.id
                        return (
                          <Pressable
                            key={room.id}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                            onPress={() => setSelectedRoom(room.id)}
                            style={({ pressed, hovered }) => [
                              styles.roomChip,
                              { backgroundColor: th.card, borderColor: th.border },
                              hovered && !active && { backgroundColor: th.hoverCard },
                              active && { backgroundColor: th.primary, borderColor: th.primary },
                              webCursor,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text style={[styles.roomChipText, { fontSize: sz(12.5), color: th.muted }, active && { color: '#FFFFFF' }]}>
                              {lang === 'en' ? room.en : room.label}
                            </Text>
                          </Pressable>
                        )
                      })}
                    </View>

                    <View style={styles.quickGrid}>
                      {quickDevices.map((d) => (
                        <Pressable
                          key={d.id}
                          accessibilityRole="button"
                          accessibilityLabel={`${d.title}: ${d.subtitle}`}
                          accessibilityState={{ checked: d.active }}
                          onPress={d.onToggle}
                          style={({ pressed, hovered }) => [
                            styles.quickTile,
                            { backgroundColor: th.card, borderColor: th.border },
                            cardElevation(th),
                            hovered && !d.active && { backgroundColor: th.hoverCard },
                            d.active && { backgroundColor: d.activeBg, borderColor: d.activeBorder },
                            webCursor,
                            pressed && styles.pressed,
                          ]}
                        >
                          <View style={styles.quickTileTop}>
                            <View style={[styles.quickTileIcon, { backgroundColor: th.track }, d.active && { backgroundColor: d.accent }]}>{d.icon}</View>
                            <View style={[styles.stateWordPill, { backgroundColor: th.track }, d.active && { backgroundColor: d.accent }]}>
                              <Text style={[styles.stateWordText, { color: th.muted }, d.active && { color: '#fff' }]}>
                                {d.active ? t('Đang bật', 'On') : t('Đang tắt', 'Off')}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.quickTileTitle, { fontSize: sz(15), color: th.text }]}>{d.title}</Text>
                          <Text style={[styles.quickTileSub, { fontSize: sz(12), color: th.muted }]} numberOfLines={1}>{d.subtitle}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </Section>

                  <Section title={t('BIỂU ĐỒ THEO DÕI', 'SENSOR TRENDS')} caption={`${history.length} ${t('lần đo gần nhất', 'samples')}`} largeMode={largeMode} theme={th}>
                    <SensorChart history={history} loading={historyLoading} metric={chartMetric} onChangeMetric={setChartMetric} largeMode={largeMode} theme={th} t={t} />
                  </Section>

                  <EnergySection
                    key={energySyncKey}
                    token={authToken}
                    apiBaseUrl={DEFAULT_API}
                    latestState={state}
                    lang={lang}
                    isDark={darkMode}
                    largeMode={largeMode}
                  />
                </FadeSlideIn>
              )}

              {/* TAB: DEVICES */}
              {activeTab === 'devices' && (
                <FadeSlideIn triggerKey="tab-devices">
                  <Section title={t('NÚT BẤM NHANH', 'QUICK ACTIONS')} caption={t('Điều khiển tất cả', 'All devices')} largeMode={largeMode} theme={th}>
                    <View style={styles.quickActionRow}>
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed, hovered }) => [styles.quickActionBtn, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th), hovered && { backgroundColor: th.hoverCard }, webCursor, pressed && styles.pressed]}
                        onPress={() => applyScene('Tắt tất cả')}
                      >
                        <Ionicons name="power" size={16} color={th.dangerText} />
                        <Text style={[styles.quickActionText, { color: th.dangerText, fontSize: sz(12.5) }]}>{t('Tắt hết', 'All Off')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed, hovered }) => [
                          styles.quickActionBtn,
                          { backgroundColor: th.card, borderColor: th.border },
                          cardElevation(th),
                          hovered && !state?.armed && { backgroundColor: th.hoverCard },
                          state?.armed && { backgroundColor: th.primary, borderColor: th.primary },
                          webCursor,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => publish('arm', state?.armed ? 'OFF' : 'ON')}
                      >
                        <Ionicons name="shield-checkmark-outline" size={16} color={state?.armed ? '#fff' : th.primaryText} />
                        <Text style={[styles.quickActionText, { fontSize: sz(12.5), color: th.primaryText }, state?.armed && { color: '#FFFFFF' }]}>
                          {state?.armed ? t('Tắt bảo vệ', 'Disarm') : t('Bật bảo vệ', 'Arm')}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed, hovered }) => [
                          styles.quickActionBtn,
                          { backgroundColor: th.card, borderColor: th.border },
                          cardElevation(th),
                          hovered && !state?.alarm && { backgroundColor: th.hoverCard },
                          state?.alarm && { backgroundColor: th.dangerBg, borderColor: th.dangerBorder },
                          webCursor,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => publish('alarm', state?.alarm ? 'OFF' : 'TEST')}
                      >
                        <Ionicons name={state?.alarm ? 'volume-mute' : 'volume-high-outline'} size={16} color={state?.alarm ? th.dangerText : th.primaryText} />
                        <Text style={[styles.quickActionText, { fontSize: sz(12.5), color: th.primaryText }, state?.alarm && { color: th.dangerText }]}>
                          {state?.alarm ? t('Tắt còi', 'Mute') : t('Thử còi', 'Test')}
                        </Text>
                      </Pressable>
                    </View>
                  </Section>

                  <Section title={t('TỪNG THIẾT BỊ', 'DEVICES')} caption={t('Chọn chế độ bạn muốn', 'Select mode')} largeMode={largeMode} theme={th}>
                    <Device
                      theme={th}
                      modes={modes}
                      t={t}
                      icon={<Ionicons name={state?.lamp ? 'bulb' : 'bulb-outline'} size={22} color={state?.lamp ? '#fff' : th.iconIdle} />}
                      accent="#D97706"
                      title={t('Đèn chính', 'Main Light')}
                      largeMode={largeMode}
                      active={state?.lamp}
                      activeCommand={state?.lampMode}
                      value={state ? `${state.lamp ? t('Đèn đang sáng', 'Light On') : t('Đèn đang tắt', 'Light Off')} (${modes[state.lampMode] || modes.AUTO})` : t('Đang chờ thiết bị kết nối', 'Waiting for device')}
                      onCommand={(v) => publish('lamp', v)}
                      commands={['AUTO', 'ON', 'OFF']}
                    />
                    <Device
                      theme={th}
                      modes={modes}
                      t={t}
                      icon={
                        <SpinningIcon active={Boolean(state?.fan)}>
                          <MaterialCommunityIcons name={state?.fan ? 'fan' : 'fan-off'} size={22} color={state?.fan ? '#fff' : th.iconIdle} />
                        </SpinningIcon>
                      }
                      accent="#0284C7"
                      title={t('Quạt gió', 'Smart Fan')}
                      largeMode={largeMode}
                      active={state?.fan}
                      activeCommand={state?.fanMode}
                      value={state ? `${state.fan ? t('Quạt đang quay', 'Fan Running') : t('Quạt đang tắt', 'Fan Off')} (≥ ${state.fanTemp ?? fanTempCfg}°C)` : t('Đang chờ thiết bị kết nối', 'Waiting for device')}
                      onCommand={(v) => publish('fan', v)}
                      commands={['AUTO', 'ON', 'OFF']}
                    />
                    <Device
                      theme={th}
                      modes={modes}
                      t={t}
                      icon={<MaterialCommunityIcons name={state?.door ? 'door-open' : 'door-closed'} size={22} color={state?.door ? '#fff' : th.iconIdle} />}
                      accent="#0369A1"
                      title={t('Cửa chính', 'Main Door')}
                      largeMode={largeMode}
                      active={state?.door}
                      activeCommand={state ? (state.door ? 'OPEN' : 'CLOSE') : undefined}
                      value={state ? `${state.door ? t('Cửa đang mở', 'Door Open') : t('Cửa đã đóng', 'Door Closed')} · ${state.autoClose === false ? t('Giữ nguyên', 'Manual') : t('Tự đóng sau 5s', 'Auto close 5s')}` : t('Đang chờ thiết bị kết nối', 'Waiting for device')}
                      onCommand={(v) => publish('door', v)}
                      commands={['OPEN', 'CLOSE']}
                      labels={{ OPEN: t('Mở cửa', 'Open'), CLOSE: t('Đóng cửa', 'Close') }}
                    />
                    <Device
                      theme={th}
                      modes={modes}
                      t={t}
                      icon={<Ionicons name={state?.armed ? 'shield-checkmark' : 'shield-outline'} size={22} color={state?.armed ? '#fff' : th.iconIdle} />}
                      accent="#0369A1"
                      title={t('Bảo vệ an toàn', 'Security System')}
                      largeMode={largeMode}
                      active={state?.armed}
                      activeCommand={state?.armMode}
                      value={
                        state
                          ? `${state.armed ? t('Đang trông nhà', 'Armed') : t('Đã tắt bảo vệ', 'Disarmed')} · ${
                              state.armMode === 'AUTO' ? t('Theo công tắc', 'Hardware switch') : modes[state.armMode] || modes.AUTO
                            }`
                          : t('Đang chờ thiết bị kết nối', 'Waiting for device')
                      }
                      onCommand={(v) => publish('arm', v)}
                      commands={['AUTO', 'ON', 'OFF']}
                      labels={{ AUTO: t('Công tắc', 'Switch'), ON: t('Bật', 'Arm'), OFF: t('Tắt', 'Off') }}
                    />
                  </Section>
                </FadeSlideIn>
              )}

              {/* TAB: AUTOMATION */}
              {activeTab === 'automation' && (
                <FadeSlideIn triggerKey="tab-automation">
                  {!isOwner && (
                    <View style={[styles.memberNotice, { backgroundColor: th.pillBg, borderColor: th.border }]}>
                      <Ionicons name="lock-closed-outline" size={16} color={th.primaryText} />
                      <Text style={[styles.memberNoticeText, { fontSize: sz(12.5), color: th.text }]}>
                        {t('Tài khoản Thành viên chỉ xem cấu hình. Chỉ Chủ nhà mới được thay đổi ngưỡng tự động.', 'Member role: only the Owner can update automation thresholds.')}
                      </Text>
                    </View>
                  )}
                  <Section title={t('CÀI ĐẶT TỰ ĐỘNG', 'AUTO THRESHOLDS')} caption={t('Tăng giảm dễ dàng', 'Adjust values')} largeMode={largeMode} theme={th}>
                    <View style={[styles.configCard, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
                      <ThresholdStepper
                        theme={th}
                        icon="thermometer-outline"
                        label={t('Nhiệt độ tự bật quạt', 'Fan auto-on temp')}
                        valueText={`${fanTempCfg}°C`}
                        hint={`${t('Quạt tự tắt khi dưới', 'Auto-off below')} ${fanTempCfg - 2}°C`}
                        largeMode={largeMode}
                        onMinus={() => setFanTempCfg((v) => Math.max(22, v - 1))}
                        onPlus={() => setFanTempCfg((v) => Math.min(40, v + 1))}
                      />
                      <ThresholdStepper
                        theme={th}
                        icon="sunny-outline"
                        label={t('Mức tối tự bật đèn', 'Light darkness threshold')}
                        valueText={`${lampLuxCfg}`}
                        hint={t('Số càng lớn thì càng tối mới bật đèn', 'Higher value means darker to turn on')}
                        largeMode={largeMode}
                        onMinus={() => setLampLuxCfg((v) => Math.max(1000, v - 100))}
                        onPlus={() => setLampLuxCfg((v) => Math.min(3500, v + 100))}
                      />
                      <View style={styles.configSwitchRow}>
                        <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
                          <Ionicons name="timer-outline" size={18} color={th.primaryText} />
                        </View>
                        <View style={{ flex: 1, marginRight: 12 }}>
                          <Text style={[styles.automationTitle, { fontSize: sz(14), color: th.text }]}>{t('Tự đóng cửa sau 5 giây', 'Auto-close door after 5s')}</Text>
                          <Text style={[styles.automationDetail, { fontSize: sz(12), color: th.muted }]}>{t('Tránh quên đóng cửa khi ra vào', 'Prevents leaving the door open')}</Text>
                        </View>
                        <AnimatedToggle
                          value={autoCloseCfg}
                          onToggle={() => setAutoCloseCfg((v) => !v)}
                          theme={th}
                          label={t('Tự đóng cửa sau 5 giây', 'Auto-close door after 5s')}
                        />
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.applyCfgBtn, { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
                        onPress={sendConfig}
                      >
                        <Ionicons name="checkmark-done-outline" size={18} color="#fff" />
                        <Text style={[styles.applyCfgText, { fontSize: sz(14) }]}>{t('Lưu cài đặt này', 'Save to ESP32')}</Text>
                      </Pressable>
                    </View>
                  </Section>

                  <Section title={t('THÓI QUEN HÀNG NGÀY', 'SMART RULES')} caption={t('Gạt để bật hoặc tắt', 'Toggle rules')} largeMode={largeMode} theme={th}>
                    <View style={[styles.automation, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
                      <RuleRow
                        theme={th}
                        t={t}
                        icon="snow-outline"
                        title={t('Tự bật quạt khi trời nóng', 'Auto-cool on heat')}
                        detail={t('Khi phòng nóng từ 33°C trở lên', 'When room temp reaches 33°C')}
                        largeMode={largeMode}
                        enabled={rules.autoCool}
                        onToggle={() => setRules((r) => ({ ...r, autoCool: !r.autoCool }))}
                      />
                      <RuleRow
                        theme={th}
                        t={t}
                        icon="shield-outline"
                        title={t('Báo ngay khi có người lạ', 'Intrusion alert')}
                        detail={t('Hiện thông báo khi còi báo động kêu', 'Notify when alarm triggers')}
                        largeMode={largeMode}
                        enabled={rules.intrusionAlert}
                        onToggle={() => setRules((r) => ({ ...r, intrusionAlert: !r.intrusionAlert }))}
                      />
                      <RuleRow
                        theme={th}
                        t={t}
                        icon="sunny-outline"
                        title={t('Buổi sáng (07:00)', 'Morning (07:00)')}
                        detail={t('Đèn và quạt tự động theo thời tiết', 'Auto light & fan')}
                        largeMode={largeMode}
                        enabled={rules.morning}
                        onToggle={() => setRules((r) => ({ ...r, morning: !r.morning }))}
                        onTest={() => applyScene('Ở nhà')}
                      />
                      <RuleRow
                        theme={th}
                        t={t}
                        icon="moon-outline"
                        title={t('Đi ngủ (22:30)', 'Bedtime (22:30)')}
                        detail={t('Tắt quạt, khóa cửa và bật bảo vệ', 'Fan off, close door & arm')}
                        largeMode={largeMode}
                        enabled={rules.night}
                        onToggle={() => setRules((r) => ({ ...r, night: !r.night }))}
                        onTest={() => applyScene('Ra ngoài')}
                      />
                    </View>
                  </Section>
                </FadeSlideIn>
              )}

              {/* TAB: SECURITY */}
              {activeTab === 'security' && (
                <FadeSlideIn triggerKey="tab-security">
                  {!isOwner && (
                    <View style={[styles.memberNotice, { backgroundColor: th.pillBg, borderColor: th.border }]}>
                      <Ionicons name="lock-closed-outline" size={16} color={th.primaryText} />
                      <Text style={[styles.memberNoticeText, { fontSize: sz(12.5), color: th.text }]}>
                        {t('Tài khoản Thành viên chỉ theo dõi cảnh báo. Chỉ Chủ nhà mới bật/tắt chế độ bảo vệ.', 'Member role: view alerts only. Only Owner can arm or disarm.')}
                      </Text>
                    </View>
                  )}
                  <View style={[styles.shieldCard, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th), state?.alarm && { backgroundColor: th.dangerBg, borderColor: th.dangerBorder }]}>
                    <View style={[styles.shieldRing, { backgroundColor: th.track }, state?.armed && { backgroundColor: th.pillBg }, state?.alarm && { backgroundColor: th.dangerBg }]}>
                      <Ionicons
                        name={state?.alarm ? 'warning' : state?.armed ? 'shield-checkmark' : 'shield-outline'}
                        size={38}
                        color={state?.alarm ? th.dangerText : state?.armed ? th.primaryText : th.iconIdle}
                      />
                    </View>
                    <Text style={[styles.shieldTitle, { fontSize: sz(18), color: th.text }, state?.alarm && { color: th.dangerText }]}>
                      {state?.alarm ? t('Đang có báo động!', 'Alarm Triggered!') : state?.armed ? t('Ngôi nhà đang được bảo vệ', 'Home is Armed') : t('Chế độ bảo vệ đang tắt', 'Security Disarmed')}
                    </Text>
                    <Text style={[styles.shieldSub, { fontSize: sz(12.5), color: th.muted }]}>
                      {state?.armMode ? `${t('Kiểu', 'Mode')}: ${state.armMode === 'AUTO' ? t('Theo công tắc', 'Switch') : modes[state.armMode]}` : t('Đang chờ thiết bị', 'Waiting')} · {t('Đã báo', 'Alerts')} {alarmCount}
                    </Text>
                    <View style={styles.secActionRow}>
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.secActionBtn, { backgroundColor: th.track }, state?.armed && { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
                        onPress={() => publish('arm', state?.armed ? 'OFF' : 'ON')}
                      >
                        <Text style={[styles.secActionText, { fontSize: sz(12.5), color: th.pillText }, state?.armed && { color: '#fff' }]}>
                          {state?.armed ? t('Tắt bảo vệ', 'Disarm') : t('Bật bảo vệ', 'Arm')}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.secActionBtn, { backgroundColor: th.track }, webCursor, pressed && styles.pressed]}
                        onPress={() => publish('alarm', 'TEST')}
                      >
                        <Text style={[styles.secActionText, { fontSize: sz(12.5), color: th.pillText }]}>{t('Thử còi', 'Test Siren')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.secActionBtn, { backgroundColor: th.track }, state?.alarm && { backgroundColor: th.dangerBg }, webCursor, pressed && styles.pressed]}
                        onPress={() => publish('alarm', 'OFF')}
                      >
                        <Text style={[styles.secActionText, { fontSize: sz(12.5), color: state?.alarm ? th.dangerText : th.pillText }]}>{t('Tắt còi', 'Mute')}</Text>
                      </Pressable>
                    </View>
                  </View>

                  <Section title={t('LỊCH SỬ HOẠT ĐỘNG', 'ACTIVITY LOG')} caption={logs.length ? `${logs.length}` : ''} largeMode={largeMode} theme={th}>
                    <View style={[styles.security, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
                      {logs.length > 0 && (
                        <View style={styles.logHeader}>
                          <Text style={[styles.logHeaderTitle, { color: th.muted }]}>{t('GẦN ĐÂY', 'RECENT')}</Text>
                          <Pressable hitSlop={HIT_SLOP_8} style={webCursor} onPress={() => setLogs([])}>
                            <Text style={[styles.clearLogsText, { color: th.primaryText }]}>{t('Xóa bớt', 'Clear')}</Text>
                          </Pressable>
                        </View>
                      )}
                      {logs.length ? (
                        logs.map((item, index) => (
                          <View style={[styles.log, { borderTopColor: th.borderSoft }]} key={`${item.time}-${index}`}>
                            <View
                              style={[
                                styles.logDot,
                                item.kind === 'alert' && { backgroundColor: '#DC2626' },
                                item.kind === 'ok' && { backgroundColor: th.liveGreen },
                                item.kind === 'cmd' && { backgroundColor: th.primaryText },
                              ]}
                            />
                            <Text style={[styles.logText, { fontSize: sz(12.5), color: th.text }]}>{item.message}</Text>
                            <Text style={[styles.logTime, TABULAR_NUMS, { fontSize: sz(12), color: th.muted }]}>{item.time}</Text>
                          </View>
                        ))
                      ) : (
                        <Text style={[styles.empty, { fontSize: sz(12.5), color: th.muted }]}>{t('Mọi thao tác bật tắt và cảnh báo sẽ hiện tại đây.', 'Device actions and alerts will appear here.')}</Text>
                      )}
                    </View>
                  </Section>
                </FadeSlideIn>
              )}

              {/* TAB: PROFILE */}
              {activeTab === 'profile' && (
                <FadeSlideIn triggerKey="tab-profile">
                  <ProfileView
                    theme={th}
                    t={t}
                    user={user}
                    profile={profile}
                    paired={paired}
                    family={family}
                    familyLoading={familyLoading}
                    isOwner={isOwner}
                    connected={connected}
                    largeMode={largeMode}
                    onSaveProfile={saveProfile}
                    onRefreshFamily={refreshFamily}
                    onToggleRole={toggleMemberRole}
                    onRemoveMember={removeFamilyMember}
                    onOpenSettings={openSettings}
                    onLogout={logout}
                  />
                </FadeSlideIn>
              )}
            </ScrollView>

            {/* Bottom Tab Bar */}
            <View style={[styles.tabBar, { backgroundColor: th.card, borderTopColor: th.border }]}>
              {[
                ['home', 'home', 'home-outline', t('Trang chủ', 'Home')],
                ['devices', 'grid', 'grid-outline', t('Thiết bị', 'Devices')],
                ['automation', 'flash', 'flash-outline', t('Tự động', 'Auto')],
                ['security', 'shield-checkmark', 'shield-outline', t('An toàn', 'Safety')],
                ['profile', 'person', 'person-outline', t('Tài khoản', 'Profile')],
              ].map(([key, iconOn, iconOff, label]) => {
                const isActive = activeTab === key
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="tab"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: isActive }}
                    onPress={() => setActiveTab(key)}
                    style={({ pressed, hovered }) => [styles.tab, webCursor, hovered && !isActive && { opacity: 0.85 }, pressed && styles.pressed]}
                  >
                    <View style={[styles.tabPill, isActive && { backgroundColor: th.pillBg }]}>
                      <Ionicons name={isActive ? iconOn : iconOff} size={20} color={isActive ? th.primaryText : th.iconIdle} />
                    </View>
                    <Text style={[styles.tabLabel, { color: th.muted }, largeMode && { fontSize: 12 }, isActive && { color: th.primaryText, fontWeight: '800' }]} numberOfLines={1}>
                      {label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </>
        )}

        {!showSettings && !showDoorModal && !showChat && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Mở hộp thoại chat gia đình và trợ lý', 'Open assistant and family chat')}
            onPress={() => {
              setShowChat(true)
              if (!familyChat.length) loadChat()
            }}
            style={({ pressed, hovered }) => [
              chatStyles.fab,
              { backgroundColor: th.primary },
              cardElevation(th),
              hovered && { backgroundColor: '#0284C7' },
              webCursor,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="chatbubble-ellipses" size={23} color="#FFFFFF" />
            {unreadChat > 0 && (
              <View style={chatStyles.fabBadge}>
                <Text style={chatStyles.fabBadgeText}>{unreadChat > 9 ? '9+' : unreadChat}</Text>
              </View>
            )}
          </Pressable>
        )}

        {showChat && (
          <ChatModal
            theme={th}
            t={t}
            sz={sz}
            lang={lang}
            largeMode={largeMode}
            user={user}
            chatTab={chatTab}
            botMessages={botMessages}
            familyChat={familyChat}
            loading={chatLoading}
            busy={chatBusy}
            onChangeTab={setChatTab}
            onSend={sendChatMessage}
            onClose={() => setShowChat(false)}
          />
        )}

        {showDoorModal && (
          <DoorPinModal
            theme={th}
            t={t}
            sz={sz}
            pin={doorPinInput}
            busy={doorPinBusy}
            error={doorPinErr}
            onChangePin={setDoorPinInput}
            onSubmit={submitDoorPin}
            onClose={() => setShowDoorModal(false)}
          />
        )}
      </SafeAreaView>
    </AppShell>
  )
}

function SettingsView({
  theme: th,
  darkMode,
  largeMode,
  lang,
  t,
  sz,
  url,
  topic,
  connected,
  connecting,
  hasState,
  isOwner,
  family,
  initialSection,
  onChangeUrl,
  onChangeTopic,
  onReconnect,
  onToggleDark,
  onToggleLarge,
  onChangeLang,
  onChangePassword,
  onChangeDoorPin,
  onAddMember,
  onRotateCode,
  onLogout,
  onClose,
}) {
  const [openPass, setOpenPass] = useState(initialSection === 'password')
  const [openDoorPin, setOpenDoorPin] = useState(false)
  const [openAddMember, setOpenAddMember] = useState(initialSection === 'family')
  const [openConn, setOpenConn] = useState(initialSection === 'connection')

  const [curPass, setCurPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [passMsg, setPassMsg] = useState('')
  const [passErr, setPassErr] = useState('')
  const [passBusy, setPassBusy] = useState(false)

  const [curPin, setCurPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [pinMsg, setPinMsg] = useState('')
  const [pinErr, setPinErr] = useState('')
  const [pinBusy, setPinBusy] = useState(false)

  const submitDoorPinChange = async () => {
    setPinErr('')
    setPinMsg('')
    setPinBusy(true)
    try {
      await onChangeDoorPin(curPin, newPin)
      setCurPin('')
      setNewPin('')
      setPinMsg(t('Đã cập nhật mật khẩu mở cửa.', 'Door PIN updated.'))
    } catch (e) {
      setPinErr(e.message)
    } finally {
      setPinBusy(false)
    }
  }

  const [memberName, setMemberName] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberPass, setMemberPass] = useState('')
  const [memberRole, setMemberRole] = useState('Thành viên')
  const [familyMsg, setFamilyMsg] = useState('')
  const [familyErr, setFamilyErr] = useState('')
  const [familyBusy, setFamilyBusy] = useState(false)

  const submitPassword = async () => {
    setPassErr('')
    setPassMsg('')
    if (newPass.length < 6) {
      setPassErr(t('Mật khẩu mới phải từ 6 ký tự trở lên.', 'New password must be at least 6 characters.'))
      return
    }
    if (newPass !== confirmPass) {
      setPassErr(t('Mật khẩu mới nhập lại chưa khớp.', 'Passwords do not match.'))
      return
    }
    setPassBusy(true)
    try {
      await onChangePassword(curPass, newPass)
      setCurPass('')
      setNewPass('')
      setConfirmPass('')
      setPassMsg(t('Đổi mật khẩu thành công.', 'Password changed successfully.'))
    } catch (e) {
      setPassErr(e.message)
    } finally {
      setPassBusy(false)
    }
  }

  const submitAddMember = async () => {
    setFamilyErr('')
    setFamilyMsg('')
    setFamilyBusy(true)
    try {
      await onAddMember({ name: memberName, memberEmail, password: memberPass, role: memberRole })
      setMemberName('')
      setMemberEmail('')
      setMemberPass('')
      setMemberRole('Thành viên')
      setFamilyMsg(t('Đã thêm thành viên mới vào ngôi nhà.', 'Member added to your home.'))
    } catch (e) {
      setFamilyErr(e.message)
    } finally {
      setFamilyBusy(false)
    }
  }

  return (
    <FadeSlideIn y={12} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={settingsStyles.page} showsVerticalScrollIndicator={false}>
      <View style={settingsStyles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Quay lại', 'Back')}
          hitSlop={HIT_SLOP_8}
          style={({ pressed, hovered }) => [
            settingsStyles.backBtn,
            { backgroundColor: th.card, borderColor: th.border },
            hovered && { backgroundColor: th.hoverCard },
            webCursor,
            pressed && styles.pressed,
          ]}
          onPress={onClose}
        >
          <Ionicons name="arrow-back" size={20} color={th.text} />
        </Pressable>
        <Text style={[settingsStyles.topTitle, { color: th.text, fontSize: sz(19) }]}>{t('Cài đặt', 'Settings')}</Text>
        <View style={{ width: 44 }} />
      </View>

      {/* Appearance & Language */}
      <Section title={t('GIAO DIỆN & NGÔN NGỮ', 'APPEARANCE & LANGUAGE')} largeMode={largeMode} theme={th}>
        <View style={[settingsStyles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
          <Text style={[settingsStyles.itemTitle, { color: th.text, fontSize: sz(14) }]}>{t('Màu giao diện (Sáng / Tối)', 'Theme (Light / Dark)')}</Text>
          <View style={[settingsStyles.segmentTrack, { backgroundColor: th.track }]}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: !darkMode }}
              style={({ pressed }) => [settingsStyles.segmentBtn, !darkMode && { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
              onPress={() => darkMode && onToggleDark()}
            >
              <Ionicons name="sunny" size={16} color={!darkMode ? '#fff' : th.muted} />
              <Text style={[settingsStyles.segmentText, { color: !darkMode ? '#fff' : th.muted, fontSize: sz(13) }]}>{t('Sáng (Trắng)', 'Light')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: darkMode }}
              style={({ pressed }) => [settingsStyles.segmentBtn, darkMode && { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
              onPress={() => !darkMode && onToggleDark()}
            >
              <Ionicons name="moon" size={16} color={darkMode ? '#fff' : th.muted} />
              <Text style={[settingsStyles.segmentText, { color: darkMode ? '#fff' : th.muted, fontSize: sz(13) }]}>{t('Tối (Đen)', 'Dark')}</Text>
            </Pressable>
          </View>

          <Text style={[settingsStyles.itemTitle, { color: th.text, fontSize: sz(14), marginTop: 14 }]}>{t('Ngôn ngữ hiển thị', 'Language')}</Text>
          <View style={[settingsStyles.segmentTrack, { backgroundColor: th.track }]}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: lang === 'vi' }}
              style={({ pressed }) => [settingsStyles.segmentBtn, lang === 'vi' && { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
              onPress={() => onChangeLang('vi')}
            >
              <Text style={[settingsStyles.segmentText, { color: lang === 'vi' ? '#fff' : th.muted, fontSize: sz(13) }]}>Tiếng Việt</Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: lang === 'en' }}
              style={({ pressed }) => [settingsStyles.segmentBtn, lang === 'en' && { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
              onPress={() => onChangeLang('en')}
            >
              <Text style={[settingsStyles.segmentText, { color: lang === 'en' ? '#fff' : th.muted, fontSize: sz(13) }]}>English</Text>
            </Pressable>
          </View>

          <View style={[settingsStyles.switchRow, { borderTopColor: th.borderSoft }]}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={[settingsStyles.itemTitle, { color: th.text, fontSize: sz(14) }]}>{t('Chế độ Chữ lớn (Aa)', 'Large Text Mode (Aa)')}</Text>
              <Text style={[settingsStyles.itemSub, { color: th.muted, fontSize: sz(12) }]}>{t('Chữ to rõ hơn cho người lớn tuổi', 'Larger, easier-to-read text')}</Text>
            </View>
            <AnimatedToggle
              value={largeMode}
              onToggle={onToggleLarge}
              theme={th}
              label={t('Chế độ Chữ lớn', 'Large Text Mode')}
            />
          </View>
        </View>
      </Section>

      {/* Family & Add Member */}
      <Section title={t('GIA ĐÌNH & THÀNH VIÊN', 'FAMILY & MEMBERS')} largeMode={largeMode} theme={th}>
        <View style={[settingsStyles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
          {isOwner ? (
            <>
              <View style={[settingsStyles.codeRow, { backgroundColor: th.pillBg, borderColor: th.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[settingsStyles.codeLabel, { color: th.pillText }]}>{t('MÃ GHÉP NỐI GIA ĐÌNH', 'FAMILY PAIRING CODE')}</Text>
                  <Text style={[settingsStyles.codeVal, TABULAR_NUMS, { color: th.text, fontSize: sz(17) }]}>{family?.pairingCode || 'HOME-2911'}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={HIT_SLOP_8}
                  style={({ pressed }) => [settingsStyles.smallBtn, { backgroundColor: th.card, borderColor: th.border }, webCursor, pressed && styles.pressed]}
                  onPress={() => onRotateCode().catch((e) => setFamilyErr(e.message))}
                >
                  <Ionicons name="refresh" size={15} color={th.primaryText} />
                  <Text style={[settingsStyles.smallBtnText, { color: th.primaryText }]}>{t('Đổi mã', 'Rotate')}</Text>
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: openAddMember }}
                style={({ pressed }) => [settingsStyles.accordionHead, webCursor, pressed && styles.pressed]}
                onPress={() => setOpenAddMember((v) => !v)}
              >
                <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
                  <Ionicons name="person-add-outline" size={18} color={th.primaryText} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[settingsStyles.itemTitle, { color: th.text, fontSize: sz(14) }]}>{t('Thêm thành viên mới', 'Add Family Member')}</Text>
                  <Text style={[settingsStyles.itemSub, { color: th.muted, fontSize: sz(12) }]}>{t('Tạo tài khoản và cấp quyền cho người thân', 'Create account & assign role')}</Text>
                </View>
                <Ionicons name={openAddMember ? 'chevron-up' : 'chevron-down'} size={18} color={th.muted} />
              </Pressable>

              {openAddMember && (
                <View style={[settingsStyles.accordionBody, { borderTopColor: th.borderSoft }]}>
                  <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Tên thành viên', 'Name')}</Text>
                  <TextInput value={memberName} onChangeText={setMemberName} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} placeholder={t('Ví dụ: Mẹ, Bố...', 'e.g. Mom, Dad...')} />

                  <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>Email</Text>
                  <TextInput value={memberEmail} onChangeText={setMemberEmail} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} placeholder="nguoinha@homehub.vn" autoCapitalize="none" keyboardType="email-address" />

                  <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Mật khẩu ban đầu', 'Initial password')}</Text>
                  <TextInput value={memberPass} onChangeText={setMemberPass} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} placeholder={t('Từ 6 ký tự trở lên', 'Min 6 characters')} secureTextEntry />

                  <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Phân quyền', 'Role')}</Text>
                  <View style={profileStyles.rolePickerRow}>
                    {['Thành viên', 'Chủ nhà'].map((r) => (
                      <Pressable
                        key={r}
                        onPress={() => setMemberRole(r)}
                        style={[profileStyles.rolePickBtn, { backgroundColor: th.cardAlt, borderColor: th.border }, memberRole === r && { backgroundColor: th.primary, borderColor: th.primary }]}
                      >
                        <Text style={[profileStyles.rolePickText, { color: th.text }, memberRole === r && { color: '#FFFFFF', fontWeight: '800' }]}>{r}</Text>
                      </Pressable>
                    ))}
                  </View>

                  {!!familyErr && <Text style={[profileStyles.errText, { fontSize: sz(12.5) }]}>{familyErr}</Text>}
                  {!!familyMsg && <Text style={[profileStyles.infoText, { fontSize: sz(12.5), color: th.primary }]}>{familyMsg}</Text>}

                  <Pressable style={({ pressed }) => [profileStyles.primaryBtn, { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]} disabled={familyBusy} onPress={submitAddMember}>
                    {familyBusy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="person-add-outline" size={17} color="#fff" />}
                    <Text style={[profileStyles.primaryBtnText, { fontSize: sz(14) }]}>{familyBusy ? t('Đang thêm…', 'Adding…') : t('Thêm thành viên vào nhà', 'Add Member')}</Text>
                  </Pressable>
                </View>
              )}
            </>
          ) : (
            <Text style={[settingsStyles.itemSub, { color: th.muted, fontSize: sz(13) }]}>
              {t('Chỉ Chủ nhà mới có quyền thêm thành viên hoặc đổi mã ghép nối.', 'Only the Owner can add members or rotate the pairing code.')}
            </Text>
          )}
        </View>
      </Section>

      {/* Password & Account Security (collapsed by default!) */}
      <Section title={t('BẢO MẬT & MẬT KHẨU', 'SECURITY & PASSWORD')} largeMode={largeMode} theme={th}>
        <View style={[settingsStyles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: openPass }}
            style={({ pressed }) => [settingsStyles.accordionHead, webCursor, pressed && styles.pressed]}
            onPress={() => setOpenPass((v) => !v)}
          >
            <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
              <Ionicons name="lock-closed-outline" size={18} color={th.primaryText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[settingsStyles.itemTitle, { color: th.text, fontSize: sz(14) }]}>{t('Đổi mật khẩu tài khoản', 'Change Password')}</Text>
              <Text style={[settingsStyles.itemSub, { color: th.muted, fontSize: sz(12) }]}>{t('Nhấn để mở form đổi mật khẩu an toàn', 'Tap to open password form')}</Text>
            </View>
            <Ionicons name={openPass ? 'chevron-up' : 'chevron-down'} size={18} color={th.muted} />
          </Pressable>

          {openPass && (
            <View style={[settingsStyles.accordionBody, { borderTopColor: th.borderSoft }]}>
              <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Mật khẩu hiện tại', 'Current password')}</Text>
              <TextInput value={curPass} onChangeText={setCurPass} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} secureTextEntry placeholder="••••••" />

              <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Mật khẩu mới', 'New password')}</Text>
              <TextInput value={newPass} onChangeText={setNewPass} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} secureTextEntry placeholder={t('Từ 6 ký tự trở lên', 'Min 6 characters')} />

              <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Nhập lại mật khẩu mới', 'Confirm new password')}</Text>
              <TextInput value={confirmPass} onChangeText={setConfirmPass} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} secureTextEntry placeholder="••••••" />

              {!!passErr && <Text style={[profileStyles.errText, { fontSize: sz(12.5), color: th.dangerText }]}>{passErr}</Text>}
              {!!passMsg && <Text style={[profileStyles.infoText, { fontSize: sz(12.5), color: th.primaryText }]}>{passMsg}</Text>}

              <Pressable style={({ pressed }) => [profileStyles.primaryBtn, { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]} disabled={passBusy} onPress={submitPassword}>
                {passBusy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="key-outline" size={17} color="#fff" />}
                <Text style={[profileStyles.primaryBtnText, { fontSize: sz(14) }]}>{passBusy ? t('Đang cập nhật…', 'Updating…') : t('Cập nhật mật khẩu', 'Update Password')}</Text>
              </Pressable>
            </View>
          )}

          {isOwner && (
            <>
              <View style={{ height: 1, backgroundColor: th.borderSoft, marginVertical: 12 }} />
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: openDoorPin }}
                style={({ pressed }) => [settingsStyles.accordionHead, webCursor, pressed && styles.pressed]}
                onPress={() => setOpenDoorPin((v) => !v)}
              >
                <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
                  <MaterialCommunityIcons name="door-closed-lock" size={18} color={th.primaryText} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[settingsStyles.itemTitle, { color: th.text, fontSize: sz(14) }]}>{t('Mật khẩu mở cửa (PIN)', 'Door Unlock PIN')}</Text>
                  <Text style={[settingsStyles.itemSub, { color: th.muted, fontSize: sz(12) }]}>{t('Đổi mã mở cửa đồng bộ lên ESP32 (mặc định 1234)', 'Syncs with ESP32 door lock (default 1234)')}</Text>
                </View>
                <Ionicons name={openDoorPin ? 'chevron-up' : 'chevron-down'} size={18} color={th.muted} />
              </Pressable>

              {openDoorPin && (
                <View style={[settingsStyles.accordionBody, { borderTopColor: th.borderSoft }]}>
                  <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Mật khẩu cửa hiện tại', 'Current Door PIN')}</Text>
                  <TextInput value={curPin} onChangeText={setCurPin} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} secureTextEntry placeholder="1234" />

                  <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('Mật khẩu cửa mới', 'New Door PIN')}</Text>
                  <TextInput value={newPin} onChangeText={setNewPin} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} secureTextEntry placeholder={t('4–12 ký tự (ví dụ: 5678)', '4–12 chars (e.g. 5678)')} />

                  {!!pinErr && <Text style={[profileStyles.errText, { fontSize: sz(12.5), color: th.dangerText }]}>{pinErr}</Text>}
                  {!!pinMsg && <Text style={[profileStyles.infoText, { fontSize: sz(12.5), color: th.primaryText }]}>{pinMsg}</Text>}

                  <Pressable style={({ pressed }) => [profileStyles.primaryBtn, { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]} disabled={pinBusy} onPress={submitDoorPinChange}>
                    {pinBusy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="lock-open-outline" size={17} color="#fff" />}
                    <Text style={[profileStyles.primaryBtnText, { fontSize: sz(14) }]}>{pinBusy ? t('Đang lưu…', 'Saving…') : t('Cập nhật mật khẩu cửa', 'Update Door PIN')}</Text>
                  </Pressable>
                </View>
              )}
            </>
          )}
        </View>
      </Section>

      {/* Connection Settings */}
      <Section title={t('KẾT NỐI THIẾT BỊ', 'CONNECTION')} largeMode={largeMode} theme={th}>
        <View style={[settingsStyles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: openConn }}
            style={({ pressed }) => [settingsStyles.accordionHead, webCursor, pressed && styles.pressed]}
            onPress={() => setOpenConn((v) => !v)}
          >
            <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
              <Ionicons name="wifi-outline" size={18} color={th.primaryText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[settingsStyles.itemTitle, { color: th.text, fontSize: sz(14) }]}>{t('Cấu hình máy chủ MQTT', 'MQTT Server Settings')}</Text>
              <Text style={[settingsStyles.itemSub, { color: th.muted, fontSize: sz(12) }]}>
                {connected ? (hasState ? t('Đã kết nối · ESP32 hoạt động', 'Connected · ESP32 active') : t('Đã kết nối · Chờ ESP32', 'Connected · Waiting ESP32')) : t('Chưa kết nối', 'Disconnected')}
              </Text>
            </View>
            <Ionicons name={openConn ? 'chevron-up' : 'chevron-down'} size={18} color={th.muted} />
          </Pressable>

          {openConn && (
            <View style={[settingsStyles.accordionBody, { borderTopColor: th.borderSoft }]}>
              <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('ĐỊA CHỈ WEBSOCKET', 'WEBSOCKET URL')}</Text>
              <TextInput value={url} onChangeText={onChangeUrl} autoCapitalize="none" placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} />
              <Text style={[profileStyles.fieldLabel, { color: th.text, fontSize: sz(12) }]}>{t('MÃ KÊNH THIẾT BỊ (TOPIC)', 'HOME_TOPIC')}</Text>
              <TextInput value={topic} onChangeText={onChangeTopic} autoCapitalize="none" placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} />
              <Pressable style={({ pressed }) => [profileStyles.primaryBtn, { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]} disabled={connecting} onPress={onReconnect}>
                {connecting ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="refresh" size={17} color="#fff" />}
                <Text style={[profileStyles.primaryBtnText, { fontSize: sz(14) }]}>{connecting ? t('Đang kết nối…', 'Connecting…') : t('Lưu & Kết nối lại', 'Save & Reconnect')}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </Section>

      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [profileStyles.logoutFullBtn, { backgroundColor: th.dangerBg, borderColor: th.dangerBorder }, webCursor, pressed && styles.pressed]}
        onPress={onLogout}
      >
        <Ionicons name="log-out-outline" size={18} color={th.dangerText} />
        <Text style={[profileStyles.logoutFullText, { fontSize: sz(14), color: th.dangerText }]}>{t('Đăng xuất khỏi tài khoản', 'Sign Out')}</Text>
      </Pressable>
      </ScrollView>
    </FadeSlideIn>
  )
}

function ProfileView({
  theme: th,
  t,
  user,
  profile,
  paired,
  family,
  familyLoading,
  isOwner,
  connected,
  largeMode,
  onSaveProfile,
  onRefreshFamily,
  onToggleRole,
  onRemoveMember,
  onOpenSettings,
  onLogout,
}) {
  const sz = (b) => (largeMode ? b + 3 : b)
  const [name, setName] = useState(profile?.name || 'Chủ nhà')
  const [phone, setPhone] = useState(profile?.phone || '')
  const [homeName, setHomeName] = useState(profile?.homeName || paired?.name || 'Nhà ESP32')
  const [saving, setSaving] = useState(false)
  const [profileMsg, setProfileMsg] = useState('')
  const [familyErr, setFamilyErr] = useState('')

  useEffect(() => {
    onRefreshFamily().catch(() => {})
  }, [])

  useEffect(() => {
    if (!profile) return
    setName(profile.name || 'Chủ nhà')
    setPhone(profile.phone || '')
    setHomeName(profile.homeName || 'Nhà ESP32')
  }, [profile])

  const submitProfile = async () => {
    setSaving(true)
    setProfileMsg('')
    try {
      await onSaveProfile({ name, phone, homeName })
      setProfileMsg(t('Đã lưu thông tin tài khoản.', 'Profile updated.'))
    } catch (e) {
      setProfileMsg(e.message)
    } finally {
      setSaving(false)
    }
  }

  const initial = (name || user || 'H').trim().charAt(0).toUpperCase()
  const members = family?.members || []

  return (
    <>
      <View style={[profileStyles.heroCard, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
        <View style={[profileStyles.avatarCircle, { backgroundColor: th.primary }]}>
          <Text style={profileStyles.avatarInitial}>{initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[profileStyles.heroName, { fontSize: sz(18), color: th.text }]}>{profile?.name || name}</Text>
          <Text style={[profileStyles.heroEmail, { fontSize: sz(13), color: th.muted }]}>{user}</Text>
          <View style={profileStyles.badgeRow}>
            <View style={[profileStyles.rolePill, { backgroundColor: th.pillBg }]}>
              <Ionicons name="shield-checkmark" size={13} color={th.primaryText} />
              <Text style={[profileStyles.roleText, { color: th.pillText }]}>{profile?.role || 'Chủ nhà'}</Text>
            </View>
            <View style={[profileStyles.rolePill, { backgroundColor: th.pillBg }]}>
              <View style={[styles.statusDot, connected ? { backgroundColor: th.liveGreen } : styles.dotOn]} />
              <Text style={[profileStyles.roleText, { color: th.pillText }]}>{paired?.name || homeName}</Text>
            </View>
          </View>
        </View>
      </View>

      <Section title={t('THÔNG TIN CÁ NHÂN', 'PERSONAL INFO')} caption={t('Chạm để chỉnh sửa', 'Edit profile')} largeMode={largeMode} theme={th}>
        <View style={[profileStyles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
          <Text style={[profileStyles.fieldLabel, { fontSize: sz(12), color: th.text }]}>{t('Tên hiển thị', 'Display Name')}</Text>
          <TextInput value={name} onChangeText={setName} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} placeholder={t('Nhập tên của bạn', 'Your name')} />

          <Text style={[profileStyles.fieldLabel, { fontSize: sz(12), color: th.text }]}>{t('Số điện thoại', 'Phone number')}</Text>
          <TextInput value={phone} onChangeText={setPhone} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} placeholder={t('Không bắt buộc', 'Optional')} keyboardType="phone-pad" />

          {isOwner && (
            <>
              <Text style={[profileStyles.fieldLabel, { fontSize: sz(12), color: th.text }]}>{t('Tên ngôi nhà', 'Home Name')}</Text>
              <TextInput value={homeName} onChangeText={setHomeName} placeholderTextColor={th.muted} style={[profileStyles.input, { backgroundColor: th.cardAlt, color: th.text, borderColor: th.border }]} placeholder="Nhà ESP32" />
            </>
          )}

          {!!profileMsg && <Text style={[profileStyles.infoText, { fontSize: sz(12.5), color: th.primaryText }]}>{profileMsg}</Text>}
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [profileStyles.primaryBtn, { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
            disabled={saving}
            onPress={submitProfile}
          >
            {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="save-outline" size={17} color="#fff" />}
            <Text style={[profileStyles.primaryBtnText, { fontSize: sz(14) }]}>{saving ? t('Đang lưu…', 'Saving…') : t('Lưu thông tin', 'Save Profile')}</Text>
          </Pressable>
        </View>
      </Section>

      <Section title={t('THÀNH VIÊN GIA ĐÌNH', 'FAMILY MEMBERS')} caption={`${members.length} ${t('thành viên', 'members')}`} largeMode={largeMode} theme={th}>
        <View style={[profileStyles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
          {familyLoading && !members.length ? (
            <View style={{ gap: 12, paddingVertical: 6 }}>
              {[0, 1].map((idx) => (
                <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <SkeletonBox width={40} height={40} borderRadius={20} color={th.track} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <SkeletonBox width="55%" height={14} color={th.track} />
                    <SkeletonBox width="75%" height={12} color={th.track} />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            members.map((m, idx) => (
              <View key={m.email} style={[profileStyles.memberRow, idx === 0 && { borderTopWidth: 0, paddingTop: 2 }, { borderTopColor: th.borderSoft }]}>
                <View style={[profileStyles.memberAvatar, { backgroundColor: th.pillBg }, m.role === 'Chủ nhà' && { backgroundColor: th.primary }]}>
                  <Text style={[profileStyles.memberAvatarText, { color: th.primaryText }, m.role === 'Chủ nhà' && { color: '#fff' }]}>
                    {(m.name || m.email).trim().charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={[profileStyles.memberName, { fontSize: sz(14), color: th.text }]} numberOfLines={1}>
                    {m.name} {m.isSelf ? t('(Bạn)', '(You)') : ''}
                  </Text>
                  <Text style={[profileStyles.memberEmail, { fontSize: sz(12), color: th.muted }]} numberOfLines={1}>{m.email}</Text>
                </View>
                <View style={profileStyles.memberActions}>
                  <View style={[profileStyles.memberRoleBadge, { backgroundColor: th.track }, m.role === 'Chủ nhà' && { backgroundColor: th.pillBg }]}>
                    <Text style={[profileStyles.memberRoleText, { color: th.muted }, m.role === 'Chủ nhà' && { color: th.pillText }]}>
                      {m.role}
                    </Text>
                  </View>
                  {isOwner && !m.isSelf && (
                    <View style={profileStyles.ownerActionRow}>
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={HIT_SLOP_8}
                        style={[profileStyles.miniLinkBtn, { backgroundColor: th.pillBg }, webCursor]}
                        onPress={() => onToggleRole(m.email, m.role === 'Chủ nhà' ? 'Thành viên' : 'Chủ nhà').catch((e) => setFamilyErr(e.message))}
                      >
                        <Text style={[profileStyles.miniLinkText, { color: th.primaryText }]}>{t('Đổi quyền', 'Role')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={HIT_SLOP_8}
                        style={[profileStyles.miniDangerBtn, { backgroundColor: th.dangerBg }, webCursor]}
                        onPress={() => onRemoveMember(m.email).catch((e) => setFamilyErr(e.message))}
                      >
                        <Text style={[profileStyles.miniDangerText, { color: th.dangerText }]}>{t('Xóa', 'Remove')}</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              </View>
            ))
          )}
          {!!familyErr && <Text style={[profileStyles.errText, { fontSize: sz(12.5), color: th.dangerText }]}>{familyErr}</Text>}
          {isOwner && (
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [profileStyles.secondaryBtn, { backgroundColor: th.pillBg, borderColor: th.border }, webCursor, pressed && styles.pressed]}
              onPress={() => onOpenSettings('family')}
            >
              <Ionicons name="person-add-outline" size={17} color={th.primaryText} />
              <Text style={[profileStyles.secondaryBtnText, { fontSize: sz(13.5), color: th.primaryText }]}>{t('Thêm thành viên & Đổi mã trong Cài đặt', 'Add Member & Pairing Code in Settings')}</Text>
            </Pressable>
          )}
        </View>
      </Section>

      <Section title={t('CÀI ĐẶT & BẢO MẬT', 'SETTINGS & SECURITY')} largeMode={largeMode} theme={th}>
        <View style={[profileStyles.card, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
          <Pressable
            accessibilityRole="button"
            style={({ pressed, hovered }) => [profileStyles.menuItemRow, hovered && { opacity: 0.85 }, webCursor, pressed && styles.pressed]}
            onPress={() => onOpenSettings('')}
          >
            <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
              <Ionicons name="settings-outline" size={18} color={th.primaryText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.automationTitle, { fontSize: sz(14), color: th.text }]}>{t('Cài đặt ứng dụng', 'App Settings')}</Text>
              <Text style={[styles.automationDetail, { fontSize: sz(12), color: th.muted }]}>{t('Đổi mật khẩu, màu Sáng/Tối, ngôn ngữ, kết nối', 'Password, Light/Dark theme, language, MQTT')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={th.muted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [profileStyles.logoutFullBtn, { backgroundColor: th.dangerBg, borderColor: th.dangerBorder, marginTop: 12 }, webCursor, pressed && styles.pressed]}
            onPress={onLogout}
          >
            <Ionicons name="log-out-outline" size={18} color={th.dangerText} />
            <Text style={[profileStyles.logoutFullText, { fontSize: sz(14), color: th.dangerText }]}>{t('Đăng xuất khỏi tài khoản', 'Sign Out')}</Text>
          </Pressable>
        </View>
      </Section>
    </>
  )
}

function buildLinePaths(points, bottomY) {
  if (!points.length) return { line: '', area: '' }
  if (points.length === 1) {
    const p = points[0]
    const line = `M 8 ${p.y} L ${Math.max(p.x * 2 - 8, 24)} ${p.y}`
    const area = `${line} L ${Math.max(p.x * 2 - 8, 24)} ${bottomY} L 8 ${bottomY} Z`
    return { line, area }
  }
  let line = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]
    const curr = points[i]
    const cx = ((prev.x + curr.x) / 2).toFixed(1)
    line += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`
  }
  const last = points[points.length - 1]
  const area = `${line} L ${last.x.toFixed(1)} ${bottomY} L ${points[0].x.toFixed(1)} ${bottomY} Z`
  return { line, area }
}

const SensorChart = memo(function SensorChart({ history, loading, metric, onChangeMetric, largeMode, theme: th, t }) {
  const [chartWidth, setChartWidth] = useState(300)
  const [selectedIdx, setSelectedIdx] = useState(null)
  const sz = (b) => (largeMode ? b + 2 : b)

  const meta = {
    temperature: { label: t('Nhiệt độ', 'Temp'), unit: '°C', color: th.dark ? '#38BDF8' : '#0369A1', icon: 'thermometer-outline' },
    humidity: { label: t('Độ ẩm', 'Humidity'), unit: '%', color: th.dark ? '#2DD4BF' : '#0D9488', icon: 'water-outline' },
    light: { label: t('Độ sáng', 'Light'), unit: '', color: '#D97706', icon: 'sunny-outline' },
  }[metric]

  useEffect(() => {
    setSelectedIdx(null)
  }, [metric, history.length])

  const validItems = history
    .map((h) => ({ val: h[metric], at: h.at }))
    .filter((item) => typeof item.val === 'number')
  const values = validItems.map((item) => item.val)
  const decimals = metric === 'light' ? 0 : 1
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 1
  const flatStep = metric === 'light' ? 10 : 1
  const axisMax = values.length ? (max === min ? Number((max + flatStep).toFixed(decimals)) : max) : 1
  const axisMin = values.length ? (max === min ? Number((min - flatStep).toFixed(decimals)) : min) : 0
  const axisMid = values.length ? ((axisMin + axisMax) / 2).toFixed(decimals) : '—'
  const span = Math.max(axisMax - axisMin, 1)
  const avg = values.length ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(decimals) : '—'

  const chartHeight = 122
  const padX = 10
  const padTop = 14
  const padBottom = 14
  const usableW = Math.max(chartWidth - padX * 2, 40)
  const usableH = chartHeight - padTop - padBottom

  const points = validItems.map((item, idx) => {
    const x = validItems.length === 1 ? padX + usableW / 2 : padX + (idx / (validItems.length - 1)) * usableW
    const ratio = max === min ? 0.5 : (item.val - min) / span
    const y = padTop + usableH - ratio * usableH
    return { x, y, val: item.val, at: item.at }
  })

  const { line, area } = buildLinePaths(points, chartHeight - padBottom)
  const latest = points[points.length - 1]
  const prevPt = points.length >= 2 ? points[points.length - 2] : null
  const delta = latest && prevPt ? Number((latest.val - prevPt.val).toFixed(metric === 'light' ? 0 : 1)) : 0
  const inspected = selectedIdx !== null && points[selectedIdx] ? points[selectedIdx] : latest

  return (
    <View style={[styles.chartCard, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
      <View style={[styles.chartTabs, { backgroundColor: th.track }]}>
        {[
          ['temperature', t('Nhiệt độ', 'Temp'), 'thermometer-outline'],
          ['humidity', t('Độ ẩm', 'Humidity'), 'water-outline'],
          ['light', t('Độ sáng', 'Light'), 'sunny-outline'],
        ].map(([key, text, iconName]) => {
          const active = metric === key
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [styles.chartTab, active && [{ backgroundColor: th.card }, cardElevation(th)], webCursor, pressed && styles.pressed]}
              onPress={() => onChangeMetric(key)}
            >
              <Ionicons name={iconName} size={14} color={active ? meta.color : th.muted} />
              <Text style={[styles.chartTabText, { color: th.muted, fontSize: sz(12.5) }, active && { color: th.text, fontWeight: '800' }]}>{text}</Text>
            </Pressable>
          )
        })}
      </View>

      {values.length ? (
        <>
          <View style={styles.chartSummaryStrip}>
            <View style={styles.chartInspected}>
              <Ionicons name={meta.icon} size={16} color={meta.color} />
              <Text style={[styles.chartLatestVal, TABULAR_NUMS, { color: th.text, fontSize: sz(14) }]}>
                {selectedIdx !== null ? inspected.at : t('Hiện tại', 'Now')}:{' '}
                <Text style={{ color: meta.color, fontWeight: '800' }}>
                  {inspected.val}
                  {meta.unit}
                </Text>
              </Text>
            </View>
            <View style={[styles.trendBadge, { backgroundColor: th.track }]}>
              <Ionicons name={delta > 0 ? 'trending-up' : delta < 0 ? 'trending-down' : 'remove'} size={14} color={meta.color} />
              <Text style={[styles.trendBadgeText, TABULAR_NUMS, { color: th.text, fontSize: sz(12) }]}>
                {delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : t('Ổn định', 'Steady')}
              </Text>
            </View>
          </View>

          <View style={styles.chartCanvasRow}>
            <View style={[styles.chartYAxis, { height: chartHeight }]}>
              <Text style={[styles.chartAxisLabel, TABULAR_NUMS, { color: th.muted }]}>{axisMax}</Text>
              <Text style={[styles.chartAxisLabel, TABULAR_NUMS, { color: th.muted }]}>{axisMid}</Text>
              <Text style={[styles.chartAxisLabel, TABULAR_NUMS, { color: th.muted }]}>{axisMin}</Text>
            </View>
            <View onLayout={(e) => setChartWidth(e.nativeEvent.layout.width || 280)} style={{ flex: 1, height: chartHeight, position: 'relative' }}>
              <Svg width={chartWidth} height={chartHeight}>
                <Defs>
                  <LinearGradient id="sensorAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor={meta.color} stopOpacity="0.28" />
                    <Stop offset="100%" stopColor={meta.color} stopOpacity="0.02" />
                  </LinearGradient>
                </Defs>
                {[0, 0.5, 1].map((frac) => {
                  const gy = padTop + usableH * frac
                  return (
                    <Line
                      key={frac}
                      x1={padX}
                      y1={gy}
                      x2={chartWidth - padX}
                      y2={gy}
                      stroke={th.border}
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                  )
                })}
                {!!area && <Path d={area} fill="url(#sensorAreaGrad)" />}
                {!!line && <Path d={line} fill="none" stroke={meta.color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />}
                {inspected && (
                  <Line
                    x1={inspected.x}
                    y1={padTop}
                    x2={inspected.x}
                    y2={chartHeight - padBottom}
                    stroke={meta.color}
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                    opacity="0.55"
                  />
                )}
                {points.map((pt, i) => {
                  const isFocused = (selectedIdx !== null && i === selectedIdx) || (selectedIdx === null && i === points.length - 1)
                  if (!isFocused && points.length > 9 && i % 2 === 1) return null
                  return (
                    <Circle
                      key={`${pt.at}-${i}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isFocused ? 5 : 3}
                      fill={isFocused ? th.card : meta.color}
                      stroke={meta.color}
                      strokeWidth={isFocused ? 2.8 : 0}
                    />
                  )
                })}
                {inspected && <Circle cx={inspected.x} cy={inspected.y} r="10" fill={meta.color} opacity="0.16" />}
              </Svg>
              {points.map((pt, i) => {
                const isFocused = (selectedIdx !== null && i === selectedIdx) || (selectedIdx === null && i === points.length - 1)
                if (!isFocused && points.length > 9 && i % 2 === 1) return null
                return (
                  <Pressable
                    key={`hit-${pt.at}-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${pt.at}: ${pt.val}${meta.unit}`}
                    onPress={() => setSelectedIdx(i)}
                    style={[
                      {
                        position: 'absolute',
                        left: pt.x - 14,
                        top: pt.y - 14,
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                      },
                      webCursor,
                    ]}
                  />
                )
              })}
            </View>
          </View>

          <View style={styles.chartTimeRow}>
            <Text style={[styles.chartTimeText, TABULAR_NUMS, { color: th.muted }]}>{validItems[0].at}</Text>
            <Text style={[styles.chartTimeText, { color: th.muted }]}>{t('Chạm điểm để xem', 'Tap point')}</Text>
            <Text style={[styles.chartTimeText, TABULAR_NUMS, { color: th.muted }]}>{validItems[validItems.length - 1].at}</Text>
          </View>
          <View style={styles.chartStats}>
            <View style={[styles.chartStatChip, { backgroundColor: th.cardAlt, borderColor: th.borderSoft }]}>
              <Text style={[styles.chartStatLabel, { color: th.muted, fontSize: sz(12) }]}>{t('Thấp nhất', 'Min')}</Text>
              <Text style={[styles.chartStatVal, TABULAR_NUMS, { color: th.text, fontSize: sz(14) }]}>{min}{meta.unit}</Text>
            </View>
            <View style={[styles.chartStatChip, { backgroundColor: th.cardAlt, borderColor: th.borderSoft }]}>
              <Text style={[styles.chartStatLabel, { color: th.muted, fontSize: sz(12) }]}>{t('Trung bình', 'Avg')}</Text>
              <Text style={[styles.chartStatVal, TABULAR_NUMS, { color: th.text, fontSize: sz(14) }]}>{avg}{meta.unit}</Text>
            </View>
            <View style={[styles.chartStatChip, { backgroundColor: th.cardAlt, borderColor: th.borderSoft }]}>
              <Text style={[styles.chartStatLabel, { color: th.muted, fontSize: sz(12) }]}>{t('Cao nhất', 'Max')}</Text>
              <Text style={[styles.chartStatVal, TABULAR_NUMS, { color: th.text, fontSize: sz(14) }]}>{max}{meta.unit}</Text>
            </View>
          </View>
        </>
      ) : loading ? (
        <View style={{ paddingVertical: 12, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <ActivityIndicator size="small" color={meta.color} />
            <Text style={[styles.chartEmpty, { color: th.muted, paddingVertical: 0, fontSize: sz(13) }]}>
              {t('Đang tải lịch sử cảm biến…', 'Loading sensor history…')}
            </Text>
          </View>
          <SkeletonBox width="100%" height={90} borderRadius={14} color={th.track} />
          <View style={styles.chartStats}>
            <SkeletonBox width="31%" height={48} borderRadius={12} color={th.track} />
            <SkeletonBox width="31%" height={48} borderRadius={12} color={th.track} />
            <SkeletonBox width="31%" height={48} borderRadius={12} color={th.track} />
          </View>
        </View>
      ) : (
        <Text style={[styles.chartEmpty, { color: th.muted, fontSize: sz(13) }]}>{t('Đang chờ số liệu từ thiết bị để vẽ biểu đồ…', 'Waiting for sensor data…')}</Text>
      )}
    </View>
  )
})

const ThresholdStepper = memo(function ThresholdStepper({ theme: th, icon, label, valueText, hint, largeMode, onMinus, onPlus }) {
  const sz = (b) => (largeMode ? b + 3 : b)
  return (
    <View style={[styles.stepperRow, { borderBottomColor: th.borderSoft }]}>
      <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
        <Ionicons name={icon} size={18} color={th.primaryText} />
      </View>
      <View style={{ flex: 1, marginRight: 10 }}>
        <Text style={[styles.automationTitle, { fontSize: sz(14), color: th.text }]}>{label}</Text>
        <Text style={[styles.automationDetail, { fontSize: sz(12), color: th.muted }]}>{hint}</Text>
      </View>
      <View style={styles.stepperControls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Giảm ${label}`}
          hitSlop={HIT_SLOP_8}
          style={({ pressed, hovered }) => [styles.stepBtn, { backgroundColor: th.pillBg }, hovered && { opacity: 0.85 }, webCursor, pressed && styles.pressed]}
          onPress={onMinus}
        >
          <Ionicons name="remove" size={18} color={th.primaryText} />
        </Pressable>
        <Text style={[styles.stepVal, TABULAR_NUMS, { fontSize: sz(14.5), color: th.text }]}>{valueText}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Tăng ${label}`}
          hitSlop={HIT_SLOP_8}
          style={({ pressed, hovered }) => [styles.stepBtn, { backgroundColor: th.pillBg }, hovered && { opacity: 0.85 }, webCursor, pressed && styles.pressed]}
          onPress={onPlus}
        >
          <Ionicons name="add" size={18} color={th.primaryText} />
        </Pressable>
      </View>
    </View>
  )
})

const RuleRow = memo(function RuleRow({ theme: th, t, icon, title, detail, largeMode, enabled, onToggle, onTest }) {
  const sz = (b) => (largeMode ? b + 3 : b)
  return (
    <View style={[styles.automationRow, { borderBottomColor: th.borderSoft }]}>
      <View style={[styles.ruleIconBox, { backgroundColor: th.pillBg }]}>
        <Ionicons name={icon} size={18} color={th.primaryText} />
      </View>
      <View style={{ flex: 1, marginRight: 8 }}>
        <Text style={[styles.automationTitle, { fontSize: sz(14), color: th.text }]}>{title}</Text>
        <Text style={[styles.automationDetail, { fontSize: sz(12), color: th.muted }]}>{detail}</Text>
      </View>
      {onTest && (
        <Pressable
          accessibilityRole="button"
          hitSlop={HIT_SLOP_8}
          style={({ pressed }) => [styles.testRuleBtn, { backgroundColor: th.pillBg }, webCursor, pressed && styles.pressed]}
          onPress={onTest}
        >
          <Text style={[styles.testRuleText, { fontSize: sz(12), color: th.primaryText }]}>{t('Thử ngay', 'Run')}</Text>
        </Pressable>
      )}
      <AnimatedToggle value={enabled} onToggle={onToggle} theme={th} label={title} />
    </View>
  )
})

function AppShell({ children, darkStatus = false, theme: th }) {
  const { width, height } = useWindowDimensions()
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  )
  useEffect(() => {
    const id = setInterval(
      () => setClock(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })),
      30000
    )
    return () => clearInterval(id)
  }, [])

  const isDesktopWeb = Platform.OS === 'web' && width > 500
  if (!isDesktopWeb) return <View style={[shellStyles.mobileFull, { backgroundColor: th.bg }]}>{children}</View>

  const barBg = darkStatus ? '#0369A1' : th.bg
  const ink = darkStatus || th.dark ? '#FFFFFF' : '#0F172A'

  return (
    <View style={[shellStyles.webBackdrop, { backgroundColor: th.backdrop }]}>
      <View style={[shellStyles.backdropGlowTop, th.dark && { backgroundColor: 'rgba(14, 165, 233, 0.14)' }]} />
      <View style={[shellStyles.backdropGlowBottom, th.dark && { backgroundColor: 'rgba(2, 132, 199, 0.12)' }]} />
      <View style={[shellStyles.phoneFrame, { height: Math.min(height - 24, 864), backgroundColor: th.bg, borderColor: th.bezel }]}>
        <View style={[shellStyles.statusStrip, { backgroundColor: barBg }]}>
          <Text style={[shellStyles.statusTime, TABULAR_NUMS, { color: ink }]}>{clock}</Text>
          <View style={shellStyles.dynamicIsland}>
            <View style={shellStyles.cameraLens} />
          </View>
          <View style={shellStyles.statusIconsRow}>
            <Ionicons name="cellular" size={12} color={ink} />
            <Ionicons name="wifi" size={12} color={ink} />
            <Ionicons name="battery-full" size={14} color={ink} />
          </View>
        </View>
        <View style={shellStyles.phoneBody}>{children}</View>
        <View style={[shellStyles.homeIndicatorWrap, { backgroundColor: darkStatus ? '#F5FAFE' : th.card }]}>
          <View style={[shellStyles.homeIndicator, { backgroundColor: th.indicator }]} />
        </View>
      </View>
    </View>
  )
}

function AuthGate({ mode, busy, error, lang, onSubmit, onValidationError, onModeChange }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [focused, setFocused] = useState('')
  const t = (vi, en) => (lang === 'en' ? en : vi)

  const handleSubmit = () => {
    if (mode === 'register' && password !== confirmPassword) {
      onValidationError(t('Mật khẩu nhập lại chưa giống nhau.', 'Passwords do not match.'))
      return
    }
    onSubmit(email, password)
  }

  return (
    <SafeAreaView style={authStyles.authSafe}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={authStyles.authScroll} showsVerticalScrollIndicator={false}>
        <View style={authStyles.authHero}>
          <View style={authStyles.heroOrbBig} />
          <View style={authStyles.heroOrbSmall} />
          <View style={authStyles.brandRow}>
            <View style={authStyles.brandIconBox}>
              <Ionicons name="home" size={22} color="#0369A1" />
            </View>
            <View>
              <Text style={authStyles.brandName}>HomeHub</Text>
              <Text style={authStyles.brandTag}>{t('NHÀ THÔNG MINH CHO GIA ĐÌNH', 'FAMILY SMART HOME')}</Text>
            </View>
          </View>
          <Text style={authStyles.authTitle}>
            {mode === 'login' ? t('Chào mừng bạn', 'Welcome back') : t('Tạo tài khoản mới', 'Create account')}
          </Text>
          <Text style={authStyles.authCopy}>
            {mode === 'login'
              ? t('Đăng nhập để bật tắt đèn, quạt, cửa và theo dõi ngôi nhà dễ dàng.', 'Sign in to monitor and control your smart home easily.')
              : t('Chỉ mất vài giây để tạo tài khoản quản lý ngôi nhà của bạn.', 'Create your HomeHub account in seconds.')}
          </Text>
        </View>

        <FadeSlideIn y={16} style={authStyles.authSheet}>
          <View style={authStyles.authTabs}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'login' }}
              style={({ pressed }) => [authStyles.authTab, mode === 'login' && authStyles.authTabActive, webCursor, pressed && styles.pressed]}
              onPress={() => onModeChange('login')}
            >
              <Text style={[authStyles.authTabText, mode === 'login' && authStyles.authTabTextActive]}>{t('Đăng nhập', 'Sign In')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'register' }}
              style={({ pressed }) => [authStyles.authTab, mode === 'register' && authStyles.authTabActive, webCursor, pressed && styles.pressed]}
              onPress={() => onModeChange('register')}
            >
              <Text style={[authStyles.authTabText, mode === 'register' && authStyles.authTabTextActive]}>{t('Đăng ký', 'Sign Up')}</Text>
            </Pressable>
          </View>

          <Text style={authStyles.inputLabel}>{t('Email của bạn', 'Your Email')}</Text>
          <View style={[authStyles.inputBox, focused === 'email' && authStyles.inputBoxFocus]}>
            <Ionicons name="mail-outline" size={19} color={focused === 'email' ? '#0369A1' : '#475569'} style={authStyles.inputIcon} />
            <TextInput
              value={email}
              onChangeText={setEmail}
              onFocus={() => setFocused('email')}
              onBlur={() => setFocused('')}
              accessibilityLabel={t('Email của bạn', 'Your Email')}
              autoComplete="email"
              style={authStyles.inputField}
              placeholder="Ví dụ: demo@homehub.vn"
              placeholderTextColor="#64748B"
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>

          <Text style={authStyles.inputLabel}>{t('Mật khẩu', 'Password')}</Text>
          <View style={[authStyles.inputBox, focused === 'password' && authStyles.inputBoxFocus]}>
            <Ionicons name="lock-closed-outline" size={19} color={focused === 'password' ? '#0369A1' : '#475569'} style={authStyles.inputIcon} />
            <TextInput
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocused('password')}
              onBlur={() => setFocused('')}
              accessibilityLabel={t('Mật khẩu', 'Password')}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              style={authStyles.inputField}
              placeholder={t('Từ 6 ký tự trở lên', 'Min 6 characters')}
              placeholderTextColor="#64748B"
              secureTextEntry={!showPass}
              onSubmitEditing={mode === 'login' ? handleSubmit : undefined}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPass ? t('Ẩn mật khẩu', 'Hide password') : t('Hiện mật khẩu', 'Show password')}
              hitSlop={HIT_SLOP_8}
              onPress={() => setShowPass((v) => !v)}
              style={[authStyles.eyeBtn, webCursor]}
            >
              <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={20} color="#475569" />
            </Pressable>
          </View>

          {mode === 'register' && (
            <>
              <Text style={authStyles.inputLabel}>{t('Nhập lại mật khẩu', 'Confirm Password')}</Text>
              <View style={[authStyles.inputBox, focused === 'confirm' && authStyles.inputBoxFocus]}>
                <Ionicons name="shield-checkmark-outline" size={19} color={focused === 'confirm' ? '#0369A1' : '#475569'} style={authStyles.inputIcon} />
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onFocus={() => setFocused('confirm')}
                  onBlur={() => setFocused('')}
                  accessibilityLabel={t('Nhập lại mật khẩu', 'Confirm Password')}
                  autoComplete="new-password"
                  style={authStyles.inputField}
                  placeholder={t('Nhập lại giống mật khẩu trên', 'Re-enter password')}
                  placeholderTextColor="#64748B"
                  secureTextEntry={!showPass}
                  onSubmitEditing={handleSubmit}
                />
              </View>
            </>
          )}

          {!!error && (
            <View style={authStyles.errorBox} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle" size={18} color="#B91C1C" />
              <Text style={authStyles.authError}>{error}</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            style={({ pressed, hovered }) => [
              authStyles.authButton,
              hovered && !busy && { backgroundColor: '#0284C7' },
              busy && authStyles.authButtonDisabled,
              webCursor,
              pressed && styles.pressed,
            ]}
            disabled={busy}
            onPress={handleSubmit}
          >
            {busy && <ActivityIndicator size="small" color="#FFFFFF" />}
            <Text style={authStyles.authButtonText}>
              {busy ? t('Đang xử lý…', 'Please wait…') : mode === 'login' ? t('Đăng nhập', 'Sign In') : t('Đăng ký ngay', 'Create Account')}
            </Text>
            {!busy && <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />}
          </Pressable>

          {mode === 'login' && (
            <>
              <View style={authStyles.dividerRow}>
                <View style={authStyles.dividerLine} />
                <Text style={authStyles.dividerText}>{t('hoặc dùng thử nhanh', 'quick demo')}</Text>
                <View style={authStyles.dividerLine} />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Điền tài khoản mẫu demo@homehub.vn', 'Fill demo owner account')}
                style={({ pressed, hovered }) => [authStyles.demoChip, hovered && { backgroundColor: '#DCF0FD' }, webCursor, pressed && styles.pressed]}
                onPress={() => {
                  setEmail('demo@homehub.vn')
                  setPassword('123456')
                }}
              >
                <View style={authStyles.demoChipIcon}>
                  <Ionicons name="flash" size={16} color="#0369A1" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={authStyles.demoChipTitle}>{t('Bấm để điền tài khoản mẫu', 'Fill Demo Owner Account')}</Text>
                  <Text style={authStyles.demoChipSub}>demo@homehub.vn · 123456</Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color="#0369A1" />
              </Pressable>
            </>
          )}

          <Text style={authStyles.footerNote}>{t('Dễ sử dụng cho mọi thành viên trong gia đình', 'Built for every member of the family')}</Text>
        </FadeSlideIn>
      </ScrollView>
    </SafeAreaView>
  )
}

function PairGate({ busy, error, lang, onSubmit, onLogout }) {
  const [code, setCode] = useState('')
  const [focused, setFocused] = useState(false)
  const t = (vi, en) => (lang === 'en' ? en : vi)
  return (
    <SafeAreaView style={authStyles.authSafe}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={authStyles.authScroll} showsVerticalScrollIndicator={false}>
        <View style={authStyles.authHero}>
          <View style={authStyles.heroOrbBig} />
          <View style={authStyles.heroOrbSmall} />
          <View style={authStyles.brandRow}>
            <View style={authStyles.brandIconBox}>
              <Ionicons name="wifi" size={22} color="#0369A1" />
            </View>
            <View>
              <Text style={authStyles.brandName}>{t('Kết nối ngôi nhà', 'Pair Your Home')}</Text>
              <Text style={authStyles.brandTag}>{t('BƯỚC CUỐI CÙNG', 'FINAL STEP')}</Text>
            </View>
          </View>
          <Text style={authStyles.authTitle}>{t('Nhập mã ngôi nhà', 'Enter Pairing Code')}</Text>
          <Text style={authStyles.authCopy}>{t('Nhập mã gồm chữ và số để kết nối với các thiết bị trong nhà.', 'Enter the pairing code to connect with your ESP32 home.')}</Text>
        </View>

        <FadeSlideIn y={16} style={authStyles.authSheet}>
          <View style={authStyles.pairBadge}>
            <Ionicons name="qr-code-outline" size={28} color="#0369A1" />
          </View>

          <Text style={authStyles.inputLabel}>{t('Mã ghép nối', 'Pairing Code')}</Text>
          <View style={[authStyles.inputBox, focused && authStyles.inputBoxFocus]}>
            <Ionicons name="key-outline" size={19} color={focused ? '#0369A1' : '#475569'} style={authStyles.inputIcon} />
            <TextInput
              value={code}
              onChangeText={setCode}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              accessibilityLabel={t('Mã ghép nối', 'Pairing Code')}
              style={[authStyles.inputField, authStyles.codeInput, TABULAR_NUMS]}
              placeholder="HOME-2911"
              placeholderTextColor="#64748B"
              autoCapitalize="characters"
              onSubmitEditing={() => onSubmit(code)}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            style={({ pressed, hovered }) => [authStyles.demoChip, hovered && { backgroundColor: '#DCF0FD' }, webCursor, pressed && styles.pressed]}
            onPress={() => setCode('HOME-2911')}
          >
            <View style={authStyles.demoChipIcon}>
              <Ionicons name="sparkles" size={16} color="#0369A1" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={authStyles.demoChipTitle}>{t('Bấm để dùng mã mẫu', 'Use Sample Code')}</Text>
              <Text style={authStyles.demoChipSub}>HOME-2911</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color="#0369A1" />
          </Pressable>

          {!!error && (
            <View style={authStyles.errorBox} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle" size={18} color="#B91C1C" />
              <Text style={authStyles.authError}>{error}</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            style={({ pressed, hovered }) => [
              authStyles.authButton,
              hovered && !busy && { backgroundColor: '#0284C7' },
              busy && authStyles.authButtonDisabled,
              webCursor,
              pressed && styles.pressed,
            ]}
            disabled={busy}
            onPress={() => onSubmit(code)}
          >
            {busy && <ActivityIndicator size="small" color="#FFFFFF" />}
            <Text style={authStyles.authButtonText}>{busy ? t('Đang kết nối…', 'Connecting…') : t('Vào trang chính', 'Continue')}</Text>
            {!busy && <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={onLogout}
            style={({ pressed }) => [authStyles.pairLogoutBtn, webCursor, pressed && styles.pressed]}
          >
            <Ionicons name="log-out-outline" size={17} color="#475569" />
            <Text style={authStyles.pairLogoutText}>{t('Dùng tài khoản khác', 'Use another account')}</Text>
          </Pressable>
        </FadeSlideIn>
      </ScrollView>
    </SafeAreaView>
  )
}

const Section = memo(function Section({ title, caption, largeMode, theme: th, children }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: th.text }, largeMode && { fontSize: 13.5 }]}>{title}</Text>
        {!!caption && <Text style={[styles.sectionCaption, { color: th.muted }, largeMode && { fontSize: 12.5 }]}>{caption}</Text>}
      </View>
      {children}
    </View>
  )
})

const Device = memo(function Device({ theme: th, modes, t, icon, accent, title, value, largeMode, active, activeCommand, onCommand, commands, labels = {} }) {
  const sz = (b) => (largeMode ? b + 3 : b)
  return (
    <View style={[styles.device, { backgroundColor: th.card, borderColor: th.border }, cardElevation(th)]}>
      <View style={styles.deviceTop}>
        <View style={[styles.deviceIconBox, { backgroundColor: th.track }, active && { backgroundColor: accent }]}>{icon}</View>
        <View style={styles.deviceMeta}>
          <View style={styles.deviceTitleRow}>
            <Text style={[styles.deviceTitle, { fontSize: sz(16), color: th.text }]}>{title}</Text>
            <View style={[styles.deviceStateBadge, { backgroundColor: th.track }, active && { backgroundColor: `${accent}24` }]}>
              <Text style={[styles.deviceStateText, { fontSize: sz(12), color: th.muted }, active && { color: th.dark ? th.text : accent }]}>
                {active ? t('Đang bật', 'On') : t('Đang tắt', 'Off')}
              </Text>
            </View>
          </View>
          <Text style={[styles.deviceValue, { fontSize: sz(12.5), color: th.muted }]}>{value}</Text>
        </View>
      </View>
      <View style={[styles.commandTrack, { backgroundColor: th.track }]}>
        {commands.map((command) => {
          const isCurrent = activeCommand === command
          return (
            <Pressable
              key={command}
              accessibilityRole="button"
              accessibilityLabel={`${title}: ${labels[command] || modes[command] || command}`}
              accessibilityState={{ selected: isCurrent }}
              style={({ pressed, hovered }) => [
                styles.command,
                hovered && !isCurrent && { backgroundColor: th.hoverCard },
                isCurrent && [{ backgroundColor: th.primary }, cardElevation(th)],
                webCursor,
                pressed && styles.pressed,
              ]}
              onPress={() => onCommand(command)}
            >
              <Text style={[styles.commandText, { fontSize: sz(13), color: th.muted }, isCurrent && { color: '#FFFFFF', fontWeight: '800' }]}>
                {labels[command] || modes[command] || command}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
})

const shellStyles = StyleSheet.create({
  mobileFull: { flex: 1 },
  webBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  backdropGlowTop: {
    position: 'absolute',
    top: -120,
    left: '18%',
    width: 460,
    height: 460,
    borderRadius: 230,
    backgroundColor: 'rgba(14, 165, 233, 0.16)',
  },
  backdropGlowBottom: {
    position: 'absolute',
    bottom: -140,
    right: '16%',
    width: 420,
    height: 420,
    borderRadius: 210,
    backgroundColor: 'rgba(3, 105, 161, 0.14)',
  },
  phoneFrame: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 46,
    borderWidth: 9,
    overflow: 'hidden',
    shadowColor: '#0A2540',
    shadowOpacity: 0.28,
    shadowRadius: 36,
    shadowOffset: { width: 0, height: 18 },
    elevation: 20,
  },
  statusStrip: {
    height: 38,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusTime: { fontSize: 12.5, fontWeight: '700' },
  dynamicIsland: {
    width: 96,
    height: 24,
    borderRadius: 14,
    backgroundColor: '#0F1722',
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 8,
  },
  cameraLens: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#1E3A54' },
  statusIconsRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  phoneBody: { flex: 1, overflow: 'hidden' },
  homeIndicatorWrap: { height: 18, alignItems: 'center', justifyContent: 'center' },
  homeIndicator: { width: 120, height: 4, borderRadius: 2 },
})

const authStyles = StyleSheet.create({
  authSafe: { flex: 1, backgroundColor: '#0369A1' },
  authScroll: { flexGrow: 1, justifyContent: 'space-between' },
  authHero: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 24, overflow: 'hidden' },
  heroOrbBig: { position: 'absolute', right: -36, top: -36, width: 170, height: 170, borderRadius: 85, backgroundColor: 'rgba(125, 211, 252, 0.22)' },
  heroOrbSmall: { position: 'absolute', left: -24, bottom: -20, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(255, 255, 255, 0.08)' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  brandIconBox: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  brandName: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  brandTag: { color: '#E0F2FE', fontSize: 12, fontWeight: '700', letterSpacing: 0.7, marginTop: 1 },
  authTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
  authCopy: { color: '#F0F9FF', fontSize: 14, marginTop: 6, lineHeight: 21 },
  authSheet: { flex: 1, backgroundColor: '#F5FAFE', borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 22, paddingTop: 22, paddingBottom: 20 },
  authTabs: { flexDirection: 'row', backgroundColor: '#E2EEF8', borderRadius: 14, padding: 4, marginBottom: 18 },
  authTab: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  authTabActive: { backgroundColor: '#FFFFFF', elevation: 2 },
  authTabText: { color: '#475569', fontSize: 14.5, fontWeight: '700' },
  authTabTextActive: { color: '#0369A1', fontWeight: '800' },
  inputLabel: { color: '#1E3A5F', fontSize: 13, fontWeight: '800', marginBottom: 6, marginTop: 4 },
  inputBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1.5, borderColor: '#CBE0F0', paddingHorizontal: 14, marginBottom: 14, minHeight: 50 },
  inputBoxFocus: { borderColor: '#0284C7', borderWidth: 2 },
  inputIcon: { marginRight: 10 },
  inputField: { flex: 1, paddingVertical: 13, color: '#0F172A', fontSize: 15.5, fontWeight: '600' },
  eyeBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  codeInput: { letterSpacing: 2, fontWeight: '800', fontSize: 16 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, marginBottom: 12 },
  authError: { color: '#991B1B', fontSize: 13, fontWeight: '700', flex: 1 },
  authButton: { backgroundColor: '#0369A1', minHeight: 52, paddingVertical: 15, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4, elevation: 4 },
  authButtonDisabled: { opacity: 0.65 },
  authButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 16 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#D6E6F3' },
  dividerText: { color: '#475569', fontSize: 12.5, fontWeight: '600' },
  demoChip: { backgroundColor: '#E8F5FE', borderRadius: 14, minHeight: 56, paddingVertical: 12, paddingHorizontal: 13, borderWidth: 1, borderColor: '#B5DDF9', flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 10 },
  demoChipIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  demoChipTitle: { color: '#0C4A6E', fontSize: 13.5, fontWeight: '800' },
  demoChipSub: { color: '#0369A1', fontSize: 12.5, marginTop: 2, fontWeight: '600' },
  footerNote: { color: '#475569', fontSize: 12.5, textAlign: 'center', marginTop: 14, fontWeight: '600' },
  pairBadge: { alignSelf: 'center', width: 58, height: 58, borderRadius: 18, backgroundColor: '#E0F2FE', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  pairLogoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16, minHeight: 44, paddingVertical: 10 },
  pairLogoutText: { color: '#475569', fontSize: 14, fontWeight: '700' },
})

const settingsStyles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 36 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  backBtn: { width: 44, height: 44, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontWeight: '800' },
  card: { borderRadius: 18, padding: 16, borderWidth: 1 },
  itemTitle: { fontWeight: '800' },
  itemSub: { marginTop: 2 },
  segmentTrack: { flexDirection: 'row', borderRadius: 13, padding: 4, marginTop: 8, gap: 6 },
  segmentBtn: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10 },
  segmentText: { fontSize: 13.5, fontWeight: '800' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 14, borderTopWidth: 1 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, borderWidth: 1, marginBottom: 12 },
  codeLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  codeVal: { fontWeight: '800', letterSpacing: 1.5, marginTop: 2 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 10, paddingHorizontal: 12, minHeight: 40, borderWidth: 1 },
  smallBtnText: { fontSize: 12.5, fontWeight: '800' },
  accordionHead: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 4 },
  accordionBody: { marginTop: 12, paddingTop: 12, borderTopWidth: 1 },
})

const styles = StyleSheet.create({
  safe: { flex: 1 },
  page: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 96 },
  pressed: { opacity: 0.84, transform: [{ scale: 0.985 }] },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  homePill: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1, marginRight: 8 },
  homeIconCircle: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  homeTitle: { fontWeight: '800' },
  homeSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#F59E0B' },
  dotOn: { backgroundColor: '#38BDF8' },
  homeSubText: { fontWeight: '600' },
  headerActions: { flexDirection: 'row', gap: 8 },
  sizeBtn: { minWidth: 44, height: 44, paddingHorizontal: 11, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  sizeBtnText: { fontSize: 14, fontWeight: '800' },
  iconBtn: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  bellBadge: { position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' },
  toast: { backgroundColor: '#0C4A6E', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  toastText: { color: '#fff', fontWeight: '600', flex: 1 },
  alertBanner: { borderWidth: 1.5, borderRadius: 16, padding: 13, flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  alertBannerTextWrap: { flex: 1, marginRight: 8 },
  alertBannerTitle: { fontWeight: '800' },
  alertBannerSub: { marginTop: 2 },
  alertBannerBtn: { backgroundColor: '#DC2626', minHeight: 40, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 11, justifyContent: 'center' },
  alertBannerBtnText: { color: '#fff', fontWeight: '800' },
  warnBannerTitle: { fontWeight: '800' },
  warnBannerSub: { marginTop: 2 },
  warnBannerBtn: { backgroundColor: '#B45309', minHeight: 40, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 11, justifyContent: 'center' },
  warnBannerBtnText: { color: '#fff', fontWeight: '800' },
  hero: { backgroundColor: '#0369A1', borderRadius: 24, padding: 18, marginBottom: 20, overflow: 'hidden' },
  heroGlow: { position: 'absolute', right: -28, top: -28, width: 138, height: 138, borderRadius: 69, backgroundColor: 'rgba(125, 211, 252, 0.24)' },
  heroGlowSmall: { position: 'absolute', left: -20, bottom: -30, width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(255,255,255,0.08)' },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  heroLocation: { color: '#E0F2FE', fontWeight: '700' },
  heroTempRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 4 },
  heroTemp: { color: '#FFFFFF', fontSize: 42, fontWeight: '800', letterSpacing: -1 },
  heroTempUnit: { color: '#E0F2FE', fontSize: 18, fontWeight: '700', marginTop: 7, marginLeft: 3 },
  livePill: { backgroundColor: 'rgba(12, 74, 110, 0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', minHeight: 34, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, flexDirection: 'row', alignItems: 'center', gap: 6 },
  livePillOn: { backgroundColor: 'rgba(12, 74, 110, 0.52)' },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FDE047' },
  liveDotOn: { backgroundColor: '#4ADE80' },
  livePillText: { color: '#FFFFFF', fontWeight: '800' },
  heroUpdatedText: { color: '#E0F2FE', fontWeight: '600' },
  heroMetricsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(12, 74, 110, 0.36)', borderRadius: 14, paddingVertical: 11, paddingHorizontal: 12, marginTop: 14 },
  heroMetricItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroMetricText: { color: '#FFFFFF', fontWeight: '700' },
  heroMetricDivider: { width: 1, height: 14, backgroundColor: 'rgba(255,255,255,0.28)' },
  section: { marginBottom: 20 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 },
  sectionTitle: { fontSize: 12.5, fontWeight: '800', letterSpacing: 0.6 },
  sectionCaption: { fontSize: 12.5 },
  sceneScroll: { gap: 10, paddingRight: 6, paddingBottom: 4 },
  scenePillCard: { borderRadius: 18, minHeight: 62, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, minWidth: 168 },
  sceneCircle: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  scenePillName: { fontWeight: '800' },
  scenePillHint: { marginTop: 2 },
  roomChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
  roomChip: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 1, justifyContent: 'center' },
  roomChipText: { fontWeight: '700' },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 11 },
  quickTile: { width: '48.5%', borderRadius: 20, padding: 14, borderWidth: 1.5, minHeight: 118 },
  quickTileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  quickTileIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stateWordPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  stateWordText: { fontSize: 12, fontWeight: '800' },
  quickTileTitle: { fontWeight: '800' },
  quickTileSub: { marginTop: 3, fontWeight: '600' },
  chartCard: { borderRadius: 20, padding: 16, borderWidth: 1 },
  chartTabs: { flexDirection: 'row', gap: 6, marginBottom: 12, padding: 4, borderRadius: 13 },
  chartTab: { flex: 1, minHeight: 40, paddingVertical: 8, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  chartTabText: { fontWeight: '700' },
  chartSummaryStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 2 },
  chartInspected: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chartLatestVal: { fontWeight: '700' },
  trendBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  trendBadgeText: { fontWeight: '800' },
  chartCanvasRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chartYAxis: { width: 32, justifyContent: 'space-between', paddingVertical: 8, alignItems: 'flex-end' },
  chartAxisLabel: { fontSize: 12, fontWeight: '600' },
  chartStats: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chartTimeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, paddingLeft: 38, paddingRight: 4 },
  chartTimeText: { fontSize: 12, fontWeight: '600' },
  chartStatChip: { flex: 1, borderRadius: 12, paddingVertical: 9, alignItems: 'center', borderWidth: 1 },
  chartStatLabel: { fontWeight: '700' },
  chartStatVal: { fontWeight: '800', marginTop: 2 },
  chartEmpty: { textAlign: 'center', paddingVertical: 22 },
  quickActionRow: { flexDirection: 'row', gap: 8 },
  quickActionBtn: { flex: 1, minHeight: 48, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5, borderWidth: 1.5 },
  quickActionText: { fontWeight: '800' },
  device: { borderRadius: 20, padding: 16, marginBottom: 12, borderWidth: 1 },
  deviceTop: { flexDirection: 'row', alignItems: 'center' },
  deviceIconBox: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  deviceMeta: { flex: 1 },
  deviceTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deviceTitle: { fontWeight: '800' },
  deviceStateBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  deviceStateText: { fontWeight: '800' },
  deviceValue: { marginTop: 3 },
  commandTrack: { flexDirection: 'row', gap: 6, marginTop: 14, padding: 5, borderRadius: 14 },
  command: { borderRadius: 10, minHeight: 44, paddingVertical: 11, paddingHorizontal: 8, flex: 1, alignItems: 'center', justifyContent: 'center' },
  commandText: { fontWeight: '700' },
  configCard: { borderRadius: 18, padding: 15, borderWidth: 1 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1 },
  ruleIconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  stepperControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepVal: { fontWeight: '800', minWidth: 52, textAlign: 'center' },
  configSwitchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
  applyCfgBtn: { borderRadius: 13, minHeight: 48, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 6 },
  applyCfgText: { color: '#fff', fontWeight: '800' },
  automation: { borderRadius: 18, paddingHorizontal: 15, borderWidth: 1 },
  automationRow: { borderBottomWidth: 1, paddingVertical: 14, flexDirection: 'row', alignItems: 'center' },
  automationTitle: { fontWeight: '800' },
  automationDetail: { marginTop: 2 },
  testRuleBtn: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, marginRight: 8, justifyContent: 'center' },
  testRuleText: { fontWeight: '800' },
  toggle: { width: 52, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center' },
  toggleOn: { backgroundColor: '#0284C7' },
  toggleKnob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' },
  toggleKnobOn: { alignSelf: 'flex-end' },
  shieldCard: { borderRadius: 22, padding: 20, alignItems: 'center', marginBottom: 20, borderWidth: 1 },
  shieldRing: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  shieldTitle: { fontWeight: '800', textAlign: 'center' },
  shieldSub: { marginTop: 4, textAlign: 'center' },
  secActionRow: { flexDirection: 'row', gap: 8, marginTop: 16, width: '100%' },
  secActionBtn: { flex: 1, minHeight: 46, borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  secActionText: { fontWeight: '800' },
  security: { borderRadius: 18, paddingHorizontal: 15, paddingVertical: 8, borderWidth: 1 },
  logHeader: { paddingTop: 10, paddingBottom: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logHeaderTitle: { fontSize: 12, fontWeight: '800' },
  clearLogsText: { fontSize: 13, fontWeight: '700' },
  log: { borderTopWidth: 1, paddingVertical: 11, flexDirection: 'row', alignItems: 'center' },
  logDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#94ABC0', marginRight: 10 },
  logText: { flex: 1, marginRight: 8, fontWeight: '600' },
  logTime: { fontWeight: '600' },
  empty: { paddingVertical: 16, textAlign: 'center' },
  tabBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 70, borderTopWidth: 1, flexDirection: 'row', paddingTop: 6, paddingBottom: 6, paddingHorizontal: 6 },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  tabPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 99 },
  tabLabel: { fontSize: 12, marginTop: 2, fontWeight: '700' },
  memberNotice: { borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  memberNoticeText: { fontWeight: '600', flex: 1 },
})

const profileStyles = StyleSheet.create({
  heroCard: { borderRadius: 22, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18, borderWidth: 1 },
  avatarCircle: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  heroName: { fontWeight: '800' },
  heroEmail: { marginTop: 2, fontWeight: '600' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  rolePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  roleText: { fontSize: 12, fontWeight: '700' },
  card: { borderRadius: 18, padding: 16, borderWidth: 1 },
  fieldLabel: { fontWeight: '800', marginTop: 8, marginBottom: 6 },
  input: { borderRadius: 12, paddingHorizontal: 13, minHeight: 46, paddingVertical: 11, fontSize: 14.5, fontWeight: '600', borderWidth: 1.5 },
  infoText: { fontWeight: '700', marginTop: 10 },
  errText: { color: '#DC2626', fontWeight: '700', marginTop: 10 },
  primaryBtn: { borderRadius: 13, minHeight: 48, paddingVertical: 13, marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800' },
  secondaryBtn: { borderRadius: 13, minHeight: 46, paddingVertical: 12, marginTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1 },
  secondaryBtnText: { fontWeight: '800' },
  menuItemRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 4 },
  logoutFullBtn: { borderRadius: 13, minHeight: 48, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1 },
  logoutFullText: { color: '#DC2626', fontWeight: '800' },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1 },
  memberAvatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  memberAvatarText: { fontSize: 15, fontWeight: '800' },
  memberName: { fontWeight: '800' },
  memberEmail: { marginTop: 1 },
  memberActions: { alignItems: 'flex-end', gap: 6 },
  memberRoleBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  memberRoleText: { fontSize: 12, fontWeight: '800' },
  ownerActionRow: { flexDirection: 'row', gap: 8 },
  miniLinkBtn: { minHeight: 34, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, justifyContent: 'center' },
  miniLinkText: { fontSize: 12, fontWeight: '700' },
  miniDangerBtn: { minHeight: 34, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, justifyContent: 'center' },
  miniDangerText: { color: '#DC2626', fontSize: 12, fontWeight: '700' },
  rolePickerRow: { flexDirection: 'row', gap: 8 },
  rolePickBtn: { flex: 1, minHeight: 44, borderRadius: 11, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  rolePickText: { fontSize: 13.5, fontWeight: '700' },
})

function DoorPinModal({ theme: th, t, sz, pin, busy, error, onChangePin, onSubmit, onClose }) {
  const [showPin, setShowPin] = useState(false)
  const [focused, setFocused] = useState(false)
  const reduceMotion = useReduceMotion()
  const anim = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current

  useEffect(() => {
    if (reduceMotion) {
      anim.setValue(1)
      return
    }
    Animated.spring(anim, {
      toValue: 1,
      friction: 8,
      tension: 95,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start()
  }, [anim, reduceMotion])

  return (
    <Animated.View style={[doorModalStyles.overlay, { opacity: anim }]}>
      <Animated.View
        style={[
          doorModalStyles.card,
          { backgroundColor: th.card, borderColor: th.border },
          cardElevation(th),
          !reduceMotion && {
            transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Đóng hộp thoại mở cửa', 'Close unlock dialog')}
          hitSlop={HIT_SLOP_8}
          onPress={onClose}
          style={({ pressed }) => [doorModalStyles.closeBtn, { backgroundColor: th.track }, webCursor, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={18} color={th.text} />
        </Pressable>
        <View style={[doorModalStyles.iconWrap, { backgroundColor: th.pillBg }]}>
          <MaterialCommunityIcons name="door-closed-lock" size={28} color={th.primaryText} />
        </View>
        <Text style={[doorModalStyles.title, { color: th.text, fontSize: sz(18) }]}>{t('Nhập mật khẩu mở cửa', 'Enter Door PIN')}</Text>
        <Text style={[doorModalStyles.sub, { color: th.muted, fontSize: sz(13) }]}>
          {t('Cần xác nhận mật khẩu để mở khóa cửa chính (mặc định: 1234)', 'Enter PIN to unlock the main door (default: 1234)')}
        </Text>
        <View style={[doorModalStyles.inputRow, { backgroundColor: th.cardAlt, borderColor: focused ? th.focusRing : th.border }]}>
          <TextInput
            value={pin}
            onChangeText={onChangePin}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            accessibilityLabel={t('Mật khẩu mở cửa', 'Door PIN')}
            style={[doorModalStyles.input, TABULAR_NUMS, { color: th.text }]}
            placeholder="••••"
            placeholderTextColor={th.muted}
            secureTextEntry={!showPin}
            autoFocus
            keyboardType="default"
            onSubmitEditing={onSubmit}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPin ? t('Ẩn mật khẩu cửa', 'Hide PIN') : t('Hiện mật khẩu cửa', 'Show PIN')}
            hitSlop={HIT_SLOP_8}
            onPress={() => setShowPin((v) => !v)}
            style={[doorModalStyles.eyeBtn, webCursor]}
          >
            <Ionicons name={showPin ? 'eye-off-outline' : 'eye-outline'} size={20} color={th.muted} />
          </Pressable>
        </View>
        {!!error && (
          <View style={[doorModalStyles.errBanner, { backgroundColor: th.dangerBg, borderColor: th.dangerBorder }]} accessibilityLiveRegion="polite">
            <Ionicons name="alert-circle" size={16} color={th.dangerText} />
            <Text style={[doorModalStyles.err, { fontSize: sz(12.5), color: th.dangerText }]}>{error}</Text>
          </View>
        )}
        <View style={doorModalStyles.btnRow}>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [doorModalStyles.cancelBtn, { backgroundColor: th.track }, webCursor, pressed && styles.pressed]}
            onPress={onClose}
          >
            <Text style={[doorModalStyles.cancelText, { color: th.text, fontSize: sz(14) }]}>{t('Hủy', 'Cancel')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [doorModalStyles.unlockBtn, { backgroundColor: th.primary }, webCursor, pressed && styles.pressed]}
            disabled={busy}
            onPress={onSubmit}
          >
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="lock-open-outline" size={17} color="#fff" />}
            <Text style={[doorModalStyles.unlockText, { fontSize: sz(14) }]}>{busy ? t('Đang mở…', 'Unlocking…') : t('Mở cửa', 'Unlock')}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </Animated.View>
  )
}

const doorModalStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(10, 24, 38, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 50,
  },
  card: { width: '100%', maxWidth: 344, borderRadius: 24, padding: 22, borderWidth: 1, alignItems: 'center' },
  closeBtn: { position: 'absolute', top: 14, right: 14, width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  iconWrap: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontWeight: '800', textAlign: 'center' },
  sub: { textAlign: 'center', marginTop: 4, marginBottom: 14, lineHeight: 19 },
  inputRow: { width: '100%', flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 12, minHeight: 52 },
  input: { flex: 1, paddingVertical: 12, fontSize: 18, fontWeight: '800', textAlign: 'center', letterSpacing: 6 },
  eyeBtn: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  errBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8, width: '100%' },
  err: { fontWeight: '700', flex: 1 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 16, width: '100%' },
  cancelBtn: { flex: 1, minHeight: 48, borderRadius: 13, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontWeight: '800' },
  unlockBtn: { flex: 1, minHeight: 48, borderRadius: 13, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  unlockText: { color: '#FFFFFF', fontWeight: '800' },
})

function ChatModal({
  theme: th,
  t,
  sz,
  lang,
  largeMode = false,
  user,
  chatTab,
  botMessages,
  familyChat,
  loading,
  busy,
  onChangeTab,
  onSend,
  onClose,
}) {
  const [draft, setDraft] = useState('')
  const [focused, setFocused] = useState(false)
  const [showVoiceStrip, setShowVoiceStrip] = useState(false)
  const [voiceHint, setVoiceHint] = useState('')
  const listRef = useRef(null)
  const reduceMotion = useReduceMotion()
  const anim = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current

  useEffect(() => {
    if (reduceMotion) {
      anim.setValue(1)
      return
    }
    Animated.spring(anim, {
      toValue: 1,
      friction: 8,
      tension: 92,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start()
  }, [anim, reduceMotion])

  const messages = chatTab === 'bot' ? botMessages : familyChat

  useEffect(() => {
    const id = setTimeout(() => listRef.current?.scrollToEnd?.({ animated: !reduceMotion }), 60)
    return () => clearTimeout(id)
  }, [messages.length, chatTab, reduceMotion])

  const submit = () => {
    if (!draft.trim() || busy) return
    const text = draft
    setDraft('')
    onSend(text, chatTab)
  }

  const quickPrompts =
    lang === 'en'
      ? ['Energy usage today', 'Indoor temperature', 'Home status', 'Turn on light', 'Turn off fan', 'Sleep mode', 'Open door 1234']
      : ['Tiền điện hôm nay', 'Nhiệt độ bao nhiêu?', 'Trạng thái nhà', 'Bật đèn', 'Tắt quạt', 'Đi ngủ', 'Mở cửa 1234']

  return (
    <Animated.View style={[chatStyles.overlay, { opacity: anim }]}>
      <Animated.View
        style={[
          chatStyles.sheet,
          { backgroundColor: th.card, borderColor: th.border },
          cardElevation(th),
          !reduceMotion && {
            transform: [
              {
                translateY: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [28, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={[chatStyles.header, { borderBottomColor: th.borderSoft }]}>
          <View style={[chatStyles.headerIcon, { backgroundColor: th.pillBg }]}>
            <Ionicons name={chatTab === 'bot' ? 'sparkles' : 'people'} size={20} color={th.primaryText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[chatStyles.title, { color: th.text, fontSize: sz(16) }]}>
              {t('Chatbox HomeHub', 'HomeHub Chatbox')}
            </Text>
            <Text style={[chatStyles.sub, { color: th.muted, fontSize: sz(12) }]}>
              {chatTab === 'bot'
                ? t('Hỏi cảm biến & điều khiển thiết bị', 'Ask sensors & control devices')
                : t('Nhắn tin realtime với thành viên nhà', 'Realtime family chat')}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Đóng chatbox', 'Close chatbox')}
            hitSlop={HIT_SLOP_8}
            onPress={onClose}
            style={({ pressed }) => [chatStyles.closeBtn, { backgroundColor: th.track }, webCursor, pressed && styles.pressed]}
          >
            <Ionicons name="close" size={19} color={th.text} />
          </Pressable>
        </View>

        <View style={[chatStyles.tabs, { backgroundColor: th.track }]}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: chatTab === 'bot' }}
            onPress={() => onChangeTab('bot')}
            style={({ pressed }) => [chatStyles.tabBtn, chatTab === 'bot' && [{ backgroundColor: th.card }, cardElevation(th)], webCursor, pressed && styles.pressed]}
          >
            <Ionicons name="sparkles-outline" size={15} color={chatTab === 'bot' ? th.primaryText : th.muted} />
            <Text style={[chatStyles.tabText, { color: th.muted, fontSize: sz(13) }, chatTab === 'bot' && { color: th.text, fontWeight: '800' }]}>
              {t('Trợ lý nhà', 'Assistant')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: chatTab === 'family' }}
            onPress={() => onChangeTab('family')}
            style={({ pressed }) => [chatStyles.tabBtn, chatTab === 'family' && [{ backgroundColor: th.card }, cardElevation(th)], webCursor, pressed && styles.pressed]}
          >
            <Ionicons name="people-outline" size={15} color={chatTab === 'family' ? th.primaryText : th.muted} />
            <Text style={[chatStyles.tabText, { color: th.muted, fontSize: sz(13) }, chatTab === 'family' && { color: th.text, fontWeight: '800' }]}>
              {t('Gia đình', 'Family')}
            </Text>
          </Pressable>
        </View>

        <ScrollView ref={listRef} style={chatStyles.list} contentContainerStyle={chatStyles.listContent} showsVerticalScrollIndicator={false}>
          {chatTab === 'family' && loading && !messages.length ? (
            <View style={{ gap: 10, paddingVertical: 8 }}>
              <SkeletonBox width="72%" height={46} borderRadius={14} color={th.track} />
              <SkeletonBox width="60%" height={42} borderRadius={14} color={th.track} style={{ alignSelf: 'flex-end' }} />
            </View>
          ) : messages.length ? (
            messages.map((m) => {
              const isSelf = chatTab === 'bot' ? m.sender === 'user' : m.senderEmail === user
              return (
                <View key={m.id} style={[chatStyles.msgWrap, isSelf ? chatStyles.msgSelfWrap : chatStyles.msgOtherWrap]}>
                  {!isSelf && (
                    <Text style={[chatStyles.senderLine, { color: th.muted, fontSize: sz(11.5) }]}>
                      {chatTab === 'bot' ? t('Trợ lý HomeHub', 'HomeHub Assistant') : `${m.senderName} · ${m.role}`}
                    </Text>
                  )}
                  <View
                    style={[
                      chatStyles.bubble,
                      isSelf
                        ? { backgroundColor: th.primary }
                        : { backgroundColor: th.cardAlt, borderColor: th.border, borderWidth: 1 },
                    ]}
                  >
                    <Text style={[chatStyles.bubbleText, { fontSize: sz(13.5), color: isSelf ? '#FFFFFF' : th.text }]}>{m.text}</Text>
                    <Text style={[chatStyles.timeText, TABULAR_NUMS, { color: isSelf ? '#E0F2FE' : th.muted }]}>{m.at}</Text>
                  </View>
                </View>
              )
            })
          ) : (
            <Text style={[styles.empty, { color: th.muted, fontSize: sz(13) }]}>
              {t('Chưa có tin nhắn gia đình nào. Hãy gửi lời chào nhé!', 'No family messages yet. Say hello!')}
            </Text>
          )}
        </ScrollView>

        {chatTab === 'bot' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={chatStyles.promptBar} contentContainerStyle={chatStyles.promptContent}>
            {quickPrompts.map((p) => (
              <Pressable
                key={p}
                accessibilityRole="button"
                onPress={() => !busy && onSend(p, 'bot')}
                style={({ pressed, hovered }) => [
                  chatStyles.promptChip,
                  { backgroundColor: th.pillBg, borderColor: th.border },
                  hovered && { opacity: 0.85 },
                  webCursor,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[chatStyles.promptText, { color: th.pillText, fontSize: sz(12) }]}>{p}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {showVoiceStrip && (
          <VoiceQuickStrip
            lang={lang}
            isDark={th.dark}
            largeMode={largeMode}
            channel={chatTab === 'family' ? 'family' : 'assistant'}
            speechSupported={Boolean(getSpeechRecognitionCtor())}
            hintText={voiceHint}
            onSelectPhrase={(phrase) => {
              setDraft(phrase)
              setShowVoiceStrip(false)
            }}
            onClose={() => setShowVoiceStrip(false)}
          />
        )}

        <View style={[chatStyles.inputBar, { borderTopColor: th.borderSoft }]}>
          <VoiceMicButton
            lang={lang}
            isDark={th.dark}
            disabled={busy}
            onInterimTranscript={(txt) => setDraft(txt)}
            onTranscript={(txt) => setDraft(txt)}
            onFallbackToggle={(hint) => {
              setVoiceHint(hint || '')
              setShowVoiceStrip((v) => !v)
            }}
          />
          <View style={[chatStyles.inputWrap, { backgroundColor: th.cardAlt, borderColor: focused ? th.focusRing : th.border }]}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={
                chatTab === 'bot'
                  ? t('Bấm Mic nói hoặc nhắn lệnh (vd: bật đèn)…', 'Tap Mic or type command (e.g. light on)…')
                  : t('Bấm Mic nói hoặc nhắn cho gia đình…', 'Tap Mic or message your family…')
              }
              placeholderTextColor={th.muted}
              style={[chatStyles.input, { color: th.text, fontSize: sz(14) }]}
              onSubmitEditing={submit}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Gửi tin nhắn', 'Send message')}
            disabled={busy || !draft.trim()}
            onPress={submit}
            style={({ pressed }) => [
              chatStyles.sendBtn,
              { backgroundColor: draft.trim() ? th.primary : th.toggleOff },
              webCursor,
              pressed && styles.pressed,
            ]}
          >
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="send" size={18} color="#FFFFFF" />}
          </Pressable>
        </View>
      </Animated.View>
    </Animated.View>
  )
}

const chatStyles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 84,
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 35,
  },
  fabBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  fabBadgeText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(10, 24, 38, 0.54)',
    justifyContent: 'flex-end',
    padding: 12,
    zIndex: 45,
  },
  sheet: {
    width: '100%',
    height: '82%',
    maxHeight: 620,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '800' },
  sub: { marginTop: 1 },
  closeBtn: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 6, marginHorizontal: 14, marginTop: 10, padding: 4, borderRadius: 13 },
  tabBtn: { flex: 1, minHeight: 38, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  tabText: { fontWeight: '700' },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  msgWrap: { maxWidth: '84%' },
  msgSelfWrap: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  msgOtherWrap: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  senderLine: { fontWeight: '700', marginBottom: 3, marginLeft: 4 },
  bubble: { borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9 },
  bubbleText: { lineHeight: 20, fontWeight: '600' },
  timeText: { fontSize: 10.5, marginTop: 4, alignSelf: 'flex-end', fontWeight: '600' },
  promptBar: { maxHeight: 44, flexGrow: 0 },
  promptContent: { paddingHorizontal: 14, gap: 7, alignItems: 'center', paddingVertical: 4 },
  promptChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 99, borderWidth: 1 },
  promptText: { fontWeight: '700' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  inputWrap: { flex: 1, minHeight: 44, borderRadius: 13, borderWidth: 1.5, paddingHorizontal: 12, justifyContent: 'center' },
  input: { paddingVertical: 9, fontWeight: '600' },
  sendBtn: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
})
