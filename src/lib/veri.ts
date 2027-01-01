import { createClient, type PostgrestError } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Satir } from './bicim'

const URL_ = import.meta.env.VITE_SUPABASE_URL, ANAHTAR = import.meta.env.VITE_SUPABASE_ANON_KEY
export const ayarEksik = !URL_ || !ANAHTAR
export const DEMO = import.meta.env.VITE_DEMO === '1'
/** "Beni hatırla" işaretliyse oturum cihazda kalır; değilse tarayıcı kapanınca silinir */
const kutu = (f: () => string | null | void) => { try { return f() ?? null } catch { return null } } // özel sekmede depolama kapalı olabilir
export const hatirlaniyor = () => kutu(() => localStorage.getItem('hatirla')) !== '0'
export const hatirlaAyarla = (v: boolean) => { kutu(() => localStorage.setItem('hatirla', v ? '1' : '0')) }
const depo = {
  getItem: (k: string) => kutu(() => sessionStorage.getItem(k) ?? localStorage.getItem(k)),
  setItem: (k: string, v: string) => { const h = hatirlaniyor(); kutu(() => (h ? localStorage : sessionStorage).setItem(k, v)); kutu(() => (h ? sessionStorage : localStorage).removeItem(k)) },
  removeItem: (k: string) => { kutu(() => localStorage.removeItem(k)); kutu(() => sessionStorage.removeItem(k)) },
}
export const db = createClient(URL_ || 'http://ayar-eksik.invalid', ANAHTAR || 'eksik', { auth: { storage: depo } })

/** Kullanıcının anlayacağı, çözümü söyleyen hata */
export function hataMetni(e: unknown): string {
  const h = e as Partial<PostgrestError> & { name?: string }; const m = String(h?.message ?? e ?? '')
  if (!navigator.onLine || /fetch|network|load failed/i.test(m)) return 'İnternet bağlantısı kurulamadı. Kayıt yapılmadı; bağlantı gelince tekrar deneyin.'
  if (/JWT|session/i.test(m)) return 'Oturumunuz sona ermiş. Çıkıp yeniden giriş yapın.'
  if (/mime|exceeded the maximum/i.test(m)) return 'Dosya kabul edilmedi. En çok 10 MB; JPG, PNG, WEBP veya PDF yükleyin.'
  switch (h?.code) {
    case '42501': return /[ıİşŞğĞçÇöÖüÜ]|yetki/i.test(m) ? m : 'Bu işlem için yetkiniz yok.'
    case '23505': return /[ıİşŞğĞçÇöÖüÜ]/.test(m) ? m : 'Bu kayıt zaten var.'
    case '23503': return 'Bu kayıt başka kayıtlarda kullanıldığı için silinemez.'
    case '23514': return /check constraint/.test(m) ? 'Girilen değerlerden biri uygun değil. Tarih ve tutarları kontrol edin.' : m
    case '23502': return 'Zorunlu bir alan boş kalmış.'
    case '22P02': case '22007': case '22008': return 'Girilen değerlerden biri geçersiz.'
  }
  return m || 'Beklenmeyen bir sorun oluştu. Tekrar deneyin.'
}
const sonuc = <T,>(r: { data: T; error: unknown }): T => { if (r.error) throw r.error; return r.data }

export const cagir = async <T = any>(islev: string, p: Satir = {}): Promise<T> => sonuc(await db.rpc(islev, p)) as T
type Sorgu = any
/** Süzgeçli okuma. Sunucu en çok 1000 satır verdiği için gerekirse parça parça çeker; hiçbir satır sessizce eksik kalmaz. */
export async function oku<T = Satir>(tablo: string, suz: (q: Sorgu) => Sorgu = q => q, sinir = Infinity): Promise<T[]> {
  const hepsi: T[] = [], sutun = tablo === 'siteler' ? 'id,ad,adres,daire_sayisi,created_at' : '*' // sitelerin gizli anahtarı okunamaz
  for (let i = 0; hepsi.length < sinir; i += 1000) {
    const adet = Math.min(1000, sinir - i)
    const d = sonuc(await suz(db.from(tablo).select(sutun)).range(i, i + adet - 1)) as T[]
    hepsi.push(...d); if (d.length < adet) break
  }
  return hepsi
}
export const ekle = async (tablo: string, d: Satir | Satir[]) => { sonuc(await db.from(tablo).insert(d)) }
export const degistir = async (tablo: string, id: string, d: Satir) => { const r = sonuc(await db.from(tablo).update(d).eq('id', id).select('id')) as any[]; if (!r.length) throw new Error('Kayıt değiştirilemedi. Yetkiniz olmayabilir veya kayıt artık yok.') }
export const sil = async (tablo: string, id: string) => { const r = sonuc(await db.from(tablo).delete().eq('id', id).select('id')) as any[]; if (!r.length) throw new Error('Kayıt silinemedi.') }
export async function hesapIslemi(g: Satir) {
  const { data, error } = await db.functions.invoke('kullanici-yonet', { body: g })
  if (error) { const c = await (error as any).context?.json?.().catch(() => null); throw new Error(c?.hata ?? error.message) }
  return data
}

/** Veri okuma: yükleniyor / hata / yenile. Eski isteğin geç gelen cevabı yenisini ezmez. */
export function useVeri<T>(getir: () => Promise<T>, bagli: unknown[] = []) {
  const [d, setD] = useState<{ veri?: T; hata?: string; yukleniyor: boolean }>({ yukleniyor: true }); const no = useRef(0); const f = useRef(getir); f.current = getir
  const yenile = useCallback(async () => {
    const n = ++no.current; setD(x => ({ ...x, yukleniyor: true }))
    try { const veri = await f.current(); if (n === no.current) setD({ veri, yukleniyor: false }) }
    catch (e) { if (n === no.current) setD(x => ({ veri: x.veri, hata: hataMetni(e), yukleniyor: false })) }
  }, [])
  useEffect(() => { void yenile(); return () => { no.current++ } }, [yenile, ...bagli]) // eslint-disable-line
  return { ...d, yenile }
}

/** Açık ekranı dakikada bir ve sekmeye dönünce tazeler */
export function useTazele(yenile: () => unknown, ms = 60000) {
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible') void yenile() }; const z = setInterval(f, ms); document.addEventListener('visibilitychange', f); return () => { clearInterval(z); document.removeEventListener('visibilitychange', f) } }, [yenile, ms])
}

/** Dosyayı özel alana yükler; yolu döndürür */
export async function dosyaYukle(klasor: string, dosya: File, ben: { id: string; site_id: string }) {
  const uz = (dosya.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
  const yol = `${ben.site_id}/${klasor}/${ben.id}/${crypto.randomUUID()}.${uz}`
  sonuc(await db.storage.from('belgeler').upload(yol, dosya, { contentType: dosya.type })); return yol
}
/** Yalnızca kuralların izin verdiği klasörlerde çalışır: kişinin kendi gider belgesi, yönetici için olay fotoğrafı */
export const dosyaSil = async (yol?: string | null) => { if (yol) sonuc(await db.storage.from('belgeler').remove([yol])) }
export const dosyaBaglantisi = async (yol: string) => (sonuc(await db.storage.from('belgeler').createSignedUrl(yol, 60)) as { signedUrl: string }).signedUrl
