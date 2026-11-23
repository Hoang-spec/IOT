import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { Buffer } from 'buffer'
import mqtt from 'mqtt'

global.Buffer = global.Buffer || Buffer

const DEFAULT_TOPIC = 'nhathongminh/esp32-ec2d91386fb37524'
const DEFAULT_URL = process.env.EXPO_PUBLIC_MQTT_URL || 'ws://192.168.1.139:5173/mqtt'
const DEFAULT_API = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.1.139:5173'
const modes = { AUTO: 'Tự động', ON: 'Bật', OFF: 'Tắt' }
const scenes = { 'Ở nhà': [['lamp', 'AUTO'], ['fan', 'AUTO']], 'Đi vắng': [['lamp', 'OFF'], ['fan', 'OFF'], ['door', 'CLOSE']], 'Ban đêm': [['lamp', 'AUTO'], ['fan', 'OFF']], 'Thư giãn': [['lamp', 'ON'], ['fan', 'AUTO']] }

export default function App() {
  const clientRef = useRef(null)
  const [url, setUrl] = useState(DEFAULT_URL)
  const [topic, setTopic] = useState(DEFAULT_TOPIC)
  const [connected, setConnected] = useState(false)
  const [state, setState] = useState(null)
  const [logs, setLogs] = useState([])
  const [selectedScene, setSelectedScene] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [activeTab, setActiveTab] = useState('home')
  const [authMode, setAuthMode] = useState('login')
  const [user, setUser] = useState(null)
  const [authToken, setAuthToken] = useState('')
  const [paired, setPaired] = useState(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')

  const addLog = (message) => setLogs((items) => [{ message, time: new Date().toLocaleTimeString('vi-VN') }, ...items].slice(0, 8))
  const connect = () => {
    clientRef.current?.end(true)
    const client = mqtt.connect(url.trim(), { reconnectPeriod: 3000, connectTimeout: 7000, keepalive: 20, queueQoSZero: false })
    clientRef.current = client
    client.on('connect', () => { setConnected(true); client.subscribe(`${topic}/state`); addLog('Đã kết nối tới broker') })
    client.on('close', () => setConnected(false))
    client.on('error', (error) => { setConnected(false); addLog(`Lỗi kết nối: ${error.message || 'không xác định'}`) })
    client.on('message', (incoming, payload) => {
      if (incoming !== `${topic}/state`) return
      try { setState(JSON.parse(payload.toString())) } catch { addLog('Gói trạng thái không hợp lệ') }
    })
  }
  useEffect(() => () => clientRef.current?.end(true), [])
  const publish = (device, value) => {
    if (!connected) { Alert.alert('Chưa kết nối', 'Hãy nhập đúng địa chỉ broker rồi bấm Kết nối.'); return }
    clientRef.current.publish(`${topic}/cmd/${device}`, value)
    addLog(`Đã gửi ${device}: ${value}`)
  }
  const applyScene = (name) => { scenes[name].forEach(([device, value]) => publish(device, value)); setSelectedScene(name); addLog(`Áp dụng ngữ cảnh ${name}`) }
  const statusText = connected ? (state ? 'ESP32 đang hoạt động' : 'Broker đã kết nối · Đang chờ ESP32') : 'Chưa kết nối broker'
  const sensor = useMemo(() => state || {}, [state])

  const apiPost = async (path, body, token = authToken) => {
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    const response = await fetch(DEFAULT_API + path, { method: 'POST', headers, body: JSON.stringify(body) })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Không thể kết nối máy chủ.')
    return data
  }
  const authenticate = async (email, password) => {
    setAuthBusy(true); setAuthError('')
    try { const data = await apiPost(authMode === 'login' ? '/api/login' : '/api/register', { email, password }); setUser(data.email); setAuthToken(data.accessToken); if (authMode === 'register') setAuthMode('login') }
    catch (error) { setAuthError(error.message) } finally { setAuthBusy(false) }
  }
  const pairHome = async (code) => {
    setAuthBusy(true); setAuthError('')
    try { const data = await apiPost('/api/pair', { code }, authToken); setPaired(data); setTopic(data.topic); setUser(user) }
    catch (error) { setAuthError(error.message) } finally { setAuthBusy(false) }
  }

  if (!user) return <AuthGate mode={authMode} busy={authBusy} error={authError} onSubmit={authenticate} onModeChange={(mode) => { setAuthMode(mode); setAuthError('') }} />
  if (!paired) return <PairGate busy={authBusy} error={authError} onSubmit={pairHome} onLogout={() => setUser(null)} />

  return <SafeAreaView style={styles.safe}><StatusBar style="dark" /><ScrollView contentContainerStyle={styles.page}>
    <View style={styles.header}><View><Text style={styles.kicker}>HOMEHUB · SMART LIVING</Text><Text style={styles.title}>Xin chào, chủ nhà ✳</Text><Text style={styles.subtitle}>Điều khiển ngôi nhà từ điện thoại.</Text></View><Pressable style={styles.settingsButton} onPress={() => setShowSettings(!showSettings)}><Text style={styles.settingsText}>⚙</Text></Pressable></View>
    <View style={styles.status}><View style={[styles.dot, connected && styles.dotOn]} /><Text style={styles.statusText}>{statusText}</Text><Pressable onPress={connect}><Text style={styles.refresh}>↻</Text></Pressable></View>
    {showSettings && <View style={styles.settings}><Text style={styles.label}>Địa chỉ WebSocket MQTT</Text><TextInput value={url} onChangeText={setUrl} autoCapitalize="none" style={styles.input} placeholder="ws://192.168.x.x:5173/mqtt"/><Text style={styles.label}>HOME_TOPIC</Text><TextInput value={topic} onChangeText={setTopic} autoCapitalize="none" style={styles.input}/><Pressable style={styles.connectButton} onPress={connect}><Text style={styles.connectText}>Kết nối</Text></Pressable></View>}
    <View style={[styles.hero, activeTab !== 'home' && styles.hidden]}><Text style={styles.heroKicker}>NGÔI NHÀ THÔNG MINH</Text><Text style={styles.heroTitle}>Mọi thứ trong nhà,{ '\n' }<Text style={styles.italic}>trong tầm tay.</Text></Text><Text style={styles.heroCopy}>Theo dõi cảm biến và điều khiển thiết bị theo thời gian thực.</Text></View>
    <Section visible={activeTab === 'home'} title="MÔI TRƯỜNG TRONG NHÀ" caption="Cập nhật trực tiếp"><View style={styles.grid}>{[['Nhiệt độ', sensor.temperature, '°C', '☼'], ['Độ ẩm', sensor.humidity, '%', '♧'], ['Ánh sáng', sensor.light, 'ADC', '✺'], ['Chuyển động', state ? (sensor.motion ? 'Phát hiện' : 'Yên tĩnh') : '—', '', '◎']].map(([label, value, unit, icon]) => <View style={styles.sensor} key={label}><Text style={styles.sensorIcon}>{icon}</Text><Text style={styles.sensorLabel}>{label}</Text><Text style={styles.sensorValue}>{value ?? '—'}<Text style={styles.unit}> {unit}</Text></Text></View>)}</View></Section>
    <Section visible={activeTab === 'home' || activeTab === 'automation'} title="NGỮ CẢNH SỐNG" caption="Điều khiển nhanh"><View style={styles.sceneGrid}>{Object.keys(scenes).map((name) => <Pressable key={name} onPress={() => applyScene(name)} style={[styles.scene, selectedScene === name && styles.sceneSelected]}><Text style={styles.sceneIcon}>{name === 'Ở nhà' ? '⌂' : name === 'Đi vắng' ? '◇' : name === 'Ban đêm' ? '☾' : '✦'}</Text><Text style={styles.sceneName}>{name}</Text><Text style={styles.sceneHint}>{name === 'Đi vắng' ? 'Tắt & khóa' : 'Thiết lập nhanh'}</Text></Pressable>)}</View></Section>
    <Section visible={activeTab === 'devices'} title="THIẾT BỊ" caption="Điều khiển từ xa"><Device title="Đèn thông minh" value={state ? `${state.lamp ? 'Đang bật' : 'Đang tắt'} · ${modes[state.lampMode]}` : '—'} onCommand={(v) => publish('lamp', v)} commands={['AUTO', 'ON', 'OFF']} /><Device title="Quạt thông minh" value={state ? `${state.fan ? 'Đang bật' : 'Đang tắt'} · ${modes[state.fanMode]}` : '—'} onCommand={(v) => publish('fan', v)} commands={['AUTO', 'ON', 'OFF']} /><Device title="Cửa ra vào" value={state ? (state.door ? 'Đang mở' : 'Đã đóng') : '—'} onCommand={(v) => publish('door', v)} commands={['OPEN', 'CLOSE']} labels={{ OPEN: 'Mở cửa', CLOSE: 'Đóng cửa' }} /></Section>
    <Section visible={activeTab === 'automation'} title="TỰ ĐỘNG HÓA" caption="Luật trong nhà"><View style={styles.automation}><Automation title="Buổi sáng" detail="07:00 · Mỗi ngày" /><Automation title="Đi ngủ" detail="22:30 · Mỗi ngày" /><Automation title="Cảnh báo chuyển động" detail="Khi PIR phát hiện" /></View></Section>
    <Section visible={activeTab === 'security'} title="AN NINH & NHẬT KÝ" caption="Giám sát ngôi nhà"><View style={styles.security}><Row label="Giám sát" value={state ? (state.armed ? 'Đang bật' : 'Đã tắt') : '—'} /><Row label="Cảnh báo" value={state ? (state.alarm ? 'Còi đang kêu' : 'Bình thường') : '—'} alert={state?.alarm} />{logs.length ? logs.map((item, index) => <View style={styles.log} key={`${item.time}-${index}`}><Text style={styles.logText}>{item.message}</Text><Text style={styles.logTime}>{item.time}</Text></View>) : <Text style={styles.empty}>Các hoạt động sẽ xuất hiện tại đây.</Text>}</View></Section>
    <Text style={styles.footer}>HOMEHUB · ESP32 DEVKIT · MQTT</Text>
  </ScrollView><View style={styles.tabBar}>{[['home', '⌂', 'Tổng quan'], ['devices', '▤', 'Thiết bị'], ['automation', '◷', 'Tự động'], ['security', '◇', 'An ninh']].map(([key, icon, label]) => <Pressable key={key} onPress={() => setActiveTab(key)} style={[styles.tab, activeTab === key && styles.tabActive]}><Text style={styles.tabIcon}>{icon}</Text><Text style={styles.tabLabel}>{label}</Text></Pressable>)}</View></SafeAreaView>
}

function AuthGate({ mode, busy, error, onSubmit, onModeChange }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  return <SafeAreaView style={authStyles.authSafe}><StatusBar style="dark" /><View style={authStyles.authCard}><Text style={authStyles.authLogo}>⌂ homehub</Text><Text style={authStyles.authKicker}>{mode === 'login' ? 'CHÀO MỪNG TRỞ LẠI' : 'TẠO KHÔNG GIAN CỦA BẠN'}</Text><Text style={authStyles.authTitle}>{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</Text><Text style={authStyles.authCopy}>Quản lý ngôi nhà thông minh từ mọi nơi.</Text><TextInput value={email} onChangeText={setEmail} style={authStyles.authInput} placeholder="Email" autoCapitalize="none" keyboardType="email-address" /><TextInput value={password} onChangeText={setPassword} style={authStyles.authInput} placeholder="Mật khẩu (tối thiểu 6 ký tự)" secureTextEntry /><Text style={authStyles.authError}>{error}</Text><Pressable style={authStyles.authButton} disabled={busy} onPress={() => onSubmit(email, password)}><Text style={authStyles.authButtonText}>{busy ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}</Text></Pressable><Pressable onPress={() => onModeChange(mode === 'login' ? 'register' : 'login')}><Text style={authStyles.authSwitch}>{mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}</Text></Pressable></View></SafeAreaView>
}
function PairGate({ busy, error, onSubmit, onLogout }) {
  const [code, setCode] = useState('')
  return <SafeAreaView style={authStyles.authSafe}><StatusBar style="dark" /><View style={authStyles.authCard}><Text style={authStyles.authLogo}>⌂ homehub</Text><Text style={authStyles.authKicker}>KẾT NỐI NGÔI NHÀ</Text><Text style={authStyles.authTitle}>Nhập mã ghép nối</Text><Text style={authStyles.authCopy}>Mã này được tạo trên server để liên kết app với ESP32/Wokwi.</Text><TextInput value={code} onChangeText={setCode} style={[authStyles.authInput, authStyles.codeInput]} placeholder="HOME-8F42K" autoCapitalize="characters" /><Text style={authStyles.authError}>{error}</Text><Pressable style={authStyles.authButton} disabled={busy} onPress={() => onSubmit(code)}><Text style={authStyles.authButtonText}>{busy ? 'Đang kiểm tra…' : 'Kết nối ngôi nhà'}</Text></Pressable><Pressable onPress={onLogout}><Text style={authStyles.authSwitch}>Đăng xuất</Text></Pressable></View></SafeAreaView>
}
function Section({ title, caption, children, visible = true }) { return <View style={[styles.section, !visible && styles.hidden]}><View style={styles.sectionHead}><Text style={styles.sectionTitle}>{title}</Text><Text style={styles.sectionCaption}>{caption}</Text></View>{children}</View> }
function Automation({ title, detail }) { const [enabled, setEnabled] = useState(true); return <View style={styles.automationRow}><View><Text style={styles.automationTitle}>{title}</Text><Text style={styles.automationDetail}>{detail}</Text></View><Pressable onPress={() => setEnabled(!enabled)} style={[styles.toggle, enabled && styles.toggleOn]}><View style={[styles.toggleKnob, enabled && styles.toggleKnobOn]} /></Pressable></View> }
function Device({ title, value, onCommand, commands, labels = {} }) { return <View style={styles.device}><View><Text style={styles.deviceTitle}>{title}</Text><Text style={styles.deviceValue}>{value}</Text></View><View style={styles.commandRow}>{commands.map((command) => <Pressable key={command} style={styles.command} onPress={() => onCommand(command)}><Text style={styles.commandText}>{labels[command] || modes[command] || command}</Text></Pressable>)}</View></View> }
function Row({ label, value, alert }) { return <View style={styles.row}><Text style={styles.rowLabel}>{label}</Text><Text style={[styles.rowValue, alert && styles.alert]}>{value}</Text></View> }

const authStyles = { authSafe: { flex: 1, backgroundColor: '#e0ece0', justifyContent: 'center', padding: 20 }, authCard: { backgroundColor: '#fff', borderRadius: 22, padding: 24 }, authLogo: { color: '#315d40', fontSize: 20, fontWeight: '800', marginBottom: 42 }, authKicker: { color: '#7a9480', fontSize: 10, fontWeight: '800', letterSpacing: 1.4 }, authTitle: { color: '#294b36', fontSize: 30, fontWeight: '800', marginTop: 10 }, authCopy: { color: '#8c998f', fontSize: 13, marginTop: 6, marginBottom: 22 }, authInput: { backgroundColor: '#f5f8f3', borderRadius: 10, padding: 13, color: '#34543d', fontSize: 13, marginBottom: 10 }, codeInput: { letterSpacing: 2, fontWeight: '800' }, authError: { color: '#c86658', fontSize: 11, minHeight: 20 }, authButton: { backgroundColor: '#315d40', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 6 }, authButtonText: { color: '#fff', fontSize: 13, fontWeight: '800' }, authSwitch: { color: '#63886b', textAlign: 'center', fontSize: 12, fontWeight: '700', marginTop: 18 } }

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: '#f5f7f2' }, page: { padding: 20, paddingBottom: 110 }, hidden: { display: 'none' }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }, kicker: { color: '#7a9480', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 }, title: { color: '#294b36', fontSize: 28, fontWeight: '800', marginTop: 8, letterSpacing: -1 }, subtitle: { color: '#8c998f', fontSize: 13, marginTop: 5 }, settingsButton: { backgroundColor: '#fff', width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, settingsText: { color: '#4f7659', fontSize: 20 }, status: { backgroundColor: '#fff', borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', marginBottom: 14 }, dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#d8ae63', marginRight: 8 }, dotOn: { backgroundColor: '#6fa577' }, statusText: { flex: 1, color: '#758278', fontSize: 12, fontWeight: '600' }, refresh: { color: '#5f8868', fontSize: 22 }, settings: { backgroundColor: '#fff', borderRadius: 15, padding: 15, marginBottom: 14 }, label: { color: '#8a978c', fontSize: 10, fontWeight: '700', marginTop: 5, marginBottom: 6 }, input: { backgroundColor: '#f6f8f5', borderRadius: 9, padding: 11, color: '#34543d', fontSize: 12 }, connectButton: { backgroundColor: '#315d40', padding: 12, borderRadius: 9, alignItems: 'center', marginTop: 12 }, connectText: { color: '#fff', fontWeight: '700' }, hero: { backgroundColor: '#e0ece0', borderRadius: 16, padding: 22, marginBottom: 28 }, heroKicker: { color: '#709277', fontWeight: '800', fontSize: 9, letterSpacing: 1.4 }, heroTitle: { color: '#315740', fontSize: 29, fontWeight: '800', lineHeight: 34, marginTop: 13 }, italic: { fontFamily: 'serif', fontWeight: '400' }, heroCopy: { color: '#78917d', fontSize: 12, marginTop: 12, maxWidth: 270, lineHeight: 18 }, section: { marginBottom: 28 }, sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 }, sectionTitle: { color: '#526a58', fontSize: 10, fontWeight: '800', letterSpacing: 1.3 }, sectionCaption: { color: '#a0aaa2', fontSize: 10 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, sensor: { backgroundColor: '#fff', borderRadius: 13, padding: 14, width: '48%', minHeight: 130 }, sensorIcon: { color: '#79a17d', fontSize: 22 }, sensorLabel: { color: '#98a49a', fontSize: 11, marginTop: 9 }, sensorValue: { color: '#304e39', fontSize: 25, fontWeight: '800', marginTop: 11 }, unit: { color: '#a4afa5', fontSize: 11, fontWeight: '500' }, sceneGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 }, scene: { backgroundColor: '#fff', borderRadius: 13, padding: 14, width: '48%', minHeight: 102 }, sceneSelected: { backgroundColor: '#edf6ed', borderWidth: 1, borderColor: '#9dbda0' }, sceneIcon: { color: '#5f8a68', fontSize: 24 }, sceneName: { color: '#34543d', fontSize: 13, fontWeight: '800', marginTop: 8 }, sceneHint: { color: '#a0aaa2', fontSize: 10, marginTop: 3 }, device: { backgroundColor: '#fff', borderRadius: 13, padding: 16, marginBottom: 10 }, deviceTitle: { color: '#334d3b', fontSize: 15, fontWeight: '800' }, deviceValue: { color: '#719075', fontSize: 11, marginTop: 5, minHeight: 17 }, commandRow: { flexDirection: 'row', gap: 7, marginTop: 13 }, command: { backgroundColor: '#f3f7f1', borderRadius: 8, paddingVertical: 11, paddingHorizontal: 12, flex: 1, alignItems: 'center' }, commandText: { color: '#5d8065', fontSize: 11, fontWeight: '700' }, security: { backgroundColor: '#fff', borderRadius: 13, padding: 16 }, row: { borderTopWidth: 1, borderTopColor: '#f0f2ee', paddingVertical: 13, flexDirection: 'row', justifyContent: 'space-between' }, rowLabel: { color: '#9aa69c', fontSize: 12 }, rowValue: { color: '#61836a', fontSize: 12, fontWeight: '700' }, alert: { color: '#c86658' }, log: { borderTopWidth: 1, borderTopColor: '#f0f2ee', paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between' }, logText: { color: '#66766a', fontSize: 11, flex: 1 }, logTime: { color: '#abb4ad', fontSize: 10 }, empty: { color: '#abb4ad', fontSize: 11, paddingTop: 10 }, automation: { backgroundColor: '#fff', borderRadius: 13, paddingHorizontal: 16 }, automationRow: { borderBottomWidth: 1, borderBottomColor: '#f0f2ee', paddingVertical: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, automationTitle: { color: '#334d3b', fontSize: 13, fontWeight: '800' }, automationDetail: { color: '#9ca89e', fontSize: 10, marginTop: 3 }, toggle: { width: 38, height: 22, borderRadius: 12, backgroundColor: '#dce4dc', padding: 3 }, toggleOn: { backgroundColor: '#78a77e' }, toggleKnob: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff' }, toggleKnobOn: { alignSelf: 'flex-end' }, tabBar: { position: 'absolute', left: 12, right: 12, bottom: 12, height: 66, backgroundColor: '#fff', borderRadius: 20, flexDirection: 'row', padding: 5, shadowColor: '#25402d', shadowOpacity: 0.1, shadowRadius: 12, elevation: 8 }, tab: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 15 }, tabActive: { backgroundColor: '#edf5ec' }, tabIcon: { fontSize: 20, color: '#6d9075' }, tabLabel: { color: '#79917e', fontSize: 9, marginTop: 3, fontWeight: '700' }, footer: { textAlign: 'center', color: '#aab4aa', fontSize: 9, letterSpacing: 1, marginTop: 4 } })
