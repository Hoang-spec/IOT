import { createServer as createHttpServer } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import aedes from 'aedes'
import mqtt from 'mqtt'
import { WebSocketServer, createWebSocketStream } from 'ws'

const require = createRequire(import.meta.url)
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
let latestState = null
let localBridge = null
let remoteBridge = null
let remoteConnected = false
const pairingCode = process.env.PAIRING_CODE ?? 'HOME-8F42K'
const pairingTopic = topic

function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') }
}
function passwordMatches(password, stored) {
  const actual = scryptSync(password, stored.salt, 64)
  const expected = Buffer.from(stored.hash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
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
  } },
  paths: {
    '/api/register': { post: { summary: 'Đăng ký tài khoản', requestBody: { required: true, content: { 'application/json': { schema: { '$ref': '#/components/schemas/Credentials' } } } }, responses: { 201: { description: 'Đã tạo tài khoản', content: { 'application/json': { schema: { '$ref': '#/components/schemas/AuthResponse' } } } }, 400: { description: 'Dữ liệu không hợp lệ' }, 409: { description: 'Email đã tồn tại' } } } },
    '/api/login': { post: { summary: 'Đăng nhập', requestBody: { required: true, content: { 'application/json': { schema: { '$ref': '#/components/schemas/Credentials' } } } }, responses: { 200: { description: 'Đăng nhập thành công', content: { 'application/json': { schema: { '$ref': '#/components/schemas/AuthResponse' } } } }, 401: { description: 'Sai thông tin' } } } },
    '/api/me': { get: { summary: 'Kiểm tra phiên đăng nhập', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Tài khoản hiện tại' }, 401: { description: 'Chưa đăng nhập' } } } },
    '/api/logout': { post: { summary: 'Đăng xuất', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Đã đăng xuất' } } } },
    '/api/pair': { post: { summary: 'Ghép nối với nhà ESP32/Wokwi', security: [{ bearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['code'], properties: { code: { type: 'string', example: 'HOME-8F42K' } } } } } }, responses: { 200: { description: 'Ghép nối thành công', content: { 'application/json': { schema: { '$ref': '#/components/schemas/PairResponse' } } } }, 401: { description: 'Mã hoặc token không đúng' } } } },
    '/api/pair/status': { get: { summary: 'Trạng thái ghép nối', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Thông tin ghép nối' } } } },
    '/api/home': { get: { summary: 'Thông tin ngôi nhà', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Thông tin ngôi nhà' } } } },
    '/api/devices': { get: { summary: 'Danh sách thiết bị', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Danh sách thiết bị' } } } },
    '/api/state': { get: { summary: 'Trạng thái mới nhất từ ESP32', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Dữ liệu cảm biến và thiết bị' } } } },
    '/api/events': { get: { summary: 'Nhật ký hoạt động', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Danh sách sự kiện' } } } },
    '/api/command': { post: { summary: 'Gửi lệnh đến ESP32', security: [{ bearerAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['device', 'value'], properties: { device: { type: 'string', enum: ['lamp', 'fan', 'door'] }, value: { type: 'string', enum: ['AUTO', 'ON', 'OFF', 'OPEN', 'CLOSE'] } } } } } }, responses: { 202: { description: 'Đã đưa lệnh vào broker' }, 400: { description: 'Lệnh không hợp lệ' }, 503: { description: 'Bridge chưa kết nối' } } } },
    '/api/health': { get: { summary: 'Health check', responses: { 200: { description: 'Dịch vụ hoạt động' } } } },
  },
}
async function readJson(req) {
  let body = ''
  for await (const chunk of req) body += chunk
  if (body.length > 8192) throw new Error('Payload quá lớn')
  return JSON.parse(body || '{}')
}

const pages = new Map([
  ['/', ['text/html; charset=utf-8', new URL('../frontend/index.html', import.meta.url)]],
  ['/style.css', ['text/css; charset=utf-8', new URL('../frontend/style.css', import.meta.url)]],
  ['/app.js', ['text/javascript; charset=utf-8', new URL('../frontend/app.js', import.meta.url)]],
  ['/vendor/mqtt.js', ['text/javascript; charset=utf-8', resolve(require.resolve('mqtt/package.json'), '../dist/mqtt.min.js')]],
])
const http = createHttpServer(async (req, res) => {
  if (req.url === '/api/register' && req.method === 'POST') {
    try {
      const { email, password } = await readJson(req)
      const normalizedEmail = String(email ?? '').trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(normalizedEmail) || String(password ?? '').length < 6) return json(res, 400, { error: 'Email không hợp lệ hoặc mật khẩu dưới 6 ký tự.' })
      if (users.has(normalizedEmail)) return json(res, 409, { error: 'Email đã được đăng ký.' })
      users.set(normalizedEmail, passwordHash(String(password)))
      addEvent(`Đăng ký tài khoản ${normalizedEmail}`)
      return json(res, 201, { email: normalizedEmail, accessToken: createSession(normalizedEmail) })
    } catch { return json(res, 400, { error: 'Dữ liệu đăng ký không hợp lệ.' }) }
  }
  if (req.url === '/api/login' && req.method === 'POST') {
    try {
      const { email, password } = await readJson(req)
      const normalizedEmail = String(email ?? '').trim().toLowerCase()
      const stored = users.get(normalizedEmail)
      if (!stored || !passwordMatches(String(password ?? ''), stored)) return json(res, 401, { error: 'Email hoặc mật khẩu không đúng.' })
      addEvent(`Đăng nhập ${normalizedEmail}`)
      return json(res, 200, { email: normalizedEmail, accessToken: createSession(normalizedEmail) })
    } catch { return json(res, 400, { error: 'Dữ liệu đăng nhập không hợp lệ.' }) }
  }
  if (req.url === '/api/me' && req.method === 'GET') {
    const email = authenticatedEmail(req)
    return email ? json(res, 200, { email }) : json(res, 401, { error: 'Cần đăng nhập.' })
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
      addEvent(`${email} ghép nối Nhà ESP32`)
      return json(res, 200, { topic: pairingTopic, name: 'Nhà ESP32', email })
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
    return json(res, 200, { devices: [{ id: 'lamp', name: 'Đèn thông minh', commands: ['AUTO', 'ON', 'OFF'] }, { id: 'fan', name: 'Quạt thông minh', commands: ['AUTO', 'ON', 'OFF'] }, { id: 'door', name: 'Cửa ra vào', commands: ['OPEN', 'CLOSE'] }] })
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
  if (req.url === '/api/command' && req.method === 'POST') {
    const email = pairedEmail(req)
    if (!email) return json(res, 401, { error: 'Cần đăng nhập và ghép nối.' })
    try {
      const { device, value } = await readJson(req)
      const valid = { lamp: ['AUTO', 'ON', 'OFF'], fan: ['AUTO', 'ON', 'OFF'], door: ['OPEN', 'CLOSE'] }
      if (!valid[device]?.includes(value)) return json(res, 400, { error: 'device/value không hợp lệ.' })
      if (!localBridge?.connected) return json(res, 503, { error: 'Bridge MQTT nội bộ chưa kết nối.' })
      localBridge.publish(`${topic}/cmd/${device}`, value)
      addEvent(`${email} gửi lệnh ${device}:${value}`)
      return json(res, 202, { accepted: true, device, value })
    } catch { return json(res, 400, { error: 'Dữ liệu lệnh không hợp lệ.' }) }
  }
  if (req.url === '/openapi.json' && req.method === 'GET') return json(res, 200, openApi)
  if ((req.url === '/docs' || req.url === '/docs/' || req.url === '/swagger' || req.url === '/swagger/') && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    return res.end(`<!doctype html><html lang="vi"><head><title>HomeHub API Docs</title><link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head><body><div id="swagger-ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script><script>window.ui=SwaggerUIBundle({url:'/openapi.json',dom_id:'#swagger-ui',persistAuthorization:true})</script></body></html>`)
  }
  if (req.method !== 'GET') return res.writeHead(405).end()
  if (req.url === '/config.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ topic, remote: remoteUrl || null }))
    return
  }
  const page = pages.get(req.url)
  if (!page) {
    res.writeHead(404).end('Không tìm thấy trang')
    return
  }
  try {
    const content = await readFile(page[1])
    res.writeHead(200, { 'Content-Type': page[0], 'X-Content-Type-Options': 'nosniff' })
    res.end(content)
  } catch (error) {
    console.error(error.message)
    res.writeHead(500).end('Không tải được tài nguyên')
  }
})

const ws = new WebSocketServer({ noServer: true, maxPayload: 16384 })
http.on('upgrade', (request, socket, head) => {
  // Native React Native WebSocket clients do not send a browser Origin header.
  // Browser clients must still match the local host to avoid cross-site access.
  let validOrigin = true
  if (request.headers.origin) {
    try { validOrigin = new URL(request.headers.origin).host === request.headers.host } catch { validOrigin = false }
  }
  if (request.url !== '/mqtt' || !validOrigin) {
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
  const remote = mqtt.connect(remoteUrl, options)
  localBridge = local
  remoteBridge = remote

  local.on('connect', () => local.subscribe(commandTopic))
  remote.on('connect', () => {
    remoteConnected = true
    console.log('Bridge MQTT đã kết nối: %s', remoteUrl)
    remote.subscribe(stateTopic)
  })
  local.on('message', (destination, payload, packet) => {
    if (remote.connected && !packet.retain) remote.publish(destination, payload)
  })
  remote.on('message', (destination, payload, packet) => {
    if (destination === stateTopic) {
      try { latestState = { ...JSON.parse(payload.toString()), at: new Date().toISOString() } } catch { latestState = null }
    }
    if (local.connected && !packet.retain) local.publish(destination, payload)
  })
  local.on('error', (error) => console.error('Bridge nội bộ:', error.message))
  remote.on('error', (error) => console.error('Bridge Wokwi:', error.message || error.code || error))
  remote.on('close', () => { remoteConnected = false })
}

for (const server of [tcp, http]) {
  server.on('error', (error) => {
    console.error(error.message)
    process.exit(1)
  })
}
tcp.listen(mqttPort, mqttHost, () => {
  console.log('Broker MQTT: mqtt://%s:%s · %s', mqttHost, mqttPort, topic)
  if (remoteUrl) startBridge()
})
http.listen(webPort, webHost, () => {
  console.log('Giao diện: http://%s:%s', webHost, webPort)
  console.log('Mã ghép nối demo: %s · topic: %s', pairingCode, pairingTopic)
})
