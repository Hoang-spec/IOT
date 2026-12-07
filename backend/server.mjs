import { createServer as createHttpServer } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import aedes from 'aedes'
import mqtt from 'mqtt'
import { WebSocketServer, createWebSocketStream } from 'ws'

const __dirname = dirname(fileURLToPath(import.meta.url))
const historyFile = join(__dirname, 'history.json')
const energyFile = join(__dirname, 'energy.json')
const webDistDir = resolve(__dirname, '..', 'cloud', 'dist')
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
}
function serveStaticWeb(res, pathname, method = 'GET') {
  if (!existsSync(join(webDistDir, 'index.html'))) return false
  const rel = decodeURIComponent(pathname).replace(/^\/+/, '')
  let target = resolve(webDistDir, rel || 'index.html')
  if (!target.startsWith(webDistDir)) return false
  if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html')
  if (!existsSync(target) || !statSync(target).isFile()) {
    if (extname(rel)) return false
    target = join(webDistDir, 'index.html')
  }
  const ext = extname(target).toLowerCase()
  const isAsset = target.includes(`${join('dist', '_expo')}`) || target.includes(`${join('dist', 'assets')}`)
  res.writeHead(200, {
    'Content-Type': mimeTypes[ext] || 'application/octet-stream',
    'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  if (method === 'HEAD') {
    res.end()
    return true
  }
  createReadStream(target).pipe(res)
  return true
}
const topic = process.env.HOME_TOPIC ?? 'nhathongminh/esp32-ec2d91386fb37524'
const remoteUrl = process.env.MQTT_REMOTE ?? 'mqtt://broker.hivemq.com:1883'
const mqttPort = Number(process.env.MQTT_PORT ?? 1883)
const webPort = Number(process.env.PORT ?? process.env.WEB_PORT ?? 5173)
const webHost = process.env.WEB_HOST ?? '0.0.0.0'
const mqttHost = process.env.MQTT_HOST ?? '127.0.0.1'
const stateTopic = topic + '/state'
const commandTopic = topic + '/cmd/+'
const broker = aedes()
const tcp = createTcpServer(broker.handle)
const users = new Map()
const sessions = new Map()
const userHomes = new Map()
const events = []
const chatMessages = [
  {
    id: 'welcome-1',
    channel: 'family',
    senderEmail: 'system@homehub.vn',
    senderName: 'HomeHub',
    role: 'Hệ thống',
    text: 'Chào mừng cả gia đình! Nhắn tin tại đây để trao đổi với người thân hoặc chuyển sang tab Trợ lý để hỏi nhiệt độ & điều khiển thiết bị.',
    at: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
  },
]
const TARIFF_VND_PER_KWH = 2500
const BASE_STANDBY_WATTS = 8
const DEVICE_WATTS = {
  lamp: 15,
  fan: 50,
  door: 10,
  arm: 5,
}
const ENERGY_DEVICE_IDS = ['lamp', 'fan', 'door', 'arm']
const VI_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function formatLocalDate(dateObj = new Date()) {
  const y = dateObj.getFullYear()
  const m = String(dateObj.getMonth() + 1).padStart(2, '0')
  const d = String(dateObj.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getWeekdayLabels(dateObj) {
  const dow = dateObj.getDay()
  return { labelVi: VI_WEEKDAYS[dow], labelEn: EN_WEEKDAYS[dow] }
}

function createSeededEnergyState(now = Date.now()) {
  const todayDateObj = new Date(now)
  const todayKey = formatLocalDate(todayDateObj)
  const pastSeedKwh = [1.08, 1.34, 0.96, 1.48, 1.18, 1.52]
  const days = []
  for (let i = 0; i < 6; i++) {
    const d = new Date(todayDateObj)
    d.setDate(todayDateObj.getDate() - (6 - i))
    const kwh = pastSeedKwh[i]
    days.push({
      date: formatLocalDate(d),
      ...getWeekdayLabels(d),
      kwh,
      costVnd: Math.round(kwh * TARIFF_VND_PER_KWH),
    })
  }
  const seededDevices = {
    lamp: { isOn: true, minutesToday: 185, whToday: 46.25 },
    fan: { isOn: true, minutesToday: 210, whToday: 175.0 },
    door: { isOn: false, minutesToday: 12, whToday: 2.0 },
    arm: { isOn: true, minutesToday: 480, whToday: 40.0 },
  }
  const baseWhToday = 976.75
  const totalWhToday = baseWhToday + 46.25 + 175.0 + 2.0 + 40.0
  const todayKwh = Number((totalWhToday / 1000).toFixed(2))
  days.push({
    date: todayKey,
    ...getWeekdayLabels(todayDateObj),
    kwh: todayKwh,
    costVnd: Math.round(todayKwh * TARIFF_VND_PER_KWH),
  })
  return {
    currentDate: todayKey,
    lastAccruedAt: now,
    baseWhToday,
    devices: seededDevices,
    days,
  }
}

let energyState = null
let lastEnergySaveAt = 0

function loadOrSeedEnergyState() {
  const now = Date.now()
  if (existsSync(energyFile)) {
    try {
      const parsed = JSON.parse(readFileSync(energyFile, 'utf8'))
      if (parsed && typeof parsed === 'object' && parsed.devices && Array.isArray(parsed.days)) {
        for (const id of ENERGY_DEVICE_IDS) {
          const d = parsed.devices[id] || {}
          parsed.devices[id] = {
            isOn: Boolean(d.isOn),
            minutesToday: Number.isFinite(d.minutesToday) ? d.minutesToday : 0,
            whToday: Number.isFinite(d.whToday) ? d.whToday : 0,
          }
        }
        parsed.baseWhToday = Number.isFinite(parsed.baseWhToday) ? parsed.baseWhToday : 400
        parsed.lastAccruedAt = now
        energyState = parsed
        accrueEnergy(now, true)
        return
      }
    } catch {}
  }
  energyState = createSeededEnergyState(now)
  try {
    writeFileSync(energyFile, JSON.stringify(energyState, null, 2))
    lastEnergySaveAt = now
  } catch {}
}

function saveEnergyState(force = false) {
  const now = Date.now()
  if (!force && now - lastEnergySaveAt < 10000) return
  lastEnergySaveAt = now
  writeFile(energyFile, JSON.stringify(energyState, null, 2)).catch(() => {})
}

function ensureSevenDayWindow(todayDateObj) {
  const todayKey = formatLocalDate(todayDateObj)
  const existingByDate = new Map()
  for (const item of energyState.days || []) {
    if (item && typeof item.date === 'string') existingByDate.set(item.date, item)
  }
  const fallbackKwh = [1.05, 1.28, 0.98, 1.42, 1.15, 1.36]
  const nextDays = []
  for (let i = 0; i < 6; i++) {
    const d = new Date(todayDateObj)
    d.setDate(todayDateObj.getDate() - (6 - i))
    const key = formatLocalDate(d)
    const found = existingByDate.get(key)
    const kwh = found && Number.isFinite(found.kwh) ? Number(found.kwh.toFixed(2)) : fallbackKwh[i]
    nextDays.push({
      date: key,
      ...getWeekdayLabels(d),
      kwh,
      costVnd: Math.round(kwh * TARIFF_VND_PER_KWH),
    })
  }
  const todayFound = existingByDate.get(todayKey)
  const initKwh = todayFound && Number.isFinite(todayFound.kwh) ? Number(todayFound.kwh.toFixed(2)) : 0
  nextDays.push({
    date: todayKey,
    ...getWeekdayLabels(todayDateObj),
    kwh: initKwh,
    costVnd: Math.round(initKwh * TARIFF_VND_PER_KWH),
  })
  energyState.days = nextDays
}

function accrueEnergy(now = Date.now(), forceSave = false) {
  if (!energyState) loadOrSeedEnergyState()
  const nowDate = new Date(now)
  const todayKey = formatLocalDate(nowDate)

  if (energyState.currentDate !== todayKey) {
    ensureSevenDayWindow(nowDate)
    energyState.currentDate = todayKey
    energyState.baseWhToday = 240
    for (const id of ENERGY_DEVICE_IDS) {
      energyState.devices[id].minutesToday = 0
      energyState.devices[id].whToday = 0
    }
    energyState.lastAccruedAt = now
    forceSave = true
  } else {
    if (!Array.isArray(energyState.days) || energyState.days.length !== 7 || energyState.days[6]?.date !== todayKey) {
      ensureSevenDayWindow(nowDate)
    }
    const rawElapsedMs = Math.max(0, now - (energyState.lastAccruedAt || now))
    const elapsedMs = Math.min(rawElapsedMs, 5 * 60 * 1000)
    if (elapsedMs > 0) {
      const elapsedMinutes = elapsedMs / 60000
      const elapsedHours = elapsedMs / 3600000
      for (const id of ENERGY_DEVICE_IDS) {
        const dev = energyState.devices[id]
        if (dev.isOn) {
          dev.minutesToday += elapsedMinutes
          dev.whToday += DEVICE_WATTS[id] * elapsedHours
        }
      }
      energyState.baseWhToday = (energyState.baseWhToday || 0) + BASE_STANDBY_WATTS * elapsedHours
      energyState.lastAccruedAt = now
    }
  }

  const devicesWh = ENERGY_DEVICE_IDS.reduce((sum, id) => sum + (energyState.devices[id]?.whToday || 0), 0)
  const totalWhToday = (energyState.baseWhToday || 0) + devicesWh
  const todayKwh = Number((totalWhToday / 1000).toFixed(2))
  const todayCostVnd = Math.round(todayKwh * TARIFF_VND_PER_KWH)
  const lastDay = energyState.days[energyState.days.length - 1]
  if (lastDay && lastDay.date === todayKey) {
    lastDay.kwh = todayKwh
    lastDay.costVnd = todayCostVnd
  }
  saveEnergyState(forceSave)
}

function applyDeviceStateToEnergy(partialStates) {
  accrueEnergy(Date.now(), false)
  let changed = false
  for (const id of ENERGY_DEVICE_IDS) {
    if (typeof partialStates[id] === 'boolean' && energyState.devices[id].isOn !== partialStates[id]) {
      energyState.devices[id].isOn = partialStates[id]
      changed = true
    }
  }
  if (changed) saveEnergyState(true)
}

function applyCommandToEnergy(device, rawValue) {
  const val = String(rawValue ?? '').trim().toUpperCase()
  if (device === 'lamp' || device === 'fan') {
    if (val === 'ON') applyDeviceStateToEnergy({ [device]: true })
    else if (val === 'OFF') applyDeviceStateToEnergy({ [device]: false })
    else if (val === 'AUTO' && latestState && typeof latestState[device] === 'boolean') {
      applyDeviceStateToEnergy({ [device]: Boolean(latestState[device]) })
    }
  } else if (device === 'door') {
    if (val === 'OPEN' || val.startsWith('OPEN:')) applyDeviceStateToEnergy({ door: true })
    else if (val === 'CLOSE') applyDeviceStateToEnergy({ door: false })
  } else if (device === 'arm') {
    if (val === 'ON') applyDeviceStateToEnergy({ arm: true })
    else if (val === 'OFF') applyDeviceStateToEnergy({ arm: false })
    else if (val === 'AUTO' && latestState && typeof latestState.armed === 'boolean') {
      applyDeviceStateToEnergy({ arm: Boolean(latestState.armed) })
    }
  }
}

function getEnergySnapshot() {
  accrueEnergy(Date.now(), false)
  const devices = ENERGY_DEVICE_IDS.map((id) => {
    const dev = energyState.devices[id]
    return {
      id,
      watts: DEVICE_WATTS[id],
      isOn: Boolean(dev.isOn),
      minutesToday: Math.round(dev.minutesToday),
      whToday: Number(dev.whToday.toFixed(2)),
    }
  })
  const activePowerWatts = devices.reduce((sum, d) => sum + (d.isOn ? d.watts : 0), 0)
  const days = energyState.days.map((d) => ({
    date: d.date,
    labelVi: d.labelVi,
    labelEn: d.labelEn,
    kwh: Number(d.kwh.toFixed(2)),
    costVnd: Math.round(d.costVnd),
  }))
  const todayItem = days[days.length - 1]
  const todayKwh = todayItem ? todayItem.kwh : 0
  const todayCostVnd = Math.round(todayKwh * TARIFF_VND_PER_KWH)
  const avgDailyKwh = days.length > 0 ? days.reduce((s, d) => s + d.kwh, 0) / days.length : todayKwh
  const monthEstimateKwh = Number((avgDailyKwh * 30).toFixed(1))
  const monthEstimateVnd = Math.round(monthEstimateKwh * TARIFF_VND_PER_KWH)

  const tips = []
  if (activePowerWatts >= 50 && latestState && latestState.motion === false) {
    tips.push({
      vi: 'Quạt đang chạy công suất cao khi không có người trong phòng. Chuyển sang chế độ Tự động (AUTO) giúp tiết kiệm khoảng 25% điện năng.',
      en: 'High-power fan is running with no motion detected. Switching to AUTO mode can save ~25% energy.',
    })
  }
  if (devices.find((d) => d.id === 'fan')?.isOn) {
    tips.push({
      vi: 'Quạt thông minh (50W) chiếm phần lớn công suất tải hiện tại — cài ngưỡng tự động 29°C để tối ưu hóa tiền điện.',
      en: 'Smart fan (50W) accounts for most of the active draw — set auto cooling threshold to 29°C to cut daily cost.',
    })
  }
  tips.push({
    vi: 'Sử dụng kịch bản "Ra ngoài" hoặc giọng nói "Tắt hết" trước khi rời nhà để ngắt toàn bộ đèn và quạt.',
    en: 'Use the "Away" scene or say "Turn off all" before leaving home to shut off idle lights and fans.',
  })
  tips.push({
    vi: 'Bật đèn chế độ Tự động theo cảm biến ánh sáng giúp giảm trung bình 2–3 giờ chiếu sáng thừa mỗi ngày.',
    en: 'Enabling light AUTO mode with the ambient lux sensor saves 2–3 hours of unnecessary lighting per day.',
  })

  return {
    tariffVndPerKwh: TARIFF_VND_PER_KWH,
    todayKwh,
    todayCostVnd,
    monthEstimateKwh,
    monthEstimateVnd,
    activePowerWatts,
    devices,
    days,
    tips: tips.slice(0, 3),
  }
}

const SPOKEN_DIGITS = {
  khong: '0', zero: '0', oh: '0',
  mot: '1', one: '1',
  hai: '2', two: '2',
  ba: '3', three: '3',
  bon: '4', tu: '4', four: '4',
  nam: '5', five: '5',
  sau: '6', six: '6',
  bay: '7', seven: '7',
  tam: '8', eight: '8',
  chin: '9', nine: '9',
}

function extractVoicePin(rawText, normalizedQ) {
  const cleaned = rawText.replace(/[.,!?;:'"()[\]{}]+/g, ' ').replace(/\s+/g, ' ').trim()
  const tokens = cleaned.split(' ').filter(Boolean)
  const qTokens = normalizedQ.split(' ').filter(Boolean)
  const stopWords = /^(mo|cua|chinh|khoa|ma|pin|so|open|unlock|the|main|door|code|with|bang|la)$/i
  const lastToken = tokens.length >= 2 ? tokens[tokens.length - 1] : ''
  const lastQToken = qTokens.length >= 2 ? qTokens[qTokens.length - 1] : ''
  if (lastToken && !stopWords.test(lastQToken) && !(lastQToken in SPOKEN_DIGITS)) {
    return lastToken
  }
  const digitChars = []
  for (let i = qTokens.length - 1; i >= 0; i--) {
    const w = qTokens[i]
    if (w in SPOKEN_DIGITS) digitChars.unshift(SPOKEN_DIGITS[w])
    else if (/^\d+$/.test(w)) digitChars.unshift(w)
    else if (digitChars.length > 0) break
  }
  if (digitChars.length > 0) return digitChars.join('')
  return lastToken && !stopWords.test(lastQToken) ? lastToken : ''
}

function handleAssistantChat(email, rawText, lang = 'vi') {
  const q = rawText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[.,!?;:'"()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const en = lang === 'en'
  const lastHist = sensorHistory[sensorHistory.length - 1]
  const live = latestState
  const tempVal = typeof live?.temperature === 'number' ? live.temperature : lastHist?.temperature
  const humVal = typeof live?.humidity === 'number' ? live.humidity : lastHist?.humidity
  const lightVal = typeof live?.light === 'number' ? live.light : lastHist?.light

  const execCmd = (device, value, viMsg, enMsg) => {
    if (!isOwner(email) && ['arm', 'alarm', 'config'].includes(device)) {
      return {
        text: en
          ? 'Only the Home Owner can change security arm or alarm settings.'
          : 'Chỉ tài khoản Chủ nhà mới có quyền bật hoặc tắt chế độ bảo vệ và còi báo động.',
      }
    }
    if (!localBridge?.connected) {
      return { text: en ? 'MQTT bridge is disconnected right now.' : 'Cầu nối MQTT nội bộ hiện chưa kết nối.' }
    }
    localBridge.publish(`${topic}/cmd/${device}`, String(value))
    applyCommandToEnergy(device, value)
    addEvent(`${email} (Chat): ${device}:${value}`)
    return {
      text: en ? enMsg : viMsg,
      executedCommand: { device, value },
    }
  }

  const execMultiCmd = (steps, sceneValue, viMsg, enMsg) => {
    if (!localBridge?.connected) {
      return { text: en ? 'MQTT bridge is disconnected right now.' : 'Cầu nối MQTT nội bộ hiện chưa kết nối.' }
    }
    const owner = isOwner(email)
    let executedAny = false
    for (const [device, value] of steps) {
      if (!owner && ['arm', 'alarm', 'config'].includes(device)) continue
      localBridge.publish(`${topic}/cmd/${device}`, String(value))
      applyCommandToEnergy(device, value)
      executedAny = true
    }
    if (!executedAny) {
      return {
        text: en
          ? 'Only the Home Owner can trigger security actions.'
          : 'Chỉ tài khoản Chủ nhà mới có quyền thực hiện thao tác an ninh này.',
      }
    }
    addEvent(`${email} (Chat): ${sceneValue}`)
    return {
      text: en ? enMsg : viMsg,
      executedCommand: { device: 'scene', value: sceneValue },
    }
  }

  // 1. Door unlock / close
  if (/\b(mo cua|mo khoa cua|open door|open the door|open main door|unlock door|unlock the door|unlock main door|unlock)\b/.test(q)) {
    const candidate = extractVoicePin(rawText, q)
    if (!candidate) {
      return {
        text: en
          ? 'Door unlock requires your PIN. Try saying: "open door 1234".'
          : 'Mở cửa cần mã PIN. Hãy nói kèm mật khẩu, ví dụ: "mở cửa 1234".',
      }
    }
    if (candidate !== doorPin) {
      addEvent(`${email} (Chat) nhập sai PIN mở cửa`)
      return { text: en ? 'Incorrect Door PIN. The main door remains locked.' : 'Mã PIN không đúng, cửa chính vẫn đang khóa.' }
    }
    if (!localBridge?.connected) return { text: en ? 'MQTT bridge offline.' : 'Cầu nối MQTT chưa kết nối.' }
    localBridge.publish(`${topic}/cmd/door`, `OPEN:${doorPin}`)
    applyCommandToEnergy('door', 'OPEN')
    addEvent(`${email} mở cửa qua Trợ lý`)
    return {
      text: en ? 'PIN verified. Unlocking the main door now.' : 'Đã xác nhận mã PIN. Đang mở cửa chính.',
      executedCommand: { device: 'door', value: 'OPEN' },
    }
  }
  if (/\b(dong cua|khoa cua|close door|close the door|close main door|lock door|lock the door|lock main door)\b/.test(q)) {
    return execCmd('door', 'CLOSE', 'Đã đóng cửa chính.', 'Closed the main door.')
  }

  // 2. All-off / All-on & Scenes
  if (/\b(tat het|tat tat ca|tat toan bo|tat moi thu|turn off all|turn all off|turn everything off|all off|shut off all)\b/.test(q)) {
    return execMultiCmd(
      [['lamp', 'OFF'], ['fan', 'OFF'], ['door', 'CLOSE']],
      'ALL_OFF',
      'Đã tắt toàn bộ đèn, quạt và đóng cửa chính.',
      'Turned off all lights and fans, and closed the main door.'
    )
  }
  if (/\b(bat het|bat tat ca|mo het|turn on all|turn all on|all on)\b/.test(q)) {
    return execMultiCmd(
      [['lamp', 'ON'], ['fan', 'ON']],
      'ALL_ON',
      'Đã bật đèn và quạt thông minh.',
      'Turned on the smart light and fan.'
    )
  }
  if (/\b(che do ngu|di ngu|ngu ngon|sleep mode|bedtime|good night|goodnight|go to sleep)\b/.test(q)) {
    return execMultiCmd(
      [['lamp', 'AUTO'], ['fan', 'OFF'], ['arm', 'ON']],
      'SLEEP',
      'Đã bật chế độ Đi ngủ: đèn tự động, tắt quạt và kích hoạt bảo vệ.',
      'Sleep mode enabled: light on auto, fan off, and security armed.'
    )
  }
  if (/\b(ra ngoai|di vang|roi nha|che do ra ngoai|away mode|leaving home|i am leaving|im leaving)\b/.test(q)) {
    return execMultiCmd(
      [['lamp', 'OFF'], ['fan', 'OFF'], ['door', 'CLOSE'], ['arm', 'ON']],
      'AWAY',
      'Đã bật chế độ Ra ngoài: tắt đèn, tắt quạt, đóng cửa và bật bảo vệ.',
      'Away mode enabled: lights and fan off, door closed, and security armed.'
    )
  }
  if (/\b(o nha|ve nha|da ve nha|che do o nha|at home|home mode|i am home|im home)\b/.test(q)) {
    return execMultiCmd(
      [['lamp', 'AUTO'], ['fan', 'AUTO'], ['arm', 'OFF']],
      'AT_HOME',
      'Đã bật chế độ Ở nhà: đèn và quạt tự động, tắt bảo vệ.',
      'At Home mode enabled: auto light and fan, security disarmed.'
    )
  }
  if (/\b(thu gian|che do thu gian|relax mode|relax)\b/.test(q)) {
    return execMultiCmd(
      [['lamp', 'ON'], ['fan', 'AUTO']],
      'RELAX',
      'Đã bật chế độ Thư giãn: bật đèn ấm áp và quạt tự động.',
      'Relax mode enabled: cozy light on and fan set to auto.'
    )
  }

  // 3. Individual device controls
  if (/\b(den tu dong|che do den tu dong|lamp auto|light auto|auto light|auto lamp)\b/.test(q)) {
    return execCmd('lamp', 'AUTO', 'Đã chuyển đèn sang chế độ tự động.', 'Switched the main light to Auto mode.')
  }
  if (/\b(bat den|bat den len|mo den|mo den len|cho den sang|turn on light|turn on the light|turn light on|turn the light on|lights on|light on|lamp on|switch on light)\b/.test(q)) {
    return execCmd('lamp', 'ON', 'Đã bật đèn chính.', 'Turned on the main light.')
  }
  if (/\b(tat den|tat den di|turn off light|turn off the light|turn light off|turn the light off|lights off|light off|lamp off|switch off light)\b/.test(q)) {
    return execCmd('lamp', 'OFF', 'Đã tắt đèn chính.', 'Turned off the main light.')
  }
  if (/\b(quat tu dong|che do quat tu dong|fan auto|auto fan)\b/.test(q)) {
    return execCmd('fan', 'AUTO', 'Đã chuyển quạt sang chế độ tự động.', 'Switched the smart fan to Auto mode.')
  }
  if (/\b(bat quat|bat quat len|mo quat|mo quat len|cho quat chay|turn on fan|turn on the fan|turn fan on|turn the fan on|fan on|switch on fan)\b/.test(q)) {
    return execCmd('fan', 'ON', 'Đã bật quạt gió.', 'Turned on the smart fan.')
  }
  if (/\b(tat quat|tat quat di|turn off fan|turn off the fan|turn fan off|turn the fan off|fan off|switch off fan)\b/.test(q)) {
    return execCmd('fan', 'OFF', 'Đã tắt quạt gió.', 'Turned off the smart fan.')
  }
  if (/\b(bat bao ve|bat an ninh|bat chong trom|kich hoat bao ve|arm home|arm security|enable security|turn on security)\b/.test(q)) {
    return execCmd('arm', 'ON', 'Đã bật hệ thống bảo vệ ngôi nhà.', 'Home security system armed.')
  }
  if (/\b(tat bao ve|tat an ninh|tat chong trom|go bao ve|disarm|disarm home|disarm security|disable security|turn off security)\b/.test(q)) {
    return execCmd('arm', 'OFF', 'Đã tắt chế độ bảo vệ.', 'Home security system disarmed.')
  }
  if (/\b(tat coi|tat bao dong|im lang|mute|mute alarm|stop alarm|turn off alarm)\b/.test(q)) {
    return execCmd('alarm', 'OFF', 'Đã tắt còi báo động.', 'Siren alarm muted.')
  }

  // 4. Energy monitoring queries
  if (/\b(tien dien|dien nang|tieu thu dien|muc tieu thu|cong suat|so dien|hoa don dien|bao nhieu w|bao nhieu kwh|energy|electricity|electric bill|electricity bill|power usage|power consumption|energy usage|power|watt|watts|kwh)\b/.test(q)) {
    const snap = getEnergySnapshot()
    return {
      text: en
        ? `Today's energy usage is ${snap.todayKwh} kWh, costing about ${snap.todayCostVnd.toLocaleString('en-US')} VND (monthly estimate: ${snap.monthEstimateVnd.toLocaleString('en-US')} VND). Active power draw is ${snap.activePowerWatts}W.`
        : `Hôm nay nhà đã tiêu thụ ${snap.todayKwh} kWh, chi phí ước tính ${snap.todayCostVnd.toLocaleString('vi-VN')} đồng (dự kiến tháng khoảng ${snap.monthEstimateVnd.toLocaleString('vi-VN')} đồng). Công suất đang hoạt động là ${snap.activePowerWatts}W.`,
    }
  }

  // 5. Sensor & status queries
  if (/\b(nhiet do|bao nhieu do|nong|lanh|temp|temperature|how hot|how warm)\b/.test(q)) {
    if (typeof tempVal !== 'number') return { text: en ? 'No temperature reading yet.' : 'Chưa có dữ liệu nhiệt độ từ cảm biến.' }
    const suffix = live ? '' : en ? ` (last recorded at ${lastHist?.at})` : ` (cập nhật lúc ${lastHist?.at})`
    return { text: en ? `Current indoor temperature is ${tempVal.toFixed(1)}°C${suffix}.` : `Nhiệt độ trong nhà hiện tại là ${tempVal.toFixed(1)}°C${suffix}.` }
  }
  if (/\b(do am|am uot|humid|humidity)\b/.test(q)) {
    if (typeof humVal !== 'number') return { text: en ? 'No humidity reading yet.' : 'Chưa có dữ liệu độ ẩm từ cảm biến.' }
    const suffix = live ? '' : en ? ` (recorded at ${lastHist?.at})` : ` (cập nhật lúc ${lastHist?.at})`
    return { text: en ? `Indoor humidity is ${humVal}%${suffix}.` : `Độ ẩm trong nhà hiện là ${humVal}%${suffix}.` }
  }
  if (/\b(anh sang|do sang|troi toi|cam bien sang|light|brightness|lux)\b/.test(q)) {
    if (typeof lightVal !== 'number') return { text: en ? 'No light sensor reading yet.' : 'Chưa có dữ liệu cảm biến ánh sáng.' }
    return { text: en ? `Current ambient light reading is ${lightVal} lux.` : `Cảm biến ánh sáng hiện đo được mức ${lightVal}.` }
  }
  if (/\b(trang thai|trang thai nha|tinh hinh|bao cao|kiem tra nha|nha the nao|status|home status|house status|summary)\b/.test(q)) {
    const snap = getEnergySnapshot()
    const devMap = Object.fromEntries(snap.devices.map((d) => [d.id, d.isOn]))
    if (!live) {
      const sensorPartVi = typeof tempVal === 'number' ? `${tempVal.toFixed(1)}°C, độ ẩm ${humVal ?? 0}%, ` : ''
      const sensorPartEn = typeof tempVal === 'number' ? `${tempVal.toFixed(1)}°C, humidity ${humVal ?? 0}%, ` : ''
      return {
        text: en
          ? `Home status: ${sensorPartEn}Light ${devMap.lamp ? 'ON' : 'OFF'}, Fan ${devMap.fan ? 'ON' : 'OFF'}, Door ${devMap.door ? 'OPEN' : 'CLOSED'}, Security ${devMap.arm ? 'ARMED' : 'OFF'}, active power ${snap.activePowerWatts}W.`
          : `Trạng thái nhà: ${sensorPartVi}Đèn ${devMap.lamp ? 'đang bật' : 'đang tắt'}, Quạt ${devMap.fan ? 'đang bật' : 'đang tắt'}, Cửa ${devMap.door ? 'đang mở' : 'đã đóng'}, Bảo vệ ${devMap.arm ? 'đang bật' : 'đang tắt'}, công suất ${snap.activePowerWatts}W.`,
      }
    }
    return {
      text: en
        ? `Home status: ${live.temperature}°C, humidity ${live.humidity}%, Light ${live.lamp ? 'ON' : 'OFF'}, Fan ${live.fan ? 'ON' : 'OFF'}, Door ${live.door ? 'OPEN' : 'CLOSED'}, Security ${live.armed ? 'ARMED' : 'OFF'}, active power ${snap.activePowerWatts}W.`
        : `Trạng thái nhà: ${live.temperature}°C, độ ẩm ${live.humidity}%, Đèn ${live.lamp ? 'đang bật' : 'đang tắt'}, Quạt ${live.fan ? 'đang bật' : 'đang tắt'}, Cửa ${live.door ? 'đang mở' : 'đã đóng'}, Bảo vệ ${live.armed ? 'đang bật' : 'đang tắt'}, công suất ${snap.activePowerWatts}W.`,
    }
  }

  // 6. Default Help
  return {
    text: en
      ? 'I can check sensors, energy usage, and control devices by voice! Try saying: "energy usage", "indoor temperature", "turn on light", "turn on fan", "turn off all", "open door 1234", or "sleep mode".'
      : 'Mình có thể kiểm tra cảm biến, tiền điện và điều khiển nhà bằng giọng nói! Thử nói: "tiền điện hôm nay", "nhiệt độ hiện tại", "bật đèn", "bật quạt lên", "tắt hết", "mở cửa 1234", hoặc "đi ngủ".',
  }
}
let sensorHistory = []
try {
  const saved = JSON.parse(readFileSync(historyFile, 'utf8'))
  if (Array.isArray(saved)) sensorHistory = saved.slice(-120)
} catch {}
let lastHistorySaveAt = 0
let lastHistorySampleAt = 0
let latestState = null
let localBridge = null
let remoteBridge = null
let remoteConnected = false
let pairingCode = process.env.PAIRING_CODE ?? 'HOME-2911'
let doorPin = process.env.DOOR_PIN ?? '1234'
let sharedHomeName = 'Nhà ESP32'
const pairingTopic = topic
loadOrSeedEnergyState()
setInterval(() => accrueEnergy(Date.now(), false), 30000).unref()

function recordHistory(parsed) {
  const now = Date.now()
  const prev = sensorHistory[sensorHistory.length - 1]
  const temp = typeof parsed.temperature === 'number' ? parsed.temperature : null
  const hum = typeof parsed.humidity === 'number' ? parsed.humidity : null
  const light = typeof parsed.light === 'number' ? parsed.light : null
  const changed = !prev || prev.temperature !== temp || prev.humidity !== hum || prev.light !== light
  if (!changed && now - lastHistorySampleAt < 4000) return
  if (now - lastHistorySampleAt < 1500) return
  lastHistorySampleAt = now
  const atIso = new Date(now).toISOString()
  const at = new Date(now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  sensorHistory.push({ temperature: temp, humidity: hum, light, at, timestamp: atIso })
  if (sensorHistory.length > 120) sensorHistory.splice(0, sensorHistory.length - 120)
  if (now - lastHistorySaveAt >= 5000) {
    lastHistorySaveAt = now
    writeFile(historyFile, JSON.stringify(sensorHistory)).catch(() => {})
  }
}

function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') }
}
function createUserRecord(email, password, name = 'Thành viên', role = 'Thành viên') {
  return {
    ...passwordHash(password),
    name,
    phone: '',
    homeName: sharedHomeName,
    role,
    createdAt: new Date().toISOString(),
  }
}
function publicProfile(email, stored) {
  return {
    email,
    name: stored?.name || 'Thành viên',
    phone: stored?.phone || '',
    homeName: sharedHomeName,
    role: stored?.role || 'Thành viên',
    paired: userHomes.has(email),
    topic: userHomes.get(email) ?? null,
    createdAt: stored?.createdAt ?? null,
  }
}
function isOwner(email) {
  return users.get(email)?.role === 'Chủ nhà'
}
function familySummary(viewerEmail) {
  const members = []
  for (const [email, stored] of users.entries()) {
    if (!userHomes.has(email)) continue
    members.push({
      email,
      name: stored.name,
      phone: stored.phone || '',
      role: stored.role,
      isSelf: email === viewerEmail,
    })
  }
  return {
    homeName: sharedHomeName,
    pairingCode: isOwner(viewerEmail) ? pairingCode : null,
    members,
    system: {
      mqttRemote: remoteConnected,
      stateAvailable: Boolean(latestState),
      uptime: Math.round(process.uptime()),
    },
  }
}
const demoEmail = process.env.DEMO_EMAIL ?? 'demo@homehub.vn'
const demoPassword = process.env.DEMO_PASSWORD ?? '123456'
users.set(demoEmail, createUserRecord(demoEmail, demoPassword, 'Gia đình HomeHub', 'Chủ nhà'))
const memberEmail = 'thanhvien@homehub.vn'
users.set(memberEmail, createUserRecord(memberEmail, '123456', 'Thành viên gia đình', 'Thành viên'))
userHomes.set(memberEmail, pairingTopic)
function passwordMatches(password, stored) {
  const actual = scryptSync(password, stored.salt, 64)
  const expected = Buffer.from(stored.hash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
}
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders })
  res.end(JSON.stringify(value))
}
function createSession(email) {
  const token = randomBytes(32).toString('hex')
  sessions.set(token, email)
  return token
}
function authenticatedEmail(req) {
  const value = req.headers.authorization ?? ''
  if (!value.startsWith('Bearer ')) return null
  return sessions.get(value.slice(7).trim()) ?? null
}
function addEvent(message) {
  events.unshift({ message, at: new Date().toISOString() })
  events.splice(50)
}
function pairedEmail(req) {
  const email = authenticatedEmail(req)
  return email && userHomes.has(email) ? email : null
}
const openApi = {
  openapi: '3.0.3', info: { title: 'HomeHub Auth API', version: '1.0.0', description: 'Đăng ký, đăng nhập và ghép nối ứng dụng với ESP32/Wokwi.' },
  servers: [{ url: '/' }],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'token' } }, schemas: {
    Credentials: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 6 } } },
    AuthResponse: { type: 'object', properties: { email: { type: 'string' }, accessToken: { type: 'string' } } },
    PairResponse: { type: 'object', properties: { topic: { type: 'string' }, name: { type: 'string' } } },
    EnergyResponse: {
      type: 'object',
      properties: {
        tariffVndPerKwh: { type: 'number', example: 2500 },
        todayKwh: { type: 'number', example: 1.24 },
        todayCostVnd: { type: 'number', example: 3100 },
        monthEstimateKwh: { type: 'number', example: 37.2 },
        monthEstimateVnd: { type: 'number', example: 93000 },
        activePowerWatts: { type: 'number', example: 70 },
        devices: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', enum: ['lamp', 'fan', 'door', 'arm'] },
              watts: { type: 'number' },
              isOn: { type: 'boolean' },
              minutesToday: { type: 'number' },
              whToday: { type: 'number' },
            },
          },
        },
        days: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              date: { type: 'string', example: '2026-12-07' },
              labelVi: { type: 'string', example: 'T2' },
              labelEn: { type: 'string', example: 'Mon' },
              kwh: { type: 'number', example: 1.12 },
              costVnd: { type: 'number', example: 2800 },
            },
          },
        },
        tips: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              vi: { type: 'string' },
              en: { type: 'string' },
            },
          },
        },
      },
    },
  } },
  paths: {
    '/api/register': { post: { summary: 'Đăng ký tài khoản', requestBody: { required: true, content: { 'application/json': { schema: { '$ref': '#/components/schemas/Credentials' } } } }, responses: { 201: { description: 'Đã tạo tài khoản', content: { 'application/json': { schema: { '$ref': '#/components/schemas/AuthResponse' } } } }, 400: { description: 'Dữ liệu không hợp lệ' }, 409: { description: 'Email đã tồn tại' } } } },
    '/api/login': { post: { summary: 'Đăng nhập', requestBody: { required: true, content: { 'application/json': { schema: { '$ref': '#/components/schemas/Credentials' } } } }, responses: { 200: { description: 'Đăng nhập thành công', content: { 'application/json': { schema: { '$ref': '#/components/schemas/AuthResponse' } } } }, 401: { description: 'Sai thông tin' } } } },
    '/api/me': { get: { summary: 'Kiểm tra phiên đăng nhập và hồ sơ', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Thông tin tài khoản hiện tại' }, 401: { description: 'Chưa đăng nhập' } } } },
    '/api/profile': { post: { summary: 'Cập nhật hồ sơ cá nhân', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đã cập nhật hồ sơ' }, 400: { description: 'Dữ liệu không hợp lệ' }, 401: { description: 'Chưa đăng nhập' } } } },
    '/api/password': { post: { summary: 'Đổi mật khẩu', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đổi mật khẩu thành công' }, 400: { description: 'Mật khẩu không hợp lệ' }, 401: { description: 'Sai mật khẩu hiện tại' } } } },
    '/api/family': { get: { summary: 'Danh sách thành viên gia đình & trạng thái hệ thống', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Thông tin gia đình' }, 401: { description: 'Chưa đăng nhập' } } } },
    '/api/family/members': { post: { summary: 'Thêm thành viên vào gia đình (Chủ nhà)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Đã thêm thành viên' }, 403: { description: 'Không có quyền' } } } },
    '/api/family/role': { post: { summary: 'Đổi vai trò thành viên (Chủ nhà)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đã đổi vai trò' }, 403: { description: 'Không có quyền' } } } },
    '/api/family/remove': { post: { summary: 'Xóa thành viên khỏi gia đình (Chủ nhà)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đã xóa thành viên' }, 403: { description: 'Không có quyền' } } } },
    '/api/family/code': { post: { summary: 'Tạo mã ghép nối mới (Chủ nhà)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Mã ghép nối mới' }, 403: { description: 'Không có quyền' } } } },
    '/api/logout': { post: { summary: 'Đăng xuất', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đã đăng xuất' } } } },
    '/api/pair': { post: { summary: 'Ghép nối với nhà ESP32/Wokwi', security: [{ bearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['code'], properties: { code: { type: 'string', example: 'HOME-2911' } } } } } }, responses: { 200: { description: 'Ghép nối thành công', content: { 'application/json': { schema: { '$ref': '#/components/schemas/PairResponse' } } } }, 401: { description: 'Mã hoặc token không đúng' } } } },
    '/api/pair/status': { get: { summary: 'Trạng thái ghép nối', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Thông tin ghép nối' } } } },
    '/api/home': { get: { summary: 'Thông tin ngôi nhà', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Thông tin ngôi nhà' } } } },
    '/api/devices': { get: { summary: 'Danh sách thiết bị', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Danh sách thiết bị' } } } },
    '/api/state': { get: { summary: 'Trạng thái mới nhất từ ESP32', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Dữ liệu cảm biến và thiết bị' } } } },
    '/api/history': { get: { summary: 'Lịch sử dữ liệu cảm biến từ trước đến hiện tại', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Danh sách điểm lịch sử cảm biến' } } } },
    '/api/energy': { get: { summary: 'Theo dõi điện năng tiêu thụ, công suất tức thời và ước tính chi phí', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Thống kê điện năng hôm nay, 7 ngày gần nhất và từng thiết bị', content: { 'application/json': { schema: { '$ref': '#/components/schemas/EnergyResponse' } } } }, 401: { description: 'Chưa đăng nhập' } } } },
    '/api/door/unlock': { post: { summary: 'Mở cửa bằng mật khẩu PIN', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đã mở cửa' }, 401: { description: 'Sai mật khẩu mở cửa' } } } },
    '/api/door/pin': { post: { summary: 'Đổi mật khẩu mở cửa (Chủ nhà)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đã đổi mật khẩu cửa' }, 401: { description: 'Sai mật khẩu cửa hiện tại' }, 403: { description: 'Chỉ Chủ nhà' } } } },
    '/api/events': { get: { summary: 'Nhật ký hoạt động', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Danh sách sự kiện' } } } },
    '/api/chat': { get: { summary: 'Lịch sử chat gia đình', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Danh sách tin nhắn gia đình' } } }, post: { summary: 'Gửi tin nhắn gia đình hoặc hỏi Trợ lý HomeHub', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Phản hồi từ Trợ lý hoặc tin nhắn gia đình' } } } },
    '/api/command': { post: { summary: 'Gửi lệnh đến ESP32', security: [{ bearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['device', 'value'], properties: { device: { type: 'string', enum: ['lamp', 'fan', 'door', 'arm', 'alarm', 'config'] }, value: { type: 'string', example: 'ON' } } } } } }, responses: { 202: { description: 'Đã đưa lệnh vào broker' }, 400: { description: 'Lệnh không hợp lệ' }, 503: { description: 'Bridge chưa kết nối' } } } },
    '/api/health': { get: { summary: 'Health check', responses: { 200: { description: 'Dịch vụ hoạt động' } } } },
  },
}
async function readJson(req) {
  let body = ''
  for await (const chunk of req) body += chunk
  if (body.length > 8192) throw new Error('Payload quá lớn')
  return JSON.parse(body || '{}')
}

const http = createHttpServer(async (req, res) => {
  if (req.url?.startsWith('/api/')) console.log('[API] %s %s', req.method, req.url)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders)
    return res.end()
  }
  if (req.url === '/api/register' && req.method === 'POST') {
    try {
      const { email, password, name } = await readJson(req)
      const normalizedEmail = String(email ?? '').trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(normalizedEmail) || String(password ?? '').length < 6) return json(res, 400, { error: 'Email không hợp lệ hoặc mật khẩu dưới 6 ký tự.' })
      if (users.has(normalizedEmail)) return json(res, 409, { error: 'Email đã được đăng ký.' })
      const displayName = String(name ?? '').trim().slice(0, 60) || normalizedEmail.split('@')[0]
      const record = createUserRecord(normalizedEmail, String(password), displayName)
      users.set(normalizedEmail, record)
      addEvent(`Đăng ký tài khoản ${normalizedEmail}`)
      return json(res, 201, { email: normalizedEmail, accessToken: createSession(normalizedEmail), profile: publicProfile(normalizedEmail, record) })
    } catch { return json(res, 400, { error: 'Dữ liệu đăng ký không hợp lệ.' }) }
  }
  if (req.url === '/api/login' && req.method === 'POST') {
    try {
      const { email, password } = await readJson(req)
      const normalizedEmail = String(email ?? '').trim().toLowerCase()
      const stored = users.get(normalizedEmail)
      if (!stored || !passwordMatches(String(password ?? ''), stored)) return json(res, 401, { error: 'Email hoặc mật khẩu không đúng.' })
      addEvent(`Đăng nhập ${normalizedEmail}`)
      return json(res, 200, { email: normalizedEmail, accessToken: createSession(normalizedEmail), profile: publicProfile(normalizedEmail, stored) })
    } catch { return json(res, 400, { error: 'Dữ liệu đăng nhập không hợp lệ.' }) }
  }
  if (req.url === '/api/me' && req.method === 'GET') {
    const email = authenticatedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập.' })
    return json(res, 200, publicProfile(email, users.get(email)))
  }
  if (req.url === '/api/profile' && req.method === 'POST') {
    const email = authenticatedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập.' })
    try {
      const { name, phone, homeName } = await readJson(req)
      const stored = users.get(email)
      if (!stored) return json(res, 404, { error: 'Không tìm thấy tài khoản.' })
      const nextName = String(name ?? '').trim().slice(0, 60)
      const nextPhone = String(phone ?? '').trim().slice(0, 20)
      const nextHome = String(homeName ?? '').trim().slice(0, 50)
      if (!nextName) return json(res, 400, { error: 'Tên hiển thị không được để trống.' })
      stored.name = nextName
      stored.phone = nextPhone
      if (nextHome && isOwner(email)) {
        sharedHomeName = nextHome
        stored.homeName = nextHome
      }
      addEvent(`${email} cập nhật hồ sơ cá nhân`)
      return json(res, 200, publicProfile(email, stored))
    } catch { return json(res, 400, { error: 'Dữ liệu hồ sơ không hợp lệ.' }) }
  }
  if (req.url === '/api/password' && req.method === 'POST') {
    const email = authenticatedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập.' })
    try {
      const { currentPassword, newPassword } = await readJson(req)
      const stored = users.get(email)
      if (!stored || !passwordMatches(String(currentPassword ?? ''), stored)) return json(res, 401, { error: 'Mật khẩu hiện tại không đúng.' })
      if (String(newPassword ?? '').length < 6) return json(res, 400, { error: 'Mật khẩu mới phải từ 6 ký tự trở lên.' })
      const nextHash = passwordHash(String(newPassword))
      stored.salt = nextHash.salt
      stored.hash = nextHash.hash
      addEvent(`${email} đã đổi mật khẩu`)
      return json(res, 200, { ok: true, message: 'Đổi mật khẩu thành công.' })
    } catch { return json(res, 400, { error: 'Dữ liệu đổi mật khẩu không hợp lệ.' }) }
  }
  if (req.url === '/api/logout' && req.method === 'POST') {
    const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim()
    sessions.delete(token)
    return json(res, 200, { ok: true })
  }
  if (req.url === '/api/pair' && req.method === 'POST') {
    try {
      const email = authenticatedEmail(req)
      if (!email) return json(res, 401, { error: 'Cần đăng nhập trước khi ghép nối.' })
      const { code } = await readJson(req)
      if (String(code ?? '').trim().toUpperCase() !== pairingCode.toUpperCase()) return json(res, 401, { error: 'Mã ghép nối không đúng.' })
      userHomes.set(email, pairingTopic)
      const stored = users.get(email)
      const homeName = stored?.homeName || 'Nhà ESP32'
      addEvent(`${email} ghép nối ${homeName}`)
      return json(res, 200, { topic: pairingTopic, name: homeName, email })
    } catch { return json(res, 400, { error: 'Mã ghép nối không hợp lệ.' }) }
  }
  if (req.url === '/api/pair/status' && req.method === 'GET') {
    const email = authenticatedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập.' })
    return json(res, 200, { paired: userHomes.has(email), topic: userHomes.get(email) ?? null, name: userHomes.has(email) ? 'Nhà ESP32' : null })
  }
  if (req.url === '/api/home' && req.method === 'GET') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    return json(res, 200, { name: 'Nhà ESP32', topic: userHomes.get(email), online: remoteConnected, lastStateAt: latestState?.at ?? null })
  }
  if (req.url === '/api/devices' && req.method === 'GET') {
    if (!pairedEmail(req)) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    return json(res, 200, {
      devices: [
        { id: 'lamp', name: 'Đèn thông minh', commands: ['AUTO', 'ON', 'OFF'] },
        { id: 'fan', name: 'Quạt thông minh', commands: ['AUTO', 'ON', 'OFF'] },
        { id: 'door', name: 'Cửa ra vào', commands: ['OPEN', 'CLOSE'] },
        { id: 'arm', name: 'Hệ thống an ninh', commands: ['AUTO', 'ON', 'OFF'] },
        { id: 'alarm', name: 'Còi báo động', commands: ['TEST', 'OFF'] },
      ],
    })
  }
  if (req.url === '/api/state' && req.method === 'GET') {
    if (!pairedEmail(req)) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    return latestState ? json(res, 200, latestState) : json(res, 200, { available: false, message: 'Chưa nhận trạng thái từ ESP32.' })
  }
  if (req.url === '/api/events' && req.method === 'GET') {
    if (!authenticatedEmail(req)) return json(res, 401, { error: 'Cần đăng nhập.' })
    return json(res, 200, { events })
  }
  if (req.url === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true, mqttRemote: remoteConnected, stateAvailable: Boolean(latestState), uptime: process.uptime() })
  if (req.url === '/api/family' && req.method === 'GET') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    return json(res, 200, familySummary(email))
  }
  if (req.url === '/api/family/members' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    if (!isOwner(email)) return json(res, 403, { error: 'Chỉ Chủ nhà mới có quyền thêm thành viên.' })
    try {
      const { memberEmail: rawEmail, name, password, role } = await readJson(req)
      const normalized = String(rawEmail ?? '').trim().toLowerCase()
      const memberName = String(name ?? '').trim().slice(0, 60)
      const memberRole = role === 'Chủ nhà' ? 'Chủ nhà' : 'Thành viên'
      if (!/^\S+@\S+\.\S+$/.test(normalized) || !memberName) return json(res, 400, { error: 'Email hoặc tên thành viên không hợp lệ.' })
      if (!users.has(normalized) && String(password ?? '').length < 6) return json(res, 400, { error: 'Mật khẩu thành viên mới phải từ 6 ký tự.' })
      if (users.has(normalized)) {
        const existing = users.get(normalized)
        existing.name = memberName
        existing.role = memberRole
      } else {
        users.set(normalized, createUserRecord(normalized, String(password), memberName, memberRole))
      }
      userHomes.set(normalized, pairingTopic)
      addEvent(`${email} thêm ${memberName} (${memberRole}) vào gia đình`)
      return json(res, 201, familySummary(email))
    } catch { return json(res, 400, { error: 'Dữ liệu thành viên không hợp lệ.' }) }
  }
  if (req.url === '/api/family/role' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    if (!isOwner(email)) return json(res, 403, { error: 'Chỉ Chủ nhà mới có quyền đổi vai trò.' })
    try {
      const { memberEmail: targetEmail, role } = await readJson(req)
      const normalized = String(targetEmail ?? '').trim().toLowerCase()
      const target = users.get(normalized)
      if (!target || !userHomes.has(normalized)) return json(res, 404, { error: 'Không tìm thấy thành viên trong nhà.' })
      if (normalized === email) return json(res, 400, { error: 'Không thể tự hạ quyền chính mình.' })
      target.role = role === 'Chủ nhà' ? 'Chủ nhà' : 'Thành viên'
      addEvent(`${email} đổi quyền ${normalized} thành ${target.role}`)
      return json(res, 200, familySummary(email))
    } catch { return json(res, 400, { error: 'Dữ liệu phân quyền không hợp lệ.' }) }
  }
  if (req.url === '/api/family/remove' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    if (!isOwner(email)) return json(res, 403, { error: 'Chỉ Chủ nhà mới có quyền xóa thành viên.' })
    try {
      const { memberEmail: targetEmail } = await readJson(req)
      const normalized = String(targetEmail ?? '').trim().toLowerCase()
      if (normalized === email) return json(res, 400, { error: 'Không thể tự xóa chính mình.' })
      userHomes.delete(normalized)
      addEvent(`${email} đã xóa ${normalized} khỏi gia đình`)
      return json(res, 200, familySummary(email))
    } catch { return json(res, 400, { error: 'Dữ liệu xóa thành viên không hợp lệ.' }) }
  }
  if (req.url === '/api/family/code' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    if (!isOwner(email)) return json(res, 403, { error: 'Chỉ Chủ nhà mới có quyền đổi mã ghép nối.' })
    pairingCode = 'HOME-' + randomBytes(3).toString('hex').toUpperCase().slice(0, 5)
    addEvent(`${email} tạo mã ghép nối mới`)
    return json(res, 200, familySummary(email))
  }
  if (req.url === '/api/history' && req.method === 'GET') {
    if (!pairedEmail(req)) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    return json(res, 200, { history: sensorHistory.slice(-30) })
  }
  if ((req.url === '/api/energy' || req.url?.startsWith('/api/energy?')) && req.method === 'GET') {
    if (!authenticatedEmail(req)) return json(res, 401, { error: 'Cần đăng nhập.' })
    return json(res, 200, getEnergySnapshot())
  }
  if (req.url === '/api/door/unlock' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    try {
      const { pin } = await readJson(req)
      if (String(pin ?? '').trim() !== doorPin) {
        addEvent(`${email} nhập sai mật khẩu mở cửa`)
        return json(res, 401, { error: 'Mật khẩu mở cửa không đúng.' })
      }
      if (!localBridge?.connected) return json(res, 503, { error: 'Bridge MQTT nội bộ chưa kết nối.' })
      localBridge.publish(`${topic}/cmd/door`, `OPEN:${doorPin}`)
      applyCommandToEnergy('door', 'OPEN')
      addEvent(`${email} đã mở cửa bằng mật khẩu`)
      return json(res, 200, { unlocked: true })
    } catch { return json(res, 400, { error: 'Dữ liệu mật khẩu cửa không hợp lệ.' }) }
  }
  if (req.url === '/api/door/pin' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    if (!isOwner(email)) return json(res, 403, { error: 'Chỉ Chủ nhà mới có quyền đổi mật khẩu cửa.' })
    try {
      const { currentPin, newPin } = await readJson(req)
      if (String(currentPin ?? '').trim() !== doorPin) return json(res, 401, { error: 'Mật khẩu cửa hiện tại không đúng.' })
      const next = String(newPin ?? '').trim()
      if (!/^\S{4,12}$/.test(next)) return json(res, 400, { error: 'Mật khẩu cửa mới phải gồm 4–12 ký tự không chứa dấu cách.' })
      doorPin = next
      if (localBridge?.connected) localBridge.publish(`${topic}/cmd/doorPin`, doorPin)
      addEvent(`${email} đã đổi mật khẩu mở cửa`)
      return json(res, 200, { ok: true, message: 'Đã cập nhật mật khẩu mở cửa.' })
    } catch { return json(res, 400, { error: 'Dữ liệu đổi mật khẩu cửa không hợp lệ.' }) }
  }
  if (req.url === '/api/chat' && req.method === 'GET') {
    if (!pairedEmail(req)) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    return json(res, 200, { messages: chatMessages })
  }
  if ((req.url === '/api/chat' || req.url?.startsWith('/api/chat?')) && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    try {
      const { text, mode, channel, lang = 'vi' } = await readJson(req)
      const effectiveMode = channel === 'family' || mode === 'family' ? 'family' : 'bot'
      const clean = String(text ?? '').trim().slice(0, 300)
      if (!clean) return json(res, 400, { error: 'Tin nhắn không được để trống.' })
      if (effectiveMode === 'family') {
        const stored = users.get(email)
        const msg = {
          id: `${Date.now()}-${randomBytes(3).toString('hex')}`,
          channel: 'family',
          senderEmail: email,
          senderName: stored?.name || email.split('@')[0],
          role: stored?.role || 'Thành viên',
          text: clean,
          at: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        }
        chatMessages.push(msg)
        if (chatMessages.length > 80) chatMessages.splice(0, chatMessages.length - 80)
        if (localBridge?.connected) localBridge.publish(`${topic}/chat`, JSON.stringify(msg))
        addEvent(`${msg.senderName} nhắn tin gia đình`)
        return json(res, 201, { ok: true, message: msg, messages: chatMessages })
      }
      const reply = handleAssistantChat(email, clean, lang)
      return json(res, 200, {
        ok: true,
        channel: 'assistant',
        reply,
        text: reply.text,
        executedCommand: reply.executedCommand ?? null,
      })
    } catch { return json(res, 400, { error: 'Dữ liệu tin nhắn không hợp lệ.' }) }
  }
  if (req.url === '/api/command' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    try {
      const { device, value } = await readJson(req)
      if (!isOwner(email) && ['arm', 'alarm', 'config'].includes(device)) {
        return json(res, 403, { error: 'Chỉ Chủ nhà mới có quyền chỉnh bảo vệ và ngưỡng tự động.' })
      }
      if (device === 'door' && value === 'OPEN') {
        return json(res, 403, { error: 'Mở cửa yêu cầu nhập mật khẩu.' })
      }
      const valid = {
        lamp: ['AUTO', 'ON', 'OFF'],
        fan: ['AUTO', 'ON', 'OFF'],
        door: ['OPEN', 'CLOSE'],
        arm: ['AUTO', 'ON', 'OFF'],
        alarm: ['OFF', 'TEST'],
      }
      const isValidConfig = device === 'config' && typeof value === 'string' && value.length > 0 && value.length <= 96
      if (!isValidConfig && !valid[device]?.includes(value)) return json(res, 400, { error: 'device/value không hợp lệ.' })
      if (!localBridge?.connected) return json(res, 503, { error: 'Bridge MQTT nội bộ chưa kết nối.' })
      localBridge.publish(`${topic}/cmd/${device}`, value)
      applyCommandToEnergy(device, value)
      addEvent(`${email} gửi lệnh ${device}:${value}`)
      return json(res, 202, { accepted: true, device, value })
    } catch { return json(res, 400, { error: 'Dữ liệu lệnh không hợp lệ.' }) }
  }
  if (req.url === '/openapi.json' && req.method === 'GET') return json(res, 200, openApi)
  if ((req.url === '/docs' || req.url === '/docs/' || req.url === '/swagger' || req.url === '/swagger/') && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    return res.end(`<!doctype html><html lang="vi"><head><title>HomeHub API Docs</title><link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script><script>window.ui=SwaggerUIBundle({url:'/openapi.json',dom_id:'#swagger-ui',persistAuthorization:true})</script></body></html>`)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
  const reqPath = (req.url ?? '/').split('?')[0]
  if (reqPath === '/config.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ topic, remote: remoteUrl || null }))
    return
  }
  if (serveStaticWeb(res, reqPath, req.method)) return
  if (reqPath === '/') {
    return json(res, 200, { name: 'HomeHub Backend', uiBuilt: false, docs: '/docs', health: '/api/health', mqtt: '/mqtt' })
  }
  res.writeHead(404).end('Không tìm thấy tài nguyên')
})

const ws = new WebSocketServer({ noServer: true, maxPayload: 16384 })
http.on('upgrade', (request, socket, head) => {
  // Native React Native WebSocket clients do not send a browser Origin header.
  // Browser clients must still match the local/Render host to avoid cross-site access.
  let validOrigin = true
  if (request.headers.origin) {
    try {
      const originUrl = new URL(request.headers.origin)
      const rawHost = String(request.headers['x-forwarded-host'] ?? request.headers.host ?? '').split(',')[0].trim()
      const hostName = rawHost.split(':')[0]
      // ALLOWED_ORIGINS: comma-separated list of trusted origins (e.g. cloud Render domain)
      const allowedOrigins = process.env.ALLOWED_ORIGINS
        ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
        : []
      validOrigin =
        originUrl.hostname === hostName ||
        originUrl.hostname === 'localhost' ||
        originUrl.hostname === '127.0.0.1' ||
        allowedOrigins.includes(originUrl.origin) ||
        allowedOrigins.includes(originUrl.hostname)
    } catch { validOrigin = false }
  }
  const upgradePath = (request.url ?? '/').split('?')[0]
  if (upgradePath !== '/mqtt' || !validOrigin) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  ws.handleUpgrade(request, socket, head, (client) => {
    broker.handle(createWebSocketStream(client))
  })
})

function startBridge() {
  const options = { keepalive: 20, connectTimeout: 6000, reconnectPeriod: 2500, queueQoSZero: false }
  const localHost = mqttHost === '0.0.0.0' ? '127.0.0.1' : mqttHost
  const local = mqtt.connect('mqtt://' + localHost + ':' + mqttPort, options)
  const remote = remoteUrl ? mqtt.connect(remoteUrl, options) : null
  localBridge = local
  remoteBridge = remote

  local.on('connect', () => local.subscribe(commandTopic))
  local.on('message', (destination, payload, packet) => {
    const cmdPrefix = `${topic}/cmd/`
    if (destination.startsWith(cmdPrefix)) {
      const cmdDevice = destination.slice(cmdPrefix.length)
      applyCommandToEnergy(cmdDevice, payload.toString())
    }
    if (remote?.connected && !packet.retain) remote.publish(destination, payload)
  })
  local.on('error', (error) => console.error('Bridge nội bộ:', error.message))

  if (remote) {
    remote.on('connect', () => {
      remoteConnected = true
      console.log('Bridge MQTT đã kết nối: %s', remoteUrl)
      remote.subscribe(stateTopic)
      remote.publish(`${topic}/cmd/doorPin`, doorPin)
    })
    remote.on('message', (destination, payload, packet) => {
      if (destination === stateTopic) {
        try {
          const parsed = JSON.parse(payload.toString())
          latestState = { ...parsed, at: new Date().toISOString() }
          recordHistory(parsed)
          applyDeviceStateToEnergy({
            lamp: typeof parsed.lamp === 'boolean' ? parsed.lamp : undefined,
            fan: typeof parsed.fan === 'boolean' ? parsed.fan : undefined,
            door: typeof parsed.door === 'boolean' ? parsed.door : undefined,
            arm: typeof parsed.armed === 'boolean' ? parsed.armed : typeof parsed.arm === 'boolean' ? parsed.arm : undefined,
          })
        } catch { latestState = null }
      }
      if (local.connected && !packet.retain) local.publish(destination, payload)
    })
    remote.on('error', (error) => console.error('Bridge Wokwi:', error.message || error.code || error))
    remote.on('close', () => { remoteConnected = false })
  }
}

for (const server of [tcp, http]) {
  server.on('error', (error) => {
    console.error(error.message)
    process.exit(1)
  })
}
tcp.listen(mqttPort, mqttHost, () => {
  console.log('Broker MQTT: mqtt://%s:%s · %s', mqttHost, mqttPort, topic)
  startBridge()
})
http.listen(webPort, webHost, () => {
  console.log('API & MQTT WS: http://%s:%s', webHost, webPort)
  console.log('Mã ghép nối demo: %s · topic: %s', pairingCode, pairingTopic)
})
