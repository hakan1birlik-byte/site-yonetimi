// YALNIZCA YEREL DENEME. Supabase'in uygulamada kullanılan uçlarını, gerçek PostgreSQL (PGlite) üzerinde taklit eder.
// Her istek, gerçekte olduğu gibi kullanıcının rolüyle ve RLS açıkken çalışır. İnternete açmayın.
import { createServer } from 'node:http'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { kur, olarak } from './veritabani.mjs'
import { ornekVeri, hesaplar, ozet, dogru } from './hazirla.mjs'
const PORT = Number(process.env.PORT ?? 54321), URL_ = `http://127.0.0.1:${PORT}`, GIZLI = randomBytes(32), ANON = 'yerel-anon', SERVIS = randomUUID()
const db = await kur()
console.log('Örnek veri yükleniyor…'); await ornekVeri(db)
const b64 = o => Buffer.from(o).toString('base64url')
const imza = s => createHmac('sha256', GIZLI).update(s).digest('base64url')
const jeton = y => { const g = b64('{"alg":"HS256","typ":"JWT"}') + '.' + b64(JSON.stringify(y)); return g + '.' + imza(g) }
const coz = t => { const [a, b, c] = (t ?? '').split('.'); if (!c || imza(a + '.' + b) !== c) return null; const y = JSON.parse(Buffer.from(b, 'base64url')); return y.exp > Date.now() / 1000 ? y : null }
const yenileme = new Map()
const kimlik = s => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error('Geçersiz ad: ' + s), { kod: 400 }); return '"' + s + '"' }
class Hata extends Error { constructor(kod, m) { super(m); this.kod = kod } }
async function kullanici(id) {
  const u = (await db.query('select * from auth.users where id=$1', [id])).rows[0]; if (!u) return null
  const f = (await db.query('select id,friendly_name,factor_type,status,created_at,updated_at from auth.mfa_factors where user_id=$1', [id])).rows
  return { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, created_at: u.created_at, app_metadata: {}, user_metadata: {}, identities: [], factors: f, banned: u.banned_until && new Date(u.banned_until) > new Date() }
}
async function oturum(id, aal = 'aal1') {
  const user = await kullanici(id), r = randomUUID(), exp = Math.floor(Date.now() / 1000) + 3600; yenileme.set(r, { id, aal })
  return { access_token: jeton({ sub: id, role: 'authenticated', aal, amr: [{ method: aal === 'aal2' ? 'totp' : 'password', timestamp: exp - 3600 }], exp, email: user.email, session_id: r }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: r, user }
}
const totp = (gizli, adim) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bit = ''; for (const c of gizli) bit += A.indexOf(c).toString(2).padStart(5, '0'); const k = Buffer.from(bit.match(/.{8}/g).map(x => parseInt(x, 2))), m = Buffer.alloc(8); m.writeBigInt64BE(BigInt(adim)); const h = createHmac('sha1', k).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0') }

async function auth(yol, istek, q, g, y) {
  if (yol === 'token') {
    if (q.get('grant_type') === 'refresh_token') { const r = yenileme.get(g.refresh_token); if (!r || (await kullanici(r.id))?.banned) throw new Hata(400, 'Invalid Refresh Token'); yenileme.delete(g.refresh_token); return oturum(r.id, r.aal) }
    const u = (await db.query('select * from auth.users where lower(email)=lower($1)', [g.email])).rows[0]
    if (!u || !dogru(g.password, u.encrypted_password)) throw new Hata(400, 'Invalid login credentials')
    if ((await kullanici(u.id)).banned) throw new Hata(400, 'User is banned'); return oturum(u.id)
  }
  if (yol.startsWith('admin/users')) {
    if (istek.headers.authorization !== 'Bearer ' + SERVIS) throw new Hata(401, 'not admin'); const id = yol.split('/')[2]
    if (istek.method === 'POST') { try { return await kullanici((await db.query('insert into auth.users(email,encrypted_password) values(lower($1),$2) returning id', [g.email, ozet(g.password)])).rows[0].id) } catch { throw new Hata(422, 'User already registered') } }
    if (istek.method === 'DELETE') { await db.query('delete from auth.users where id=$1', [id]); return {} }
    if (g.password) await db.query('update auth.users set encrypted_password=$2 where id=$1', [id, ozet(g.password)])
    if (g.ban_duration) await db.query("update auth.users set banned_until=case when $2='none' then null else now()+interval '100 years' end where id=$1", [id, g.ban_duration]); return kullanici(id)
  }
  if (!y) throw new Hata(401, 'Oturum gerekli')
  if (yol === 'user') { if (istek.method === 'PUT' && g.password) { await db.query('update auth.users set encrypted_password=$2 where id=$1', [y.sub, ozet(g.password)]) } return kullanici(y.sub) }
  if (yol === 'logout') return {}
  if (yol === 'factors') { const s = [...randomBytes(32)].map(x => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[x % 32]).join(''); const id = (await db.query('insert into auth.mfa_factors(user_id,friendly_name,secret) values($1,$2,$3) returning id', [y.sub, g.friendly_name, s])).rows[0].id; return { id, type: 'totp', friendly_name: g.friendly_name, totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>', secret: s, uri: `otpauth://totp/Site:${y.email}?secret=${s}&issuer=Site` } } }
  const [, id, is] = yol.split('/')
  const f = (await db.query('select * from auth.mfa_factors where id=$1 and user_id=$2', [id, y.sub])).rows[0]; if (!f) throw new Hata(404, 'Factor not found')
  if (istek.method === 'DELETE') { if (f.status === 'verified' && y.aal !== 'aal2') throw new Hata(422, 'AAL2 required'); await db.query('delete from auth.mfa_factors where id=$1', [id]); return { id } }
  if (is === 'challenge') return { id: randomUUID(), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }
  if (is === 'verify') { const a = Math.floor(Date.now() / 30000); if (![a, a - 1, a + 1].some(x => totp(f.secret, x) === g.code)) throw new Hata(422, 'Invalid TOTP code entered'); await db.query("update auth.mfa_factors set status='verified' where id=$1", [id]); return oturum(y.sub, 'aal2') }
  throw new Hata(404, 'yok')
}

async function rest(yol, istek, q, g, y, res) {
  const p = [], par = v => '$' + p.push(v), tercih = istek.headers.prefer ?? '', tek = (istek.headers.accept ?? '').includes('vnd.pgrst.object')
  const kosul = () => { const s = []; for (const [k, v] of q) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
    let [, not, op, d] = v.match(/^(not\.)?(\w+)\.(.*)$/s); const c = kimlik(k); let x
    if (op === 'is') x = `${c} is ${['null', 'true', 'false'].includes(d) ? d : 'null'}`
    else if (op === 'in') { const l = [...d.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map(m => m[1] ?? m[2]); x = l.length ? `${c}::text in (${l.map(par).join(',')})` : 'false' }
    else { const o = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', ilike: 'ilike', like: 'like' }[op]; if (!o) throw new Hata(400, 'Desteklenmeyen süzgeç ' + op); x = `${c} ${o} ${par(op.includes('like') ? d.replaceAll('*', '%') : d)}` }
    s.push(not ? `not (${x})` : x) } return s.length ? ' where ' + s.join(' and ') : '' }
  const sutun = () => (q.get('select') ?? '*').split(',').map(s => s === '*' ? '*' : kimlik(s.trim())).join(',')
  const son = () => { let s = ''; if (q.get('order')) s += ' order by ' + q.get('order').split(',').map(o => { const [c, ...r] = o.split('.'); return kimlik(c) + (r.includes('desc') ? ' desc' : ' asc') + (r.includes('nullslast') ? ' nulls last' : r.includes('nullsfirst') ? ' nulls first' : '') }).join(','); return s + ` limit ${Math.min(1000, Number(q.get('limit') ?? 1000))} offset ${Number(q.get('offset') ?? 0)}` } // Supabase de en çok 1000 satır döndürür
  const calistir = is => { if (istek.headers.authorization === 'Bearer ' + SERVIS) return db.transaction(async t => { await t.exec('set local role service_role'); return is(t) }); return olarak(db, y?.sub, is, { aal: y?.aal }) }
  const json = async (t, s) => JSON.parse((await t.query(`select coalesce(json_agg(q),'[]')::text j from (${s}) q`, p)).rows[0].j)
  let r
  if (yol.startsWith('rpc/')) {
    const ad = yol.slice(4); kimlik(ad)
    return calistir(async t => {
      const f = (await db_islev(t, ad)); if (!f) throw new Hata(404, `İşlev yok: ${ad}`)
      const arg = Object.entries(g ?? {}).map(([k, v]) => { const i = f.ad.indexOf(k); if (i < 0) throw new Hata(404, `${ad}: bilinmeyen parametre ${k}`); const tip = f.tip[i]; return `${kimlik(k)} => ${par(v !== null && /json/.test(tip) ? JSON.stringify(v) : v)}::${tip}` }).join(',')
      if (f.kume) return json(t, `select * from public.${ad}(${arg})`)
      if (f.donus === 'void') { await t.query(`select public.${ad}(${arg})`, p); return null }
      return JSON.parse((await t.query(`select to_json(public.${ad}(${arg}))::text j`, p)).rows[0].j)
    })
  }
  const t_ = 'public.' + kimlik(yol)
  if (istek.method === 'GET') r = await calistir(t => { const w = kosul(); return json(t, `select ${sutun()} from ${t_}${w}${son()}`) })
  else r = await calistir(async t => {
    let s
    if (istek.method === 'POST') { const l = Array.isArray(g) ? g : [g], c = [...new Set(l.flatMap(Object.keys))].map(kimlik).join(','); s = `insert into ${t_}(${c}) select ${c} from json_populate_recordset(null::${t_},${par(JSON.stringify(l))}::json)`; if (/resolution=merge/.test(tercih)) { const k = q.get('on_conflict').split(',').map(kimlik).join(','); s += ` on conflict(${k}) do update set ` + c.split(',').map(x => `${x}=excluded.${x}`).join(',') } else if (/resolution=ignore/.test(tercih)) s += ' on conflict do nothing' }
    else if (istek.method === 'PATCH') { const c = Object.keys(g).map(kimlik), a = `(select ${c.join(',')} from json_populate_record(null::${t_},${par(JSON.stringify(g))}::json))`; s = `update ${t_} set (${c.join(',')})=${c.length > 1 ? a : 'row' + a.replace('(select', '((select').replace(/\)$/, '))')}${kosul()}` }
    else s = `delete from ${t_}${kosul()}`
    if (!/return=representation/.test(tercih)) { await t.query(s, p); return null }
    const c = sutun(); return JSON.parse((await t.query(`with q as (${s} returning ${c}) select coalesce(json_agg(q),'[]')::text j from q`, p)).rows[0].j)
  })
  if (tek) { if (r.length !== 1) throw Object.assign(new Hata(406, 'JSON object requested, multiple (or no) rows returned'), { code: 'PGRST116', details: `The result contains ${r.length} rows` }); return r[0] }
  res.setHeader('Content-Range', `0-${(r?.length ?? 1) - 1}/*`); return r
}
const db_islev = async (t, ad) => { const x = (await t.query("select coalesce(proargnames,'{}') ad, array(select format_type(o,null) from unnest(proargtypes) with ordinality u(o,i) order by i) tip, proretset kume, format_type(prorettype,null) donus from pg_proc p join pg_namespace n on n.oid=pronamespace where n.nspname='public' and proname=$1", [ad])).rows; return x[0] }

async function depo(yol, istek, q, ham, y) {
  if (yol.startsWith('object/sign/belgeler') && istek.method === 'GET') { const t = coz(q.get('token')); if (!t) throw new Hata(400, 'Süresi dolmuş'); const o = (await db.query('select * from storage.objects where name=$1', [t.url])).rows[0]; return { ham: Buffer.from(o.icerik), tur: o.tur } }
  const ad = decodeURIComponent(yol.replace(/^object\/(sign\/)?belgeler\/?/, ''))
  if (yol.startsWith('object/sign/')) { const r = (await olarak(db, y?.sub, t => t.query("select name from storage.objects where name=$1", [ad]), { aal: y?.aal })).rows; if (!r.length) throw new Hata(400, 'Object not found'); return { signedURL: `/object/sign/belgeler/${ad}?token=${jeton({ url: ad, exp: Date.now() / 1000 + 60 })}` } }
  if (istek.method === 'DELETE') { const r = (await olarak(db, y?.sub, t => t.query('delete from storage.objects where name = any($1) returning name', [JSON.parse(ham).prefixes]), { aal: y?.aal })).rows; return r }
  let icerik = ham, tur = istek.headers['content-type']; if (tur?.startsWith('multipart/')) { const f = [...(await new Response(ham, { headers: { 'content-type': tur } }).formData()).values()].find(v => v instanceof Blob); icerik = Buffer.from(await f.arrayBuffer()); tur = f.type }
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'].includes(tur) || icerik.length > 10485760) throw new Hata(415, 'mime type not supported')
  await olarak(db, y?.sub, t => t.query("insert into storage.objects(bucket_id,name,tur,icerik) values('belgeler',$1,$2,$3)", [ad, tur, icerik]), { aal: y?.aal }); return { Key: 'belgeler/' + ad, path: ad }
}
// Gerçek Edge Function dosyası, küçük bir Deno taklidiyle aynen çalıştırılır
const islev = {}; let sira = 'kullanici-yonet'; globalThis.Deno = { serve: f => { islev[sira] = f }, env: { get: k => ({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVIS })[k] } }
const { registerHooks } = await import('node:module') // Supabase'deki "npm:" yazımını yerelde de anla
registerHooks({ resolve: (ad, bag, sonraki) => sonraki(ad.replace(/^npm:(@?[^@]+)@.*$/, '$1'), bag) })
await import('../supabase/functions/kullanici-yonet/index.ts'); sira = 'bildirim-gonder'; await import('../supabase/functions/bildirim-gonder/index.ts')

createServer(async (istek, res) => {
  const u = new URL(istek.url, URL_); res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', istek.headers['access-control-request-headers'] ?? '*'); res.setHeader('Access-Control-Allow-Methods', '*'); res.setHeader('Access-Control-Expose-Headers', '*')
  if (istek.method === 'OPTIONS') return res.end()
  const par = []; for await (const c of istek) par.push(c); const ham = Buffer.concat(par)
  const cevap = (k, v) => { res.statusCode = k; res.setHeader('Content-Type', 'application/json'); res.end(v === undefined ? '' : JSON.stringify(v)) }
  try {
    const y = coz(istek.headers.authorization?.replace('Bearer ', '')), [, k, , ...r] = u.pathname.split('/'), yol = r.join('/'), g = /json/.test(istek.headers['content-type'] ?? '') && ham.length ? JSON.parse(ham) : null
    if (k === 'functions') { const c = await islev[u.pathname.split('/').pop()](new Request(u, { method: istek.method, headers: istek.headers, body: ham })); res.statusCode = c.status; res.setHeader('Content-Type', 'application/json'); return res.end(await c.text()) }
    if (k === 'auth') return cevap(200, await auth(yol, istek, u.searchParams, g, y))
    if (k === 'storage') { const s = await depo(yol, istek, u.searchParams, ham, y); if (s.ham) { res.setHeader('Content-Type', s.tur); return res.end(s.ham) } return cevap(200, s) }
    if (k === 'rest') { const v = await rest(yol, istek, u.searchParams, g, y, res); return cevap(200, v) }
    cevap(404, {})
  } catch (e) {
    if (process.env.AYRINTI) console.error(istek.method, istek.url, e.message)
    cevap(e.kod ?? (e.code === '42501' ? 403 : 400), { message: e.message, msg: e.message, code: e.code, details: e.details ?? e.detail ?? null, hint: e.hint ?? null })
  }
}).listen(PORT, '127.0.0.1', () => { console.log(`Yerel deneme sunucusu hazır: ${URL_}\nDeneme hesapları: yerel/demo-hesaplar.json (${Object.keys(hesaplar).join(', ')})`) })
setInterval(() => db.query('select app.gec_kalan_kontrol()').catch(() => {}), 300000)
