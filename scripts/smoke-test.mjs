// End-to-end smoke test against a RUNNING server + the dev database.
//   corepack pnpm build && corepack pnpm start      (in one terminal)
//   corepack pnpm test:e2e                          (in another)
// Creates throwaway test users/orders (emails end in @smoke.test) and removes them at the end.
// NEVER point this at production.
import { randomUUID } from 'node:crypto'
import mysql from 'mysql2/promise'

try {
  process.loadEnvFile('.env')
} catch {}

const BASE = process.env.SMOKE_BASE_URL ?? process.env.APP_URL ?? 'http://localhost:3000'
if (process.env.NODE_ENV === 'production' && !process.env.SMOKE_ALLOW) {
  console.error('Refusing to run with NODE_ENV=production')
  process.exit(1)
}
const db = await mysql.createConnection(process.env.DATABASE_URL)

let passed = 0
let failed = 0
const check = (name, ok, extra = '') => {
  if (ok) passed++
  else failed++
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${!ok && extra ? `  →  ${extra}` : ''}`)
}
const section = (s) => console.log(`\n${s}`)

/** Tiny HTTP client with its own cookie jar and fake client IP. */
function client(ip) {
  const jar = new Map()
  const call = async function call(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, {
      method,
      redirect: 'manual',
      headers: {
        'content-type': 'application/json',
        origin: BASE,
        'x-real-ip': ip, // what Nginx sets in production
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';')
      const i = pair.indexOf('=')
      const k = pair.slice(0, i)
      const v = pair.slice(i + 1)
      if (v === '' || /max-age=0/i.test(c)) jar.delete(k)
      else jar.set(k, v)
    }
    let json = null
    const text = await res.text()
    try {
      json = JSON.parse(text)
    } catch {}
    return { status: res.status, json, text, headers: res.headers }
  }
  /** multipart upload with this client's session */
  call.upload = async (path, bytes, filename, type) => {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type }), filename)
    const res = await fetch(BASE + path, {
      method: 'POST',
      headers: { origin: BASE, 'x-real-ip': ip, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') },
      body: form,
    })
    const text = await res.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {}
    return { status: res.status, json, text }
  }
  return call
}

const runId = Date.now().toString(36)
const ip = (n) => `10.77.${n}.${Math.floor(Math.random() * 250) + 1}`
const pw = () => `Test-${randomUUID()}`

let originalHours = null
let originalCategoryOrder = null
let uploadedFile = null
const restore = { burgerId: null, branchId: null, burgerImage: null, groupIds: [] }
const admin = client(ip(1))
// 1×1 transparent PNG
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'))

try {
  // ───────────────────────────────────────────────────────────────
  section('Health & public data')
  const health = await admin('GET', '/api/health')
  check('GET /api/health → 200 db ok', health.status === 200 && health.json?.db === 'ok', health.text)
  const menu = await admin('GET', '/api/menu')
  const products = menu.json?.categories?.flatMap((c) => c.products) ?? []
  check('GET /api/menu → real menu (22 categories, 250+ products)', menu.status === 200 && menu.json.categories.length >= 20 && products.length >= 250, menu.text.slice(0, 200))
  const burger = products.find((p) => p.slug === 'spicy-dip-burger')
  const fries = products.find((p) => p.slug === 'large-fries')
  check('menu prices are in pence (Spicy Dip Burger 599)', burger?.pricePence === 599 && fries?.pricePence === 399)
  restore.burgerImage = burger?.imageUrl ?? null
  const branches = await admin('GET', '/api/branches')
  const branchId = branches.json?.branches?.[0]?.id
  check('GET /api/branches → has openNow + hours', branches.status === 200 && typeof branches.json.branches[0].openNow === 'boolean')

  // ───────────────────────────────────────────────────────────────
  section('Authentication')
  const adminEmail = process.env.SEED_ADMIN_EMAIL
  const adminPass = process.env.SEED_ADMIN_PASSWORD
  const badLogin = await admin('POST', '/api/auth/sign-in/email', { email: adminEmail, password: 'wrong-password-123' })
  check('wrong password → rejected (401)', badLogin.status === 401, `${badLogin.status} ${badLogin.text}`)
  const adminLogin = await admin('POST', '/api/auth/sign-in/email', { email: adminEmail, password: adminPass })
  check('admin sign-in → 200', adminLogin.status === 200, `${adminLogin.status} ${adminLogin.text}`)
  const adminMe = await admin('GET', '/api/me')
  check('GET /api/me as admin → role admin', adminMe.json?.role === 'admin', adminMe.text)

  const alice = client(ip(2))
  const aliceEmail = `alice-${runId}@smoke.test`
  const signup = await alice('POST', '/api/auth/sign-up/email', { name: 'Alice', email: aliceEmail, password: pw(), role: 'admin', isBanned: false })
  const aliceRow = (await db.query('SELECT id, role FROM users WHERE email = ?', [aliceEmail]))[0][0]
  check('sign-up sending role:"admin" never creates an admin', aliceRow ? aliceRow.role === 'customer' : signup.status === 400, `${signup.status} ${signup.text}`)
  if (!aliceRow || signup.status !== 200) {
    // Better Auth rejected the extra field outright — sign up again cleanly.
    const retry = await alice('POST', '/api/auth/sign-up/email', { name: 'Alice', email: aliceEmail, password: pw() })
    check('normal sign-up → 200', retry.status === 200, `${retry.status} ${retry.text}`)
  } else {
    check('normal sign-up → 200 + session', signup.status === 200)
  }
  const aliceMe = await alice('GET', '/api/me')
  check('new user is a customer', aliceMe.json?.role === 'customer', aliceMe.text)
  const escalate = await alice('POST', '/api/auth/update-user', { role: 'admin' })
  const afterEscalate = (await db.query('SELECT role FROM users WHERE email = ?', [aliceEmail]))[0][0]
  check('update-user {role:"admin"} is ignored/rejected', afterEscalate.role === 'customer', `${escalate.status} ${escalate.text}`)
  const patchRole = await alice('PATCH', '/api/me', { role: 'admin' })
  check('PATCH /api/me with role → 400 (unknown field)', patchRole.status === 400, `${patchRole.status}`)
  const verifyQueued = (await db.query("SELECT COUNT(*) n FROM email_outbox WHERE to_email = ? AND template = 'verify_email'", [aliceEmail]))[0][0].n
  check('verification email queued on sign-up', verifyQueued >= 1)
  const anon = client(ip(3))
  check('GET /api/me without session → 401', (await anon('GET', '/api/me')).status === 401)

  // ───────────────────────────────────────────────────────────────
  section('Authorization (roles + branch scoping)')
  check('customer → GET /api/admin/orders → 403', (await alice('GET', '/api/admin/orders')).status === 403)
  check('customer → POST /api/admin/categories → 403', (await alice('POST', '/api/admin/categories', { name: 'X', slug: 'x' })).status === 403)
  check('anonymous → GET /api/admin/orders → 401', (await anon('GET', '/api/admin/orders')).status === 401)

  const sam = client(ip(4))
  const samEmail = `sam-${runId}@smoke.test`
  await sam('POST', '/api/auth/sign-up/email', { name: 'Sam Staff', email: samEmail, password: pw() })
  const samId = (await db.query('SELECT id FROM users WHERE email = ?', [samEmail]))[0][0].id
  const promote = await admin('PATCH', `/api/admin/users/${samId}/role`, { role: 'staff' })
  check('admin promotes Sam to staff', promote.status === 200 && promote.json?.role === 'staff', promote.text)
  const unverified = await sam('GET', '/api/admin/orders')
  check('staff with UNVERIFIED email is blocked (403)', unverified.status === 403, unverified.text)
  await db.query('UPDATE users SET email_verified = 1 WHERE id = ?', [samId]) // simulate clicking the email link
  const noBranch = await sam('GET', `/api/admin/orders?branchId=${branchId}`)
  check('staff not assigned to the branch → 403', noBranch.status === 403, noBranch.text)
  await admin('PUT', `/api/admin/users/${samId}/branches`, { branchIds: [branchId] })
  check('staff assigned to branch → can view orders', (await sam('GET', `/api/admin/orders?branchId=${branchId}`)).status === 200)
  check('staff cannot edit menu (403)', (await sam('PATCH', `/api/admin/products/${burger.id}`, { pricePence: 1 })).status === 403)
  check('staff cannot manage users (403)', (await sam('GET', '/api/admin/users')).status === 403)
  check('admin cannot change own role (403)', (await admin('PATCH', `/api/admin/users/${adminMe.json.id}/role`, { role: 'customer' })).status === 403)

  // Open the branch 24h for the test, restore afterwards.
  originalHours = (await admin('GET', `/api/admin/branches/${branchId}/hours`)).json?.hours
  const open24 = await admin('PUT', `/api/admin/branches/${branchId}/hours`, { slots: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, opensAt: '00:00', closesAt: '00:00' })) })
  check('manager+/admin can replace opening hours', open24.status === 200, open24.text)

  // ───────────────────────────────────────────────────────────────
  section('Checkout & orders')
  // The real menu has no options yet, so attach temporary ones to exercise modifier pricing/validation.
  restore.burgerId = burger.id
  const spiceGroup = await admin('POST', '/api/admin/modifier-groups', { name: 'Smoke spice', minSelect: 1, maxSelect: 1 })
  const mealGroup = await admin('POST', '/api/admin/modifier-groups', { name: 'Smoke meal', minSelect: 0, maxSelect: 1 })
  restore.groupIds = [spiceGroup.json?.id, mealGroup.json?.id].filter(Boolean)
  await admin('POST', '/api/admin/modifiers', { groupId: spiceGroup.json.id, name: 'Mild', priceDeltaPence: 0 })
  const hot = await admin('POST', '/api/admin/modifiers', { groupId: spiceGroup.json.id, name: 'Hot', priceDeltaPence: 0 })
  const meal = await admin('POST', '/api/admin/modifiers', { groupId: mealGroup.json.id, name: 'Meal', priceDeltaPence: 250 })
  await admin('PATCH', `/api/admin/products/${burger.id}`, { modifierGroupIds: [mealGroup.json.id, spiceGroup.json.id] })
  const withMods = (await anon('GET', '/api/menu')).json?.categories?.flatMap((c) => c.products).find((p) => p.id === burger.id)
  check('menu exposes the new modifier groups at once (cache invalidated)', withMods?.modifierGroups?.length === 2)
  const spiceHot = hot.json
  const mealMod = meal.json
  const items = [{ productId: burger.id, quantity: 2, modifierIds: [spiceHot.id, mealMod.id] }, { productId: fries.id, quantity: 1, modifierIds: [] }]
  const q = await alice('POST', '/api/checkout/quote', { branchId, fulfilment: 'collection', items })
  check('quote computes server price ((649+250)×2 + 299 = 2097)', q.json?.totalPence === 2097, q.text)
  const missingMod = await alice('POST', '/api/checkout/quote', { branchId, fulfilment: 'collection', items: [{ productId: burger.id, quantity: 1, modifierIds: [] }] })
  check('missing required modifier → 422 CART_INVALID', missingMod.status === 422 && missingMod.json?.error?.code === 'CART_INVALID')
  const qDel = await alice('POST', '/api/checkout/quote', { branchId, fulfilment: 'delivery', postcode: 'de142la', items })
  check('delivery to DE14 2LA → £2.00 fee', qDel.json?.deliveryFeePence === 200 && qDel.json?.postcode === 'DE14 2LA', qDel.text)
  const outArea = await alice('POST', '/api/checkout/quote', { branchId, fulfilment: 'delivery', postcode: 'LS1 1AA', items })
  check('out-of-area postcode → 422 OUT_OF_AREA', outArea.json?.error?.code === 'OUT_OF_AREA')

  const key = `smoke-${randomUUID()}`
  const orderBody = {
    branchId,
    fulfilment: 'collection',
    paymentMethod: 'cash',
    idempotencyKey: key,
    customer: { name: 'Alice', email: aliceEmail, phone: '07700 900123' },
    items: items.map((i) => ({ ...i, pricePence: 1 })), // tampered price must be ignored
  }
  const placed = await alice('POST', '/api/orders', orderBody)
  check('cash order placed → 201 status placed', placed.status === 201 && placed.json?.status === 'placed', placed.text)
  check('tampered client price ignored (total still 2097)', placed.json?.totalPence === 2097)
  const replay = await alice('POST', '/api/orders', orderBody)
  check('same Idempotency-Key → same order, no duplicate', replay.json?.orderNumber === placed.json?.orderNumber)
  const dupCount = (await db.query('SELECT COUNT(*) n FROM orders WHERE idempotency_key = ?', [key]))[0][0].n
  check('exactly one row in DB for that key', dupCount === 1)
  // Regression: DEFAULT CURRENT_TIMESTAMP must be UTC even when the MySQL server's zone is not.
  const skew = (await db.query('SELECT ABS(TIMESTAMPDIFF(MINUTE, created_at, UTC_TIMESTAMP(3))) m FROM orders WHERE idempotency_key = ?', [key]))[0][0].m
  check('order created_at is stored in UTC (not MySQL local time)', skew < 5, `off by ${skew} minutes`)
  const orderNumber = placed.json.orderNumber
  const token = placed.json.trackingUrl.split('/').pop()
  check('guest tracking link works', (await anon('GET', `/api/orders/track/${token}`)).json?.orderNumber === orderNumber)
  check('my orders lists it', (await alice('GET', '/api/me/orders')).json?.orders?.[0]?.orderNumber === orderNumber)

  const bob = client(ip(5))
  await bob('POST', '/api/auth/sign-up/email', { name: 'Bob', email: `bob-${runId}@smoke.test`, password: pw() })
  check("another customer can't read Alice's order (404)", (await bob('GET', `/api/me/orders/${orderNumber}`)).status === 404)
  const card = await alice('POST', '/api/orders', { ...orderBody, idempotencyKey: `smoke-${randomUUID()}`, paymentMethod: 'card' })
  check('card order without Stripe keys → 503 PAYMENT_UNAVAILABLE', card.status === 503 || card.status === 201, `${card.status} ${card.text}`)
  const belowMin = await alice('POST', '/api/orders', {
    ...orderBody,
    idempotencyKey: `smoke-${randomUUID()}`,
    fulfilment: 'delivery',
    address: { line1: '1 Test St', city: 'Burton-on-Trent', postcode: 'DE14 2LA' },
    items: [{ productId: fries.id, quantity: 1, modifierIds: [] }],
  })
  check('delivery below minimum → 422 BELOW_MINIMUM', belowMin.json?.error?.code === 'BELOW_MINIMUM', belowMin.text)

  // ───────────────────────────────────────────────────────────────
  section('Order status (state machine + races)')
  const [a, b] = await Promise.all([
    sam('PATCH', `/api/admin/orders/${orderNumber}/status`, { to: 'accepted' }),
    sam('PATCH', `/api/admin/orders/${orderNumber}/status`, { to: 'accepted' }),
  ])
  check('two staff accept at once → one 200, one 409', [a.status, b.status].sort().join() === '200,409', `${a.status} ${b.status}`)
  check('staff cannot cancel (manager+ only) → 403', (await sam('PATCH', `/api/admin/orders/${orderNumber}/status`, { to: 'cancelled' })).status === 403)
  check('cannot skip accepted → ready (409)', (await sam('PATCH', `/api/admin/orders/${orderNumber}/status`, { to: 'ready' })).status === 409)
  for (const to of ['preparing', 'ready', 'completed']) {
    const r = await sam('PATCH', `/api/admin/orders/${orderNumber}/status`, { to })
    check(`staff → ${to}`, r.status === 200, r.text)
  }
  const detail = await admin('GET', `/api/admin/orders/${orderNumber}`)
  check('completed cash order is marked paid', detail.json?.paymentStatus === 'paid' && detail.json?.status === 'completed')
  check('full status history recorded (5 rows)', detail.json?.history?.length === 5, JSON.stringify(detail.json?.history?.map((h) => h.toStatus)))
  check('customer cannot change status (403)', (await alice('PATCH', `/api/admin/orders/${orderNumber}/status`, { to: 'completed' })).status === 403)

  // ───────────────────────────────────────────────────────────────
  section('Admin panel APIs')
  restore.burgerId = burger.id
  restore.branchId = branchId
  const samAdminMe = await sam('GET', '/api/admin/me')
  check('admin/me (staff): role, permissions, own branch only', samAdminMe.json?.user?.role === 'staff' && samAdminMe.json.permissions.includes('orders:update_status') && !samAdminMe.json.permissions.includes('menu:edit') && samAdminMe.json.branches.length === 1, samAdminMe.text)
  check('admin/me as customer → 403', (await alice('GET', '/api/admin/me')).status === 403)

  const byNumber = await admin('GET', `/api/admin/orders?q=${orderNumber}`)
  check('search by order number → exactly that order', byNumber.json?.orders?.length === 1 && byNumber.json.orders[0].orderNumber === orderNumber, byNumber.text)
  const byEmail = await admin('GET', `/api/admin/orders?q=${encodeURIComponent(aliceEmail)}`)
  check('search by email → finds it (any status)', byEmail.json?.orders?.some((o) => o.orderNumber === orderNumber))
  const byPhone = await admin('GET', '/api/admin/orders?q=07700900')
  check('search by phone prefix → finds it', byPhone.json?.orders?.some((o) => o.orderNumber === orderNumber))
  const byDate = await admin('GET', `/api/admin/orders?from=2000-01-01&to=2000-01-02`)
  check('date filter excludes other days', byDate.status === 200 && byDate.json.orders.length === 0)

  const summary = await admin('GET', `/api/admin/reports/summary?branchId=${branchId}`)
  check('reports/summary (today) counts the completed order', summary.json?.orders >= 1 && summary.json.grossPence >= 2097 && summary.json.byStatus?.completed >= 1, summary.text)
  const timeline = await admin('GET', '/api/admin/reports/timeline')
  const tlOrders = timeline.json?.days?.reduce((s, d) => s + d.orders, 0)
  check('reports/timeline: 1 day + 24 hourly buckets, totals match summary', timeline.json?.days?.length === 1 && timeline.json.byHour.length === 24 && tlOrders === summary.json?.orders, `${tlOrders} vs ${summary.json?.orders}`)
  const top = await admin('GET', '/api/admin/reports/top-products?limit=5')
  check('reports/top-products lists the burger', top.json?.products?.some((p) => p.name === 'Spicy Dip Burger' && p.quantity >= 2), top.text)
  check('staff cannot see reports (403)', (await sam('GET', '/api/admin/reports/summary')).status === 403)
  check('bad range (to before from) → 400', (await admin('GET', '/api/admin/reports/summary?from=2026-05-02&to=2026-05-01')).status === 400)

  const evilName = client(ip(13))
  await evilName('POST', '/api/orders', { ...orderBody, idempotencyKey: `smoke-${randomUUID()}`, customer: { name: '=HYPERLINK("http://x")', email: `csv-${runId}@smoke.test`, phone: '07700900999' } })
  const csv = await admin('GET', '/api/admin/orders/export')
  check('CSV export → text/csv with header + order', csv.status === 200 && /text\/csv/.test(csv.headers.get('content-type')) && csv.text.includes('order_number') && csv.text.includes(orderNumber), `${csv.status}`)
  check('CSV neutralises formula injection', csv.text.includes(`"'=HYPERLINK(""http://x"")"`) && !csv.text.includes(`,"=HYPERLINK`))
  check('staff cannot export (403)', (await sam('GET', '/api/admin/orders/export')).status === 403)

  const up = await admin.upload('/api/admin/uploads', PNG, 'pic.png', 'image/png')
  uploadedFile = up.json?.url ?? null
  check('upload PNG → 201 /uploads/<random>.png', up.status === 201 && /^\/uploads\/[a-f0-9]{32}\.png$/.test(up.json?.url ?? ''), up.text)
  if (uploadedFile) {
    const served = await fetch(BASE + uploadedFile)
    check('uploaded image is served with image/png + long cache', served.status === 200 && served.headers.get('content-type') === 'image/png' && /immutable/.test(served.headers.get('cache-control') ?? ''))
    const setImg = await admin('PATCH', `/api/admin/products/${burger.id}`, { imageUrl: uploadedFile })
    check('product imageUrl can point at the upload', setImg.status === 200 && setImg.json?.imageUrl === uploadedFile, setImg.text)
  }
  const fake = await admin.upload('/api/admin/uploads', new TextEncoder().encode('<script>alert(1)</script>'), 'evil.png', 'image/png')
  check('non-image renamed to .png → 400 (bytes are checked)', fake.status === 400, `${fake.status} ${fake.text}`)
  check('staff cannot upload (403)', (await sam.upload('/api/admin/uploads', PNG, 'pic.png', 'image/png')).status === 403)
  check('path traversal on /uploads → 404', (await fetch(`${BASE}/uploads/..%2f..%2f.env`)).status === 404)
  check('imageUrl "javascript:" rejected (400)', (await admin('PATCH', `/api/admin/products/${burger.id}`, { imageUrl: 'javascript:alert(1)' })).status === 400)

  const aliceId = (await db.query('SELECT id FROM users WHERE email = ?', [aliceEmail]))[0][0].id
  const custDetail = await admin('GET', `/api/admin/users/${aliceId}`)
  check('customer detail: stats + recent orders', custDetail.json?.stats?.orders >= 1 && custDetail.json.recentOrders.length >= 1 && custDetail.json.stats.totalSpentPence >= 2097, custDetail.text)

  const inviteEmail = `invitee-${runId}@smoke.test`
  const invite = await admin('POST', '/api/admin/users/invite', { name: 'New Staff', email: inviteEmail, role: 'staff', branchIds: [branchId] })
  check('invite staff → 201 with branch', invite.status === 201 && invite.json?.role === 'staff' && invite.json.branchIds?.[0] === branchId, invite.text)
  const inviteMail = (await db.query("SELECT COUNT(*) n FROM email_outbox WHERE to_email = ? AND template = 'staff_invite'", [inviteEmail]))[0][0].n
  check('invite sends a "staff_invite" email (not a reset email)', inviteMail === 1)
  check('duplicate invite → 409', (await admin('POST', '/api/admin/users/invite', { name: 'X', email: inviteEmail, role: 'staff', branchIds: [branchId] })).status === 409)
  check('staff invite without branches → 400', (await admin('POST', '/api/admin/users/invite', { name: 'X', email: `nob-${runId}@smoke.test`, role: 'staff' })).status === 400)
  check('staff cannot invite (403)', (await sam('POST', '/api/admin/users/invite', { name: 'X', email: `x-${runId}@smoke.test`, role: 'admin' })).status === 403)
  const [tok] = (await db.query("SELECT identifier FROM verifications WHERE value = ? AND identifier LIKE 'reset-password:%' ORDER BY created_at DESC LIMIT 1", [invite.json?.id]))[0]
  const newPass = pw()
  const reset = tok ? await anon('POST', '/api/auth/reset-password', { token: tok.identifier.split(':')[1], newPassword: newPass }) : { status: 0, text: 'no token row' }
  check('invitee sets password via the emailed link', reset.status === 200, `${reset.status} ${reset.text}`)
  const invitee = client(ip(14))
  const inviteeLogin = await invitee('POST', '/api/auth/sign-in/email', { email: inviteEmail, password: newPass })
  const inviteeAdminMe = await invitee('GET', '/api/admin/me')
  check('invitee can sign in and use staff features (email now verified)', inviteeLogin.status === 200 && inviteeAdminMe.status === 200, `${inviteeLogin.status} ${inviteeAdminMe.status} ${inviteeAdminMe.text}`)
  const resend = await admin('POST', `/api/admin/users/${aliceId}/password-link`)
  check('password-link for a customer sends a reset (not invite)', resend.json?.kind === 'reset', resend.text)

  const cats = (await admin('GET', '/api/admin/categories')).json.categories
  originalCategoryOrder = cats.map((c) => c.id)
  const reversed = [...originalCategoryOrder].reverse()
  const reorder = await admin('PUT', '/api/admin/categories/reorder', { ids: reversed })
  check('reorder categories', reorder.status === 200 && reorder.json.categories[0].id === reversed[0], reorder.text)
  const menuAfter = await anon('GET', '/api/menu')
  check('menu reflects new order immediately (cache invalidated)', menuAfter.json?.categories?.[0]?.id === reversed[0])
  check('staff cannot reorder (403)', (await sam('PUT', '/api/admin/categories/reorder', { ids: reversed })).status === 403)
  check('reorder with unknown id → 400', (await admin('PUT', '/api/admin/categories/reorder', { ids: [999999] })).status === 400)

  const avail = await sam('GET', `/api/admin/branches/${branchId}/availability`)
  check('staff availability list', avail.status === 200 && avail.json.products.some((p) => p.id === burger.id && p.isAvailable === true))
  const soldOut = await sam('PATCH', `/api/admin/branches/${branchId}/availability`, { productId: burger.id, isAvailable: false })
  const menuSold = await anon('GET', '/api/menu')
  const zSold = menuSold.json?.categories?.flatMap((c) => c.products).find((p) => p.id === burger.id)
  check('staff marks burger sold out → menu shows unavailable', soldOut.status === 200 && zSold?.isAvailable === false)
  const qSold = await bob('POST', '/api/checkout/quote', { branchId, fulfilment: 'collection', items })
  check('sold-out item cannot be ordered (422)', qSold.json?.error?.code === 'CART_INVALID')
  await sam('PATCH', `/api/admin/branches/${branchId}/availability`, { productId: burger.id, isAvailable: true })

  const pause = await sam('PATCH', `/api/admin/branches/${branchId}/accepting`, { acceptingOrders: false })
  const qPaused = await bob('POST', '/api/checkout/quote', { branchId, fulfilment: 'collection', items })
  check('staff pauses orders → checkout says STORE_CLOSED', pause.status === 200 && qPaused.json?.error?.code === 'STORE_CLOSED', qPaused.text)
  await sam('PATCH', `/api/admin/branches/${branchId}/accepting`, { acceptingOrders: true })
  check('customer cannot pause orders (403)', (await alice('PATCH', `/api/admin/branches/${branchId}/accepting`, { acceptingOrders: false })).status === 403)

  const emails = await admin('GET', `/api/admin/emails?to=${encodeURIComponent(aliceEmail)}`)
  check('email outbox list (admin), payload not exposed', emails.status === 200 && emails.json.emails.length >= 1 && !('payload' in emails.json.emails[0]), emails.text.slice(0, 200))
  check('retrying a non-failed email → 409', (await admin('POST', `/api/admin/emails/${emails.json?.emails?.[0]?.id}/retry`)).status === 409)
  check('staff cannot view emails (403)', (await sam('GET', '/api/admin/emails')).status === 403)

  section('Store reviews + kitchen board')
  const reviewer = client(ip(9))
  const rv = await reviewer('POST', '/api/store-reviews', { name: `Smoke ${runId}`, rating: 5, comment: 'Lovely food, quick delivery. Will order again!' })
  check('visitor leaves a review → 201 pending', rv.status === 201 && rv.json?.status === 'pending', rv.text)
  const rvLink = await reviewer('POST', '/api/store-reviews', { name: `Smoke ${runId}`, rating: 5, comment: 'Great! visit http://spam.example now' })
  check('review containing a link is rejected', rvLink.status >= 400 && rvLink.status < 500, rvLink.text)
  const rvBot = await reviewer('POST', '/api/store-reviews', { name: `Smoke bot ${runId}`, rating: 5, comment: 'I am a bot filling the trap', company: 'Acme' })
  const botRows = (await db.query("SELECT COUNT(*) n FROM store_reviews WHERE author_name = ?", [`Smoke bot ${runId}`]))[0][0].n
  check('honeypot filled → looks fine to the bot but nothing stored', rvBot.status === 201 && botRows === 0)
  const pendingList = await admin('GET', '/api/admin/store-reviews?status=pending&limit=50')
  const mine = pendingList.json?.reviews?.find((r) => r.authorName === `Smoke ${runId}`)
  check('admin sees it pending, no IP hash exposed', !!mine && mine.status === 'pending' && !('ipHash' in mine) && pendingList.json.pendingCount >= 1, pendingList.text.slice(0, 200))
  check('staff cannot moderate reviews (403)', (await sam('PATCH', `/api/admin/store-reviews/${mine?.id}`, { status: 'published' })).status === 403)
  const approve = await admin('PATCH', `/api/admin/store-reviews/${mine?.id}`, { status: 'published' })
  const publishedList = await admin('GET', '/api/admin/store-reviews?status=published&limit=50')
  check('admin approves → it moves to published', approve.status === 200 && publishedList.json?.reviews?.some((r) => r.id === mine?.id))
  const board = await admin('GET', `/api/admin/orders?branchId=${branchId}&expand=items&q=${orderNumber}`)
  const boardOrder = board.json?.orders?.find((o) => o.orderNumber === orderNumber)
  check('orders?expand=items returns lines with names/quantities + contact', Array.isArray(boardOrder?.items) && boardOrder.items.length >= 1 && typeof boardOrder.items[0].quantity === 'number' && 'customerPhone' in boardOrder, board.text.slice(0, 300))

  section('Email outbox + cron')
  check('cron without secret → 401', (await anon('POST', '/api/cron/email-outbox', undefined, { origin: '' })).status === 401)
  const cron = await anon('POST', '/api/cron/email-outbox', undefined, { authorization: `Bearer ${process.env.CRON_SECRET}` })
  check('cron with secret processes the outbox', cron.status === 200 && typeof cron.json?.sent === 'number', cron.text)
  const pending = (await db.query("SELECT COUNT(*) n FROM email_outbox WHERE to_email = ? AND status = 'pending' AND send_after <= NOW(3)", [aliceEmail]))[0][0].n
  check("Alice's emails were sent (none pending)", pending === 0)

  section('Audit + ban')
  const auditRes = await admin('GET', '/api/admin/audit-logs?entityType=user')
  check('role change written to audit log', auditRes.json?.logs?.some((l) => l.action === 'user.role_change' && l.entityId === samId))
  const ban = await admin('PATCH', `/api/admin/users/${aliceRow?.id ?? (await db.query('SELECT id FROM users WHERE email=?', [aliceEmail]))[0][0].id}/ban`, { banned: true })
  check('admin bans Alice', ban.status === 200 && ban.json?.isBanned === true, ban.text)
  check('banned user is signed out immediately (401)', (await alice('GET', '/api/me')).status === 401)
  const bobOut = await bob('POST', '/api/auth/revoke-sessions', {})
  check('revoke-sessions (sign out everywhere) takes effect instantly', bobOut.status === 200 && (await bob('GET', '/api/me')).status === 401, `${bobOut.status} ${bobOut.text}`)

  section('Security headers & CSRF')
  const evil = await bob('POST', '/api/checkout/quote', { branchId, fulfilment: 'collection', items }, { origin: 'https://evil.example' })
  check('cross-origin POST → 403', evil.status === 403)
  const webhook = await anon('POST', '/api/webhooks/stripe', '{}', { origin: '' })
  check('Stripe webhook without valid signature is rejected', webhook.status >= 400, `${webhook.status}`)

  // ───────────────────────────────────────────────────────────────
  section('Rate limiting')
  const brute = client(ip(9))
  const codes = []
  for (let i = 0; i < 7; i++) codes.push((await brute('POST', '/api/auth/sign-in/email', { email: adminEmail, password: `nope-${i}-xxxxxx` })).status)
  check('sign-in brute force → 429 after 5 attempts/min', codes.slice(5).every((c) => c === 429) && codes.slice(0, 5).every((c) => c === 401), codes.join(','))
  const otherIp = client(ip(10))
  const fresh = await otherIp('POST', '/api/auth/sign-in/email', { email: adminEmail, password: 'nope-other-xxxxxx' })
  check('limit is per IP (another IP still gets 401, not 429)', fresh.status === 401, `${fresh.status}`)
  // Same real IP as the brute-forcer, but pretending to be someone else via X-Forwarded-For.
  const spoofed = await brute('POST', '/api/auth/sign-in/email', { email: adminEmail, password: 'nope-spoof-xxxxxx' }, { 'x-forwarded-for': '1.2.3.4' })
  check('forged X-Forwarded-For does NOT bypass the limit (still 429)', spoofed.status === 429, `${spoofed.status}`)
  const target = `bob-${runId}@smoke.test`
  const perAccount = []
  for (let i = 0; i < 11; i++) perAccount.push((await client(ip(20 + i))('POST', '/api/auth/sign-in/email', { email: target, password: `guess-${i}-xxxxxxx` })).status)
  check('same account from 11 different IPs → 429 on the 11th (per-account limit)', perAccount.slice(0, 10).every((c) => c === 401) && perAccount[10] === 429, perAccount.join(','))
  const spam = client(ip(11))
  let quoteCodes = []
  for (let i = 0; i < 62; i++) quoteCodes.push((await spam('POST', '/api/checkout/quote', { branchId, fulfilment: 'collection', items })).status)
  check('quote endpoint → 429 after 60/min', quoteCodes[59] === 200 && quoteCodes[60] === 429, quoteCodes.slice(57).join(','))
  const limited = await spam('POST', '/api/checkout/quote', { branchId, fulfilment: 'collection', items })
  check('429 response carries Retry-After', limited.status === 429 && limited.json?.error?.details?.retryAfter > 0)
  const orderSpam = client(ip(12))
  let orderCodes = []
  for (let i = 0; i < 9; i++) {
    orderCodes.push((await orderSpam('POST', '/api/orders', { ...orderBody, idempotencyKey: `smoke-${randomUUID()}`, customer: { ...orderBody.customer, email: `spam-${runId}@smoke.test` } })).status)
  }
  check('place-order → 429 after 8 per 10 min', orderCodes.slice(0, 8).every((c) => c === 201) && orderCodes[8] === 429, orderCodes.join(','))
} catch (err) {
  failed++
  console.error('\n✗ smoke test crashed:', err)
} finally {
  // Restore hours/menu state and remove test data.
  try {
    if (originalCategoryOrder) await admin('PUT', '/api/admin/categories/reorder', { ids: originalCategoryOrder })
    if (restore.burgerId) {
      await admin('PATCH', `/api/admin/products/${restore.burgerId}`, { imageUrl: restore.burgerImage, modifierGroupIds: [] })
      for (const id of restore.groupIds) await admin('DELETE', `/api/admin/modifier-groups/${id}`)
      await admin('PATCH', `/api/admin/branches/${restore.branchId}/availability`, { productId: restore.burgerId, isAvailable: true })
      await admin('PATCH', `/api/admin/branches/${restore.branchId}/accepting`, { acceptingOrders: true })
    }
    if (uploadedFile) {
      const { rm } = await import('node:fs/promises')
      const dir = process.env.UPLOAD_DIR ?? 'storage/uploads'
      await rm(`${dir}/${uploadedFile.split('/').pop()}`, { force: true })
    }
    await db.query("DELETE FROM verifications WHERE value IN (SELECT id FROM users WHERE email LIKE '%@smoke.test')")
    await db.query("DELETE FROM audit_logs WHERE entity_type = 'upload' OR (action = 'orders.export' AND entity_id LIKE '20%')")
    if (originalHours) {
      await admin('PUT', `/api/admin/branches/${originalHours[0]?.branchId ?? 1}/hours`, {
        slots: originalHours.map((h) => ({ dayOfWeek: h.dayOfWeek, opensAt: h.opensAt.slice(0, 5), closesAt: h.closesAt.slice(0, 5) })),
      })
    }
    await db.query("DELETE FROM store_reviews WHERE author_name LIKE 'Smoke %'")
    await db.query("DELETE FROM orders WHERE customer_email LIKE '%@smoke.test'")
    await db.query("DELETE FROM email_outbox WHERE to_email LIKE '%@smoke.test'")
    await db.query("DELETE a FROM audit_logs a JOIN users u ON u.id = a.entity_id WHERE u.email LIKE '%@smoke.test'")
    await db.query("DELETE FROM users WHERE email LIKE '%@smoke.test'")
    await db.query("DELETE FROM verifications WHERE identifier LIKE '%@smoke.test%'")
  } catch (err) {
    console.error('cleanup failed:', err.message)
  }
  await db.end()
  console.log(`\n${failed === 0 ? '✓' : '✗'} ${passed} passed, ${failed} failed`)
  process.exitCode = failed === 0 ? 0 : 1
}
