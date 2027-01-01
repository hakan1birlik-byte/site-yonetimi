// Telefon bildirimi. Girdi almaz: yalnızca veritabanında bekleyen bildirimleri gönderir, bu yüzden oturum istemez.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { anahtarUret, sifrele, vapid } from './sifre.ts'

const basliklar = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const yanit = (govde: unknown, durum = 200) => new Response(JSON.stringify(govde), { status: durum, headers: { ...basliklar, 'Content-Type': 'application/json' } })
const ILETI = 'https://hakan1birlik-byte.github.io/site-yonetimi/'

Deno.serve(async (istek: Request) => {
  if (istek.method === 'OPTIONS') return new Response('ok', { headers: basliklar })
  try {
    const url = Deno.env.get('SUPABASE_URL')!, db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
    const cagir = async (ad: string, p = {}) => { const { data, error } = await db.rpc(ad, p); if (error) throw error; return data }
    const g = await istek.json().catch(() => ({}))
    let k = await cagir('push_anahtar')
    if (!k) { const y = await anahtarUret(); k = await cagir('push_anahtar', { p_acik: y.acik, p_gizli: y.gizli, p_adres: url }) }
    if (g?.islem === 'anahtar') return yanit({ acik: k.acik })
    const say: Record<string, number> = {}, olu = new Set<string>()
    for (let tur = 0; tur < 20; tur++) {
      const l = (await cagir('push_al')) as { abonelik: string; uc: string; p256dh: string; auth: string; bildirim: string; baslik: string; metin: string | null; baglanti: string | null }[]
      for (let i = 0; i < l.length; i += 20) await Promise.all(l.slice(i, i + 20).map(async x => {
        let durum = 'hata'
        try {
          const r = await fetch(x.uc, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { Authorization: await vapid(x.uc, k, ILETI), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' }, body: await sifrele(JSON.stringify({ i: x.bildirim, b: x.baslik.slice(0, 200), m: (x.metin ?? 'Ayrıntı için dokunun.').slice(0, 500), y: x.baglanti ?? '/' }), x.p256dh, x.auth) as BodyInit })
          durum = String(r.status); if (r.status === 404 || r.status === 410) olu.add(x.abonelik); else if (!r.ok) console.error('push', new URL(x.uc).host, r.status, (await r.text()).slice(0, 200))
        } catch (e) { console.error('push', (e as Error).message) }
        say[durum] = (say[durum] ?? 0) + 1
      }))
      if (!l.length) break
    }
    if (olu.size) await cagir('push_sil', { p_idler: [...olu] }) // bildirimi kapatan veya uygulamayı kaldıran cihazlar
    return yanit({ say })
  } catch (e) { console.error(e); return yanit({ hata: 'Bildirim gönderilemedi.' }, 500) }
})
