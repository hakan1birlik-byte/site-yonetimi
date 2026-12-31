// Kullanıcı açma, şifre yenileme, hesap kapatma. service_role anahtarı yalnızca burada kullanılır.
import { createClient } from 'npm:@supabase/supabase-js@2'

const basliklar = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const yanit = (govde: unknown, durum = 200) => new Response(JSON.stringify(govde), { status: durum, headers: { ...basliklar, 'Content-Type': 'application/json' } })
const metin = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

Deno.serve(async (istek: Request) => {
  if (istek.method === 'OPTIONS') return new Response('ok', { headers: basliklar })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const secenek = { auth: { persistSession: false, autoRefreshToken: false } }
    // Çağıranın kendi oturumu: yetkiyi veritabanı denetler
    const cagiran = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...secenek, global: { headers: { Authorization: istek.headers.get('Authorization') ?? '' } } })
    const { data: ben } = await cagiran.rpc('ben')
    if (ben?.rol !== 'yonetici') return yanit({ hata: 'Bu işlem için yönetici yetkisi gerekir.' }, 403)

    const yonetim = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, secenek)
    const g = await istek.json()
    const profil = (id: string, eposta: string | null) => cagiran.rpc('profil_kaydet', { p_id: id, p_ad: metin(g.ad), p_eposta: eposta, p_rol: g.rol, p_personel: metin(g.personel_id), p_kisi: metin(g.kisi_id), p_aktif: g.aktif ?? true })

    if (g.islem === 'olustur') {
      const eposta = metin(g.eposta)
      if (!eposta || !metin(g.ad)) return yanit({ hata: 'Ad ve e-posta girin.' }, 400)
      if (typeof g.sifre !== 'string' || g.sifre.length < 10) return yanit({ hata: 'Geçici şifre en az 10 karakter olmalı.' }, 400)
      const { data, error } = await yonetim.auth.admin.createUser({ email: eposta, password: g.sifre, email_confirm: true, app_metadata: { acan: 'yonetim' } })
      if (error) return yanit({ hata: /already|exists|registered/i.test(error.message) ? 'Bu e-posta ile zaten bir hesap var.' : error.message }, 400)
      const p = await profil(data.user.id, eposta)
      if (p.error) { await yonetim.auth.admin.deleteUser(data.user.id); return yanit({ hata: p.error.message }, 400) }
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
      if (typeof g.sifre !== 'string' || g.sifre.length < 10) return yanit({ hata: 'Geçici şifre en az 10 karakter olmalı.' }, 400)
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
