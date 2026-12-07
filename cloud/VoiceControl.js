import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'

const USE_NATIVE_DRIVER = Platform.OS !== 'web'
const HIT_SLOP_8 = { top: 8, bottom: 8, left: 8, right: 8 }
const webCursor = Platform.OS === 'web' ? { cursor: 'pointer', transitionDuration: '180ms' } : null

export function getSpeechRecognitionCtor() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

export function isTtsSupported() {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  )
}

export function stopVoiceTts() {
  if (!isTtsSupported()) return
  try {
    window.speechSynthesis.cancel()
  } catch {}
}

export function speakVoiceTts(text, lang = 'vi', onStart, onEnd) {
  if (!isTtsSupported()) return false
  const clean = String(text ?? '').trim()
  if (!clean) return false
  try {
    window.speechSynthesis.cancel()
    const utter = new window.SpeechSynthesisUtterance(clean)
    const targetLocale = lang === 'en' ? 'en-US' : 'vi-VN'
    utter.lang = targetLocale
    utter.rate = 1.02
    utter.pitch = 1
    const voices = window.speechSynthesis.getVoices?.() || []
    const prefix = lang === 'en' ? 'en' : 'vi'
    const matchedVoice =
      voices.find((v) => v.lang?.toLowerCase() === targetLocale.toLowerCase()) ||
      voices.find((v) => v.lang?.toLowerCase().startsWith(prefix))
    if (matchedVoice) utter.voice = matchedVoice
    utter.onstart = () => onStart?.()
    utter.onend = () => onEnd?.()
    utter.onerror = () => onEnd?.()
    window.speechSynthesis.speak(utter)
    return true
  } catch {
    onEnd?.()
    return false
  }
}

function getVoiceTheme(dark) {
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
      micIdleBg: '#0284C7',
      micActiveBg: '#DC2626',
      micRing: 'rgba(56, 189, 248, 0.28)',
      micActiveRing: 'rgba(248, 113, 113, 0.34)',
      replyBg: '#10273B',
      replyBorder: '#0369A1',
      warnBg: '#2E210E',
      warnBorder: '#B45309',
      warnText: '#FCD34D',
      okGreen: '#22C55E',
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
    micIdleBg: '#0369A1',
    micActiveBg: '#DC2626',
    micRing: 'rgba(2, 132, 199, 0.2)',
    micActiveRing: 'rgba(220, 38, 38, 0.24)',
    replyBg: '#F0F9FF',
    replyBorder: '#BAE6FD',
    warnBg: '#FFFBEB',
    warnBorder: '#FCD34D',
    warnText: '#92400E',
    okGreen: '#16A34A',
  }
}

function voiceCardElevation(dark) {
  if (Platform.OS === 'web') {
    return {
      boxShadow: dark
        ? '0 8px 24px rgba(2, 6, 23, 0.42)'
        : '0 4px 16px rgba(12, 74, 110, 0.06), 0 1px 3px rgba(12, 74, 110, 0.04)',
    }
  }
  return {
    shadowColor: dark ? '#000000' : '#0C4A6E',
    shadowOpacity: dark ? 0.3 : 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  }
}

export function getSampleVoiceCommands(lang = 'vi', channel = 'assistant') {
  if (channel === 'family') {
    return lang === 'en'
      ? [
          { label: 'Dinner ready!', text: 'Dinner is ready everyone!', icon: 'restaurant-outline' },
          { label: 'Heading home', text: 'I am heading home in 10 minutes.', icon: 'car-outline' },
          { label: 'Remember the door', text: 'Please remember to lock the main door.', icon: 'lock-closed-outline' },
        ]
      : [
          { label: 'Cả nhà ăn cơm!', text: 'Cả nhà ơi xuống ăn cơm nhé!', icon: 'restaurant-outline' },
          { label: 'Sắp về tới nhà', text: 'Mình sắp về tới nhà trong 10 phút nữa.', icon: 'car-outline' },
          { label: 'Nhớ khóa cửa nhé', text: 'Mọi người ra ngoài nhớ kiểm tra khóa cửa nhé!', icon: 'lock-closed-outline' },
        ]
  }
  return lang === 'en'
    ? [
        { label: 'Turn on light', text: 'Turn on light', icon: 'bulb-outline' },
        { label: 'Turn on fan', text: 'Turn on fan', icon: 'snow-outline' },
        { label: 'Current temperature', text: 'Current temperature', icon: 'thermometer-outline' },
        { label: 'Energy usage today', text: 'Energy usage today', icon: 'flash-outline' },
        { label: 'Sleep mode', text: 'Sleep mode', icon: 'moon-outline' },
        { label: 'Turn off all', text: 'Turn off all', icon: 'power-outline' },
      ]
    : [
        { label: 'Bật đèn', text: 'Bật đèn', icon: 'bulb-outline' },
        { label: 'Bật quạt', text: 'Bật quạt', icon: 'snow-outline' },
        { label: 'Nhiệt độ hiện tại', text: 'Nhiệt độ hiện tại', icon: 'thermometer-outline' },
        { label: 'Tiền điện hôm nay', text: 'Tiền điện hôm nay', icon: 'flash-outline' },
        { label: 'Đi ngủ', text: 'Đi ngủ', icon: 'moon-outline' },
        { label: 'Tắt hết', text: 'Tắt hết', icon: 'power-outline' },
      ]
}

function mapSpeechError(code, lang = 'vi') {
  const en = lang === 'en'
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return en
      ? 'Microphone permission denied. Tap any quick voice chip below to test commands instantly.'
      : 'Trình duyệt chưa cấp quyền Micro. Hãy chạm các câu lệnh giọng nói mẫu bên dưới để điều khiển ngay.'
  }
  if (code === 'no-speech') {
    return en
      ? 'No speech detected. Tap the Mic again or pick a sample command below.'
      : 'Chưa nghe rõ giọng nói. Hãy bấm Mic nói lại hoặc chạm câu lệnh mẫu bên dưới.'
  }
  if (code === 'audio-capture') {
    return en
      ? 'No microphone device found. Use the quick voice chips below to simulate voice commands.'
      : 'Không tìm thấy thiết bị Micro. Bạn có thể chạm câu lệnh mẫu bên dưới để giả lập giọng nói.'
  }
  return en
    ? 'Voice recognition interrupted. You can still tap any quick voice command chip below.'
    : 'Nhận diện giọng nói bị gián đoạn. Bạn vẫn có thể chạm nhanh các câu lệnh mẫu bên dưới.'
}

export const VoiceQuickStrip = memo(function VoiceQuickStrip({
  lang = 'vi',
  isDark = false,
  largeMode = false,
  channel = 'assistant',
  speechSupported = false,
  hintText = '',
  onSelectPhrase,
  onClose,
}) {
  const th = useMemo(() => getVoiceTheme(isDark), [isDark])
  const t = (vi, en) => (lang === 'en' ? en : vi)
  const sz = (b) => (largeMode ? b + 2.5 : b)
  const samples = useMemo(() => getSampleVoiceCommands(lang, channel), [lang, channel])

  return (
    <View style={[styles.quickStripWrap, { backgroundColor: th.cardAlt, borderTopColor: th.borderSoft }]}>
      <View style={styles.quickStripHead}>
        <View style={styles.quickStripTitleRow}>
          <Ionicons name="mic-circle" size={16} color={th.primaryText} />
          <Text style={[styles.quickStripTitle, { color: th.text, fontSize: sz(12) }]} numberOfLines={2}>
            {hintText ||
              (speechSupported
                ? t('Chọn nhanh câu nói mẫu (vi-VN):', 'Quick voice dictation phrases:')
                : t(
                    'Trình duyệt này chưa hỗ trợ Web Speech API — chọn nhanh câu lệnh giọng nói:',
                    'Web Speech API unavailable here — tap a quick voice phrase:'
                  ))}
          </Text>
        </View>
        {onClose && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Đóng gợi ý giọng nói', 'Close voice dictation bar')}
            hitSlop={HIT_SLOP_8}
            onPress={onClose}
            style={[styles.miniCloseBtn, webCursor]}
          >
            <Ionicons name="close" size={16} color={th.muted} />
          </Pressable>
        )}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickStripChips}>
        {samples.map((item) => (
          <Pressable
            key={item.text}
            accessibilityRole="button"
            accessibilityLabel={`${t('Nói mẫu', 'Voice sample')}: ${item.label}`}
            onPress={() => onSelectPhrase?.(item.text)}
            style={({ pressed, hovered }) => [
              styles.sampleChip,
              { backgroundColor: th.pillBg, borderColor: th.border },
              hovered && { opacity: 0.88 },
              webCursor,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name={item.icon} size={13} color={th.pillText} />
            <Text style={[styles.sampleChipText, { color: th.pillText, fontSize: sz(12) }]}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
})

export const VoiceMicButton = memo(function VoiceMicButton({
  lang = 'vi',
  isDark = false,
  disabled = false,
  onTranscript,
  onInterimTranscript,
  onFallbackToggle,
}) {
  const th = useMemo(() => getVoiceTheme(isDark), [isDark])
  const t = (vi, en) => (lang === 'en' ? en : vi)
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef(null)
  const latestTextRef = useRef('')
  const deliveredRef = useRef(false)
  const pulse = useRef(new Animated.Value(0)).current

  const SpeechCtor = getSpeechRecognitionCtor()
  const speechSupported = Boolean(SpeechCtor)

  useEffect(() => {
    if (!listening) {
      pulse.setValue(0)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(pulse, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [listening, pulse])

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.()
      } catch {}
    }
  }, [])

  const toggleMic = () => {
    if (disabled) return
    if (!SpeechCtor) {
      onFallbackToggle?.(
        t(
          'Trình duyệt/thiết bị chưa hỗ trợ Web Speech API — chạm câu mẫu bên dưới để nhập giọng nói.',
          'Web Speech API unavailable on this browser/device — tap a quick phrase below.'
        )
      )
      return
    }

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {}
      setListening(false)
      return
    }

    try {
      const rec = new SpeechCtor()
      recognitionRef.current = rec
      latestTextRef.current = ''
      deliveredRef.current = false
      rec.lang = lang === 'en' ? 'en-US' : 'vi-VN'
      rec.continuous = false
      rec.interimResults = true

      rec.onstart = () => {
        setListening(true)
      }

      rec.onresult = (event) => {
        let finalTranscript = ''
        let interimTranscript = ''
        for (let i = event.resultIndex || 0; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || ''
          if (event.results[i].isFinal) finalTranscript += piece
          else interimTranscript += piece
        }
        const combined = (finalTranscript || interimTranscript).trim()
        if (combined) latestTextRef.current = combined
        if (interimTranscript.trim()) {
          onInterimTranscript?.(interimTranscript.trim())
        }
        if (finalTranscript.trim()) {
          deliveredRef.current = true
          onTranscript?.(finalTranscript.trim())
        }
      }

      rec.onerror = (err) => {
        setListening(false)
        const code = err?.error || ''
        if (code && code !== 'aborted') {
          onFallbackToggle?.(mapSpeechError(code, lang))
        }
      }

      rec.onend = () => {
        setListening(false)
        if (!deliveredRef.current && latestTextRef.current) {
          deliveredRef.current = true
          onTranscript?.(latestTextRef.current)
        }
      }

      rec.start()
    } catch {
      setListening(false)
      onFallbackToggle?.(
        t(
          'Không thể khởi động Micro trực tiếp — chạm câu mẫu bên dưới để nhập nhanh.',
          'Could not start microphone — tap a quick voice phrase below.'
        )
      )
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        listening
          ? t('Đang nghe giọng nói, bấm để dừng', 'Listening, tap to stop')
          : speechSupported
            ? t('Nhập bằng giọng nói (Mic)', 'Dictate by voice (Mic)')
            : t('Mở gợi ý nhập giọng nói nhanh', 'Open quick voice dictation')
      }
      accessibilityState={{ busy: listening }}
      disabled={disabled}
      onPress={toggleMic}
      style={({ pressed, hovered }) => [
        styles.compactMicBtn,
        {
          backgroundColor: listening ? th.micActiveBg : th.pillBg,
          borderColor: listening ? th.micActiveBg : th.border,
        },
        hovered && !listening && { backgroundColor: th.hoverCard },
        disabled && { opacity: 0.5 },
        webCursor,
        pressed && styles.pressed,
      ]}
    >
      {listening && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.compactMicPulse,
            {
              backgroundColor: th.micActiveRing,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.9] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.24] }) }],
            },
          ]}
        />
      )}
      <Ionicons
        name={listening ? 'stop' : speechSupported ? 'mic' : 'mic-outline'}
        size={19}
        color={listening ? '#FFFFFF' : th.primaryText}
      />
    </Pressable>
  )
})

const VoiceControl = memo(function VoiceControl({
  mode = 'card',
  token = '',
  apiBaseUrl = '',
  lang = 'vi',
  isDark = false,
  largeMode = false,
  onCommandExecuted,
  onBotExchange,
  ...rest
}) {
  if (mode === 'mic') {
    return <VoiceMicButton lang={lang} isDark={isDark} {...rest} />
  }

  const th = useMemo(() => getVoiceTheme(isDark), [isDark])
  const t = useCallback((vi, en) => (lang === 'en' ? en : vi), [lang])
  const sz = (b) => (largeMode ? b + 3 : b)

  const SpeechCtor = getSpeechRecognitionCtor()
  const speechSupported = Boolean(SpeechCtor)
  const ttsAvailable = isTtsSupported()

  const [listening, setListening] = useState(false)
  const [interimText, setInterimText] = useState('')
  const [lastSpoken, setLastSpoken] = useState('')
  const [botReply, setBotReply] = useState(null)
  const [busy, setBusy] = useState(false)
  const [ttsEnabled, setTtsEnabled] = useState(true)
  const [speaking, setSpeaking] = useState(false)
  const [hintMsg, setHintMsg] = useState('')
  const [showCustomSim, setShowCustomSim] = useState(!speechSupported)
  const [customPhrase, setCustomPhrase] = useState('')

  const recognitionRef = useRef(null)
  const latestTranscriptRef = useRef('')
  const sentFinalRef = useRef(false)
  const ttsEnabledRef = useRef(ttsEnabled)
  ttsEnabledRef.current = ttsEnabled

  const ringAnim = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!listening) {
      ringAnim.setValue(0)
      return
    }
    const loop = Animated.loop(
      Animated.timing(ringAnim, {
        toValue: 1,
        duration: 1350,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    )
    loop.start()
    return () => loop.stop()
  }, [listening, ringAnim])

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort?.()
      } catch {}
      stopVoiceTts()
    }
  }, [])

  const toggleTts = () => {
    setTtsEnabled((prev) => {
      const next = !prev
      if (!next) {
        stopVoiceTts()
        setSpeaking(false)
      }
      return next
    })
  }

  const runVoiceCommand = useCallback(
    async (rawPhrase) => {
      const clean = String(rawPhrase ?? '').trim()
      if (!clean || busy) return
      setLastSpoken(clean)
      setInterimText('')
      setHintMsg('')
      setBusy(true)

      const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      try {
        const headers = { 'Content-Type': 'application/json' }
        if (token) headers.Authorization = `Bearer ${token}`
        const res = await fetch(`${apiBaseUrl}/api/chat`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ channel: 'assistant', mode: 'bot', text: clean, lang }),
        })
        const data = await res.json()
        if (!res.ok) {
          throw new Error(data?.error || t('Không thể gửi lệnh giọng nói.', 'Could not send voice command.'))
        }

        const replyText =
          data?.reply?.text ||
          data?.message ||
          t('Đã thực hiện yêu cầu giọng nói của bạn.', 'Processed your voice request.')
        const executedCommand = data?.reply?.executedCommand || null

        setBotReply({
          text: replyText,
          executedCommand,
          at: nowStr,
          isError: false,
        })

        onBotExchange?.({
          userText: clean,
          replyText,
          executedCommand,
          at: nowStr,
        })

        if (ttsEnabledRef.current && ttsAvailable) {
          speakVoiceTts(
            replyText,
            lang,
            () => setSpeaking(true),
            () => setSpeaking(false)
          )
        }

        // Refresh latest home state after command execution so Home & Energy stay in sync
        if (token && apiBaseUrl !== undefined) {
          setTimeout(async () => {
            try {
              const stRes = await fetch(`${apiBaseUrl}/api/state`, {
                headers: { Authorization: `Bearer ${token}` },
              })
              if (stRes.ok) {
                const stData = await stRes.json()
                onCommandExecuted?.(executedCommand, stData && stData.available !== false ? stData : null)
                return
              }
            } catch {}
            onCommandExecuted?.(executedCommand, null)
          }, 220)
        } else {
          onCommandExecuted?.(executedCommand, null)
        }
      } catch (err) {
        setBotReply({
          text: err?.message || t('Lỗi kết nối trợ lý giọng nói.', 'Voice assistant connection error.'),
          executedCommand: null,
          at: nowStr,
          isError: true,
        })
      } finally {
        setBusy(false)
      }
    },
    [apiBaseUrl, busy, lang, onBotExchange, onCommandExecuted, t, token, ttsAvailable]
  )

  const handleMicPress = () => {
    if (busy) return
    stopVoiceTts()
    setSpeaking(false)

    if (!SpeechCtor) {
      setShowCustomSim(true)
      setHintMsg(
        t(
          'Trình duyệt hoặc thiết bị hiện tại chưa hỗ trợ Web Speech API. Bạn có thể chạm câu lệnh mẫu hoặc nhập câu lệnh giả lập bên dưới!',
          'Web Speech API is not supported in this browser/device. Tap any sample voice chip or simulate a spoken command below!'
        )
      )
      return
    }

    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {}
      setListening(false)
      return
    }

    try {
      const rec = new SpeechCtor()
      recognitionRef.current = rec
      latestTranscriptRef.current = ''
      sentFinalRef.current = false
      rec.lang = lang === 'en' ? 'en-US' : 'vi-VN'
      rec.continuous = false
      rec.interimResults = true

      rec.onstart = () => {
        setListening(true)
        setInterimText('')
        setHintMsg('')
      }

      rec.onresult = (event) => {
        let finalPart = ''
        let interimPart = ''
        for (let i = event.resultIndex || 0; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || ''
          if (event.results[i].isFinal) finalPart += piece
          else interimPart += piece
        }
        const combined = (finalPart || interimPart).trim()
        if (combined) latestTranscriptRef.current = combined
        if (interimPart.trim()) {
          setInterimText(interimPart.trim())
        }
        if (finalPart.trim()) {
          sentFinalRef.current = true
          setListening(false)
          runVoiceCommand(finalPart.trim())
        }
      }

      rec.onerror = (event) => {
        setListening(false)
        const code = event?.error || ''
        if (code && code !== 'aborted') {
          setHintMsg(mapSpeechError(code, lang))
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
            setShowCustomSim(true)
          }
        }
      }

      rec.onend = () => {
        setListening(false)
        if (!sentFinalRef.current && latestTranscriptRef.current) {
          sentFinalRef.current = true
          runVoiceCommand(latestTranscriptRef.current)
        }
      }

      rec.start()
    } catch {
      setListening(false)
      setShowCustomSim(true)
      setHintMsg(
        t(
          'Không thể bật Micro trực tiếp. Hãy dùng các thẻ câu lệnh giọng nói nhanh bên dưới.',
          'Could not start microphone directly. Use the quick voice command chips below.'
        )
      )
    }
  }

  const submitCustomSim = () => {
    if (!customPhrase.trim() || busy) return
    const phrase = customPhrase.trim()
    setCustomPhrase('')
    runVoiceCommand(phrase)
  }

  const samples = useMemo(() => getSampleVoiceCommands(lang, 'assistant'), [lang])
  const localeBadge = lang === 'en' ? 'en-US' : 'vi-VN'

  return (
    <View style={[styles.card, { backgroundColor: th.card, borderColor: th.border }, voiceCardElevation(th.dark)]}>
      {/* Header Row: Voice Assistant Identity + TTS Speaker Toggle */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={[styles.headerBadgeIcon, { backgroundColor: listening ? `${th.micActiveBg}20` : th.pillBg }]}>
            <Ionicons
              name={listening ? 'radio' : 'mic'}
              size={19}
              color={listening ? th.micActiveBg : th.primaryText}
            />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.titleWithBadge}>
              <Text style={[styles.cardTitle, { color: th.text, fontSize: sz(15) }]}>
                {t('Trợ lý Giọng nói', 'Voice Assistant')}
              </Text>
              <View
                style={[
                  styles.supportPill,
                  { backgroundColor: speechSupported ? th.pillBg : th.track },
                ]}
              >
                <View
                  style={[
                    styles.supportDot,
                    { backgroundColor: listening ? th.micActiveBg : speechSupported ? th.okGreen : '#F59E0B' },
                  ]}
                />
                <Text style={[styles.supportPillText, { color: speechSupported ? th.pillText : th.muted }]}>
                  {speechSupported ? localeBadge : t('Giả lập nhanh', 'Quick Sim')}
                </Text>
              </View>
            </View>
            <Text style={[styles.cardSubtitle, { color: th.muted, fontSize: sz(12) }]} numberOfLines={1}>
              {listening
                ? t('Đang lắng nghe câu lệnh của bạn…', 'Listening for your voice command…')
                : speechSupported
                  ? t('Nhấn Mic để nói hoặc chạm lệnh nhanh', 'Tap Mic to speak or tap a quick command')
                  : t('Chạm câu lệnh mẫu để điều khiển tức thì', 'Tap a sample command to control instantly')}
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: ttsEnabled }}
          accessibilityLabel={
            ttsEnabled
              ? t('Đang bật đọc phản hồi giọng nói (TTS). Bấm để tắt tiếng', 'TTS voice readout enabled. Tap to mute')
              : t('Đang tắt đọc phản hồi giọng nói (TTS). Bấm để bật tiếng', 'TTS voice readout muted. Tap to unmute')
          }
          hitSlop={HIT_SLOP_8}
          onPress={toggleTts}
          style={({ pressed, hovered }) => [
            styles.ttsBtn,
            {
              backgroundColor: ttsEnabled ? th.pillBg : th.track,
              borderColor: ttsEnabled ? th.border : th.borderSoft,
            },
            hovered && { opacity: 0.88 },
            webCursor,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={ttsEnabled ? (speaking ? 'volume-high' : 'volume-medium') : 'volume-mute'}
            size={16}
            color={ttsEnabled ? th.primaryText : th.muted}
          />
          <Text style={[styles.ttsBtnText, { color: ttsEnabled ? th.primaryText : th.muted, fontSize: sz(11.5) }]}>
            {ttsEnabled ? t('Đọc', 'TTS') : t('Tắt loa', 'Muted')}
          </Text>
        </Pressable>
      </View>

      {/* Centerpiece: Pulsing Mic Button + Live Interim / Spoken Preview */}
      <View style={[styles.micStage, { backgroundColor: th.cardAlt, borderColor: th.borderSoft }]}>
        <View style={styles.micOrbContainer}>
          {listening && (
            <>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.pulseRing,
                  {
                    backgroundColor: th.micActiveRing,
                    opacity: ringAnim.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }),
                    transform: [{ scale: ringAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] }) }],
                  },
                ]}
              />
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.pulseRing,
                  {
                    backgroundColor: th.micActiveRing,
                    opacity: ringAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.4, 0.65, 0] }),
                    transform: [{ scale: ringAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.42] }) }],
                  },
                ]}
              />
            </>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              listening
                ? t('Đang thu âm giọng nói, nhấn để dừng', 'Recording voice command, tap to stop')
                : t('Nhấn để điều khiển nhà bằng giọng nói', 'Tap to control smart home by voice')
            }
            accessibilityState={{ busy: listening || busy }}
            onPress={handleMicPress}
            style={({ pressed, hovered }) => [
              styles.bigMicBtn,
              { backgroundColor: listening ? th.micActiveBg : th.micIdleBg },
              hovered && !listening && { backgroundColor: '#0284C7' },
              webCursor,
              pressed && styles.pressed,
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name={listening ? 'stop' : 'mic'} size={26} color="#FFFFFF" />
            )}
          </Pressable>
        </View>

        <View style={styles.stageTextCol}>
          <Text style={[styles.stageHeadline, { color: listening ? th.micActiveBg : th.text, fontSize: sz(13.5) }]}>
            {busy
              ? t('Đang xử lý câu lệnh…', 'Processing command…')
              : listening
                ? t('Hãy nói câu lệnh của bạn…', 'Speak your command now…')
                : speechSupported
                  ? t('Nhấn nút Mic để bắt đầu nói', 'Tap the Mic button to speak')
                  : t('Chế độ Giọng nói Nhanh (Mọi trình duyệt)', 'Quick Voice Mode (All Browsers)')}
          </Text>

          {interimText ? (
            <View style={[styles.transcriptPill, { backgroundColor: th.pillBg }]}>
              <Ionicons name="pulse" size={14} color={th.primaryText} />
              <Text style={[styles.transcriptLive, { color: th.primaryText, fontSize: sz(13) }]}>
                “{interimText}…”
              </Text>
            </View>
          ) : lastSpoken ? (
            <Text style={[styles.lastSpokenText, { color: th.muted, fontSize: sz(12.5) }]} numberOfLines={2}>
              {t('Bạn vừa nói:', 'You said:')}{' '}
              <Text style={{ color: th.text, fontWeight: '700' }}>“{lastSpoken}”</Text>
            </Text>
          ) : (
            <Text style={[styles.stageHint, { color: th.muted, fontSize: sz(12) }]} numberOfLines={2}>
              {t(
                'Thử nói: "Bật đèn", "Tiền điện hôm nay", "Nhiệt độ hiện tại", "Đi ngủ"',
                'Try saying: "Turn on light", "Energy usage today", "Current temperature"'
              )}
            </Text>
          )}
        </View>
      </View>

      {/* Browser / Mic Hint Banner when Web Speech is unavailable or blocked */}
      {(!speechSupported || !!hintMsg) && (
        <View style={[styles.supportBanner, { backgroundColor: th.warnBg, borderColor: th.warnBorder }]}>
          <Ionicons name="information-circle" size={16} color={th.warnText} style={{ marginTop: 1 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.supportBannerText, { color: th.warnText, fontSize: sz(12) }]}>
              {hintMsg ||
                t(
                  'Trình duyệt hiện tại không có Web Speech API (khuyên dùng Chrome/Edge để thu micro trực tiếp). Bạn có thể chạm các câu lệnh mẫu hoặc nhập giả lập giọng nói bên dưới.',
                  'Web Speech API is not built into this browser (use Chrome/Edge for live mic). Tap any sample voice chip or simulate voice input below.'
                )}
            </Text>
          </View>
        </View>
      )}

      {/* One-Tap Sample Voice Command Chips (always interactive & testable!) */}
      <View style={styles.chipsSection}>
        <View style={styles.chipsHeader}>
          <Text style={[styles.chipsLabel, { color: th.muted, fontSize: sz(11.5) }]}>
            {t('CÂU LỆNH GIỌNG NÓI NHANH', 'QUICK VOICE COMMANDS')}
          </Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={HIT_SLOP_8}
            onPress={() => setShowCustomSim((v) => !v)}
            style={[styles.simToggleLink, webCursor]}
          >
            <Ionicons name={showCustomSim ? 'chevron-up' : 'keypad-outline'} size={13} color={th.primaryText} />
            <Text style={[styles.simToggleText, { color: th.primaryText, fontSize: sz(11.5) }]}>
              {showCustomSim ? t('Ẩn ô nhập', 'Hide input') : t('Giả lập câu nói', 'Simulate phrase')}
            </Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
          {samples.map((item) => (
            <Pressable
              key={item.text}
              accessibilityRole="button"
              accessibilityLabel={`${t('Lệnh giọng nói', 'Voice command')}: ${item.label}`}
              disabled={busy}
              onPress={() => runVoiceCommand(item.text)}
              style={({ pressed, hovered }) => [
                styles.sampleChip,
                { backgroundColor: th.pillBg, borderColor: th.border },
                hovered && !busy && { backgroundColor: th.hoverCard },
                busy && { opacity: 0.6 },
                webCursor,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name={item.icon} size={14} color={th.pillText} />
              <Text style={[styles.sampleChipText, { color: th.pillText, fontSize: sz(12.5) }]}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Optional Voice Simulation Input Sheet (auto-shown on unsupported browsers or toggled) */}
      {showCustomSim && (
        <View style={[styles.simRow, { backgroundColor: th.cardAlt, borderColor: th.border }]}>
          <Ionicons name="mic-outline" size={17} color={th.primaryText} />
          <TextInput
            value={customPhrase}
            onChangeText={setCustomPhrase}
            placeholder={t('Nhập câu nói giả lập (vd: bật quạt lên, tiền điện)…', 'Type simulated voice phrase (e.g. turn on fan)…')}
            placeholderTextColor={th.muted}
            style={[styles.simInput, { color: th.text, fontSize: sz(13) }]}
            onSubmitEditing={submitCustomSim}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Gửi câu lệnh giọng nói giả lập', 'Send simulated voice command')}
            disabled={busy || !customPhrase.trim()}
            onPress={submitCustomSim}
            style={({ pressed }) => [
              styles.simSendBtn,
              { backgroundColor: customPhrase.trim() ? th.primary : th.track },
              webCursor,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="arrow-up" size={16} color={customPhrase.trim() ? '#FFFFFF' : th.muted} />
          </Pressable>
        </View>
      )}

      {/* Instant Assistant Reply Bubble */}
      {botReply && (
        <View
          accessibilityLiveRegion="polite"
          style={[
            styles.replyBox,
            {
              backgroundColor: botReply.isError ? th.warnBg : th.replyBg,
              borderColor: botReply.isError ? th.warnBorder : th.replyBorder,
            },
          ]}
        >
          <View style={styles.replyHeader}>
            <View style={styles.replyTitleWrap}>
              <Ionicons
                name={botReply.isError ? 'alert-circle' : 'sparkles'}
                size={15}
                color={botReply.isError ? th.warnText : th.primaryText}
              />
              <Text
                style={[
                  styles.replyAuthor,
                  { color: botReply.isError ? th.warnText : th.primaryText, fontSize: sz(12) },
                ]}
              >
                {t('Phản hồi Trợ lý HomeHub', 'HomeHub Assistant Reply')} · {botReply.at}
              </Text>
            </View>
            {ttsAvailable && !botReply.isError && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Đọc lại câu trả lời', 'Replay voice response')}
                hitSlop={HIT_SLOP_8}
                onPress={() =>
                  speakVoiceTts(
                    botReply.text,
                    lang,
                    () => setSpeaking(true),
                    () => setSpeaking(false)
                  )
                }
                style={[styles.replayBtn, webCursor]}
              >
                <Ionicons name="volume-high-outline" size={15} color={th.primaryText} />
              </Pressable>
            )}
          </View>
          <Text style={[styles.replyText, { color: th.text, fontSize: sz(13.5) }]}>{botReply.text}</Text>
          {botReply.executedCommand && (
            <View style={[styles.execBadge, { backgroundColor: th.card, borderColor: th.border }]}>
              <Ionicons name="checkmark-circle" size={14} color={th.okGreen} />
              <Text style={[styles.execBadgeText, { color: th.text, fontSize: sz(11.5) }]}>
                {t('Đã gửi lệnh:', 'Command sent:')} {botReply.executedCommand.device.toUpperCase()} →{' '}
                {botReply.executedCommand.value}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  )
})

export default VoiceControl

const styles = StyleSheet.create({
  pressed: { opacity: 0.84, transform: [{ scale: 0.985 }] },
  card: {
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerBadgeIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  cardTitle: {
    fontWeight: '800',
  },
  supportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 99,
  },
  supportDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  supportPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  cardSubtitle: {
    marginTop: 2,
    fontWeight: '500',
  },
  ttsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1,
  },
  ttsBtnText: {
    fontWeight: '800',
  },
  micStage: {
    marginTop: 13,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  micOrbContainer: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 54,
    height: 54,
    borderRadius: 27,
  },
  bigMicBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageTextCol: {
    flex: 1,
    gap: 4,
  },
  stageHeadline: {
    fontWeight: '800',
  },
  stageHint: {
    lineHeight: 17,
    fontWeight: '500',
  },
  transcriptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  transcriptLive: {
    fontWeight: '700',
    fontStyle: 'italic',
  },
  lastSpokenText: {
    lineHeight: 18,
    fontWeight: '600',
  },
  supportBanner: {
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  supportBannerText: {
    lineHeight: 17,
    fontWeight: '600',
  },
  chipsSection: {
    marginTop: 12,
  },
  chipsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  chipsLabel: {
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  simToggleLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  simToggleText: {
    fontWeight: '700',
  },
  chipsRow: {
    gap: 7,
    paddingRight: 4,
  },
  sampleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
  },
  sampleChipText: {
    fontWeight: '700',
  },
  simRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 13,
    borderWidth: 1,
    paddingLeft: 11,
    paddingRight: 6,
    minHeight: 44,
  },
  simInput: {
    flex: 1,
    paddingVertical: 8,
    fontWeight: '600',
  },
  simSendBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyBox: {
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 5,
  },
  replyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  replyTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  replyAuthor: {
    fontWeight: '800',
  },
  replayBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyText: {
    lineHeight: 20,
    fontWeight: '600',
  },
  execBadge: {
    marginTop: 3,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
  },
  execBadgeText: {
    fontWeight: '700',
  },
  compactMicBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  compactMicPulse: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 13,
  },
  quickStripWrap: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 6,
  },
  quickStripHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickStripTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  quickStripTitle: {
    fontWeight: '700',
    flex: 1,
  },
  miniCloseBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickStripChips: {
    gap: 7,
    paddingVertical: 2,
  },
})
