// Telefonla giriş, kayıt başvurusu, kullanıcı açma, şifre yenileme, hesap kapatma. service_role anahtarı yalnızca burada kullanılır.
import { createClient } from 'npm:@supabase/supabase-js@2'

const basliklar = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const yanit = (govde: unknown, durum = 200) => new Response(JSON.stringify(govde), { status: durum, headers: { ...basliklar, 'Content-Type': 'application/json' } })
const metin = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Telefon ve IP düz yazılmaz; yalnızca deneme sayısını sınırlamak için özeti tutulur */
async function ozet(v: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(v)))].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('')
}
// Yönetici hesabı bütün verilere eriştiği için daha uzun şifre ister
const KOLAY = ['123456', '654321', '123123', '112233', '121212', 'qwerty', 'asdfgh', 'abcdef', 'sifre1', '1q2w3e']
function sifreHatasi(s: unknown, rol: unknown) {
  const enAz = rol === 'yonetici' ? 10 : 6
  if (typeof s !== 'string' || s.length < enAz || s.length > 72) return `Şifre en az ${enAz} karakter olmalı.`
  return /^(.)\1+$/.test(s) || KOLAY.includes(s.toLowerCase()) ? 'Bu şifre çok kolay tahmin edilir. 123456 veya 111111 gibi şifreler kullanmayın.' : null
}
// Telefonla açılan hesapların e-postası yoktur; Supabase'in istediği alana posta alamayan rastgele bir ad yazılır
const hesapAdi = () => `h-${crypto.randomUUID()}@hesap.hakan1birlik-byte.github.io`

Deno.serve(async (istek: Request) => {
  if (istek.method === 'OPTIONS') return new Response('ok', { headers: basliklar })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const secenek = { auth: { persistSession: false, autoRefreshToken: false } }
    const yonetim = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, secenek)
    const g = await istek.json()
    const ip = (istek.headers.get('x-forwarded-for') ?? 'yok').split(',')[0].trim()

    if (g.islem === 'giris') {
      const yazilan = String(g.kimlik ?? g.telefon ?? '').trim().toLowerCase(), posta = yazilan.includes('@'), no = yazilan.replace(/\D/g, '').slice(-10)
      if (!(posta ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/ : /^5\d{9}$/).test(posta ? yazilan : no)) return yanit({ hata: 'Cep telefonunuzu 05xx xxx xx xx biçiminde veya e-posta adresinizi yazın.' }, 400)
      if (typeof g.sifre !== 'string' || !g.sifre) return yanit({ hata: 'Şifrenizi yazın.' }, 400)
      const telefon = await ozet(posta ? 'posta:' + yazilan : 'tel:' + no)
      const { data: izin, error: de } = await yonetim.rpc('deneme_yaz', { p_telefon: telefon, p_ip: await ozet('ip:' + ip), p_tur: 'giris' })
      if (de) throw de
      if (!izin) return yanit({ hata: 'Çok fazla deneme yapıldı. 15 dakika sonra yeniden deneyin.' }, 429)
      const { data: adaylar, error: ae } = await yonetim.rpc('giris_adaylari', { p_telefon: posta ? yazilan : '0' + no, p_ekran: String(g.ekran ?? '') })
      if (ae) throw ae
      // Kayıtsız numarada da şifre denenir ki yanıt süresinden numaranın kayıtlı olduğu anlaşılmasın
      for (const a of adaylar?.length ? adaylar : [{ eposta: hesapAdi() }]) {
        const { data } = await createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, secenek).auth.signInWithPassword({ email: a.eposta, password: g.sifre })
        if (data?.session) { await yonetim.rpc('deneme_temizle', { p_telefon: telefon }); return yanit({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }) }
      }
      return yanit({ hata: 'Telefon, e-posta veya şifre hatalı. Doğru giriş ekranında olduğunuzu da kontrol edin. Yeni kayıt olduysanız yönetici onayını bekleyin.' }, 400)
    }
    if (g.islem === 'kayit') {
      const sh = sifreHatasi(g.sifre, g.rol); if (sh) return yanit({ hata: sh }, 400)
      if (g.aydinlatma_okundu !== true || g.kosullar_kabul !== true) return yanit({ hata: 'Metinleri okuyup iki kutucuğu da işaretleyin.' }, 400)
      const { data: izin, error: de } = await yonetim.rpc('deneme_yaz', { p_telefon: await ozet('tel:' + String(g.telefon ?? '').replace(/\D/g, '').slice(-10)), p_ip: await ozet('ip:' + ip), p_tur: 'kayit' })
      if (de) throw de
      if (!izin) return yanit({ hata: 'Çok fazla başvuru yapıldı. Bir saat sonra yeniden deneyin.' }, 429)
      const p: Record<string, unknown> = Object.fromEntries(['rol', 'ad', 'soyad', 'telefon', 'eposta', 'daire_no', 'iliski', 'aydinlatma', 'kosullar'].map(k => [k, metin(g[k])]))
      if (p.iliski === 'kiraci') p.kira = Object.fromEntries(['baslangic', 'bitis', 'sahip_ad', 'sahip_telefon', 'sahip_eposta', 'notlar'].map(k => [k, metin(g.kira?.[k])]))
      const d = await yonetim.rpc('basvuru_denetle', { p })
      if (d.error) return yanit({ hata: d.error.message }, 400)
      if (d.data === 'tamam') {
        const { data, error } = await yonetim.auth.admin.createUser({ email: hesapAdi(), password: g.sifre, email_confirm: true, app_metadata: { acan: 'yonetim' } })
        if (error) { console.error(error); return yanit({ hata: 'Başvuru alınamadı. Başka bir şifre deneyin.' }, 400) }
        const e = await yonetim.rpc('basvuru_ekle', { p_auth: data.user.id, p })
        if (e.error) { await yonetim.auth.admin.deleteUser(data.user.id); return yanit({ hata: 'Başvuru alınamadı. Tekrar deneyin.' }, 400) }
      }
      return yanit({ tamam: true }) // numaranın kayıtlı olup olmadığı söylenmez
    }

    // Buradan sonrası yalnızca yönetici. Çağıranın kendi oturumu: yetkiyi veritabanı denetler
    const cagiran = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...secenek, global: { headers: { Authorization: istek.headers.get('Authorization') ?? '' } } })
    const { data: ben } = await cagiran.rpc('ben')
    if (ben?.rol !== 'yonetici') return yanit({ hata: 'Bu işlem için yönetici yetkisi gerekir.' }, 403)

    const profil = (id: string, eposta: string | null) => cagiran.rpc('profil_kaydet', { p_id: id, p_ad: metin(g.ad), p_eposta: eposta, p_rol: g.rol, p_personel: metin(g.personel_id), p_kisi: metin(g.kisi_id), p_aktif: g.aktif ?? true })

    if (g.islem === 'olustur') {
      const eposta = metin(g.eposta)
      if (!metin(g.ad)) return yanit({ hata: 'Ad girin.' }, 400)
      if (g.rol === 'yonetici' && !eposta) return yanit({ hata: 'Yönetici hesabı için e-posta girin.' }, 400)
      if (!eposta) {
        const { data: k } = await cagiran.from(g.rol === 'sakin' ? 'kisiler' : 'personel').select('telefon').eq('id', (g.rol === 'sakin' ? metin(g.kisi_id) : metin(g.personel_id)) ?? crypto.randomUUID()).maybeSingle()
        if (!/5\d{9}$/.test(String(k?.telefon ?? '').replace(/\D/g, ''))) return yanit({ hata: 'Bu kişinin kartında geçerli bir cep telefonu yok. Önce telefonunu ekleyin; girişte o numara kullanılır.' }, 400)
      }
      const sh = sifreHatasi(g.sifre, g.rol); if (sh) return yanit({ hata: sh }, 400)
      const { data, error } = await yonetim.auth.admin.createUser({ email: eposta ?? hesapAdi(), password: g.sifre, email_confirm: true, app_metadata: { acan: 'yonetim' } })
      if (error) return yanit({ hata: /already|exists|registered/i.test(error.message) ? 'Bu e-posta ile zaten bir hesap var.' : error.message }, 400)
      const p = await profil(data.user.id, eposta)
      if (p.error) { await yonetim.auth.admin.deleteUser(data.user.id); return yanit({ hata: p.error.message }, 400) }
      if (g.rol === 'yonetici' && metin(g.personel_id)) { // yönetici de kartındaki telefonla girebilsin
        const { data: k } = await cagiran.from('personel').select('telefon').eq('id', g.personel_id).maybeSingle()
        if (k?.telefon) await yonetim.from('profiller').update({ telefon: k.telefon }).eq('id', data.user.id)
      }
      return yanit({ id: data.user.id })
    }

    // Diğer işlemler yalnızca yöneticinin kendi sitesindeki kullanıcılar için (RLS süzer)
    const { data: hedef } = await cagiran.from('profiller').select('*').eq('id', g.id).maybeSingle()
    if (!hedef) return yanit({ hata: 'Kullanıcı bulunamadı.' }, 404)
    if (g.islem === 'guncelle') {
      const p = await profil(g.id, hedef.eposta)
      if (p.error) return yanit({ hata: p.error.message }, 400)
      const { error } = await yonetim.auth.admin.updateUserById(g.id, { ban_duration: g.aktif === false ? '876000h' : 'none' })
      if (error) return yanit({ hata: error.message }, 400)
      return yanit({ tamam: true })
    }
    if (g.islem === 'sifre') {
      const sh = sifreHatasi(g.sifre, hedef.rol); if (sh) return yanit({ hata: sh }, 400)
      const { error } = await yonetim.auth.admin.updateUserById(g.id, { password: g.sifre })
      if (error) return yanit({ hata: error.message }, 400)
      return yanit({ tamam: true })
    }
    return yanit({ hata: 'Bilinmeyen işlem.' }, 400)
  } catch (e) {
    console.error(e)
    return yanit({ hata: 'İşlem tamamlanamadı. Tekrar deneyin.' }, 500)
  }
})
