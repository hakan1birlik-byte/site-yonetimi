export const TZ = 'Europe/Istanbul'
export type Satir = Record<string, any>
const tl = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sy = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 })
/** Kuruş → 1.250,00 TL */
export const para = (k: number | null | undefined) => tl.format(Number(k ?? 0) / 100) + ' TL'
export const sayi = (n: number | null | undefined, birim = '') => (n == null ? '–' : sy.format(Number(n)) + (birim && ' ' + birim))
export const yuzde = (n: number) => '%' + new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n)
/** "1.250,50" → 125050 kuruş. Geçersizse null. */
export function kurus(s: string | number | null | undefined): number | null {
  if (typeof s === 'number') return Number.isFinite(s) ? Math.round(s * 100) : null
  const t = (s ?? '').replace(/\s|TL|₺/gi, ''); if (!t) return null
  let n: string
  if (t.includes(',')) { if (!/^-?(\d{1,3}(\.\d{3})+|\d+),\d{1,2}$/.test(t)) return null; n = t.replaceAll('.', '').replace(',', '.') }
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) n = t.replaceAll('.', '')
  else if (/^-?\d+(\.\d{1,2})?$/.test(t)) n = t
  else return null
  return Math.round(Number(n) * 100)
}
export const paraGirdi = (k: number | null | undefined) => (k == null ? '' : tl.format(k / 100))
export function ondalik(s: string | number | null | undefined): number | null {
  if (typeof s === 'number') return s
  const t = (s ?? '').trim(); if (!t) return null
  const n = Number(t.includes(',') ? t.replaceAll('.', '').replace(',', '.') : t)
  return Number.isFinite(n) ? n : null
}
const p2 = (n: number) => String(n).padStart(2, '0')
/** Türkiye saatiyle bugün: YYYY-MM-DD */
export const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ })
export const ayBasi = (t = bugun()) => t.slice(0, 7) + '-01'
export const gunEkle = (t: string, n: number) => { const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export const ayEkle = (t: string, n: number) => { const [y, a] = t.split('-').map(Number); const d = new Date(Date.UTC(y, a - 1 + n, 1)); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-01` }
export const ayGunleri = (ay: string) => { const n = new Date(Date.UTC(+ay.slice(0, 4), +ay.slice(5, 7), 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => ay.slice(0, 8) + p2(i + 1)) }
/** 2026-12-30 → 30.12.2026 */
export const tarih = (t: string | null | undefined) => { if (!t) return '–'; if (t.length > 10) t = new Date(t).toLocaleDateString('sv-SE', { timeZone: TZ }); const [y, a, g] = t.split('-'); return `${g}.${a}.${y}` }
export const saat = (t: string | null | undefined) => (t ? new Date(t).toLocaleTimeString('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '–')
export const zaman = (t: string | null | undefined) => (t ? `${tarih(t)} ${saat(t)}` : '–')
export const ayAdi = (t: string) => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const gunAdi = (t: string, u: 'short' | 'long' = 'short') => new Date(t + 'T12:00:00Z').toLocaleDateString('tr-TR', { weekday: u, timeZone: 'UTC' })
export const haftaGunu = (t: string) => (new Date(t + 'T12:00:00Z').getUTCDay() + 6) % 7 // 0 pazartesi
export const sureDk = (dk: number) => `${Math.floor(dk / 60)} sa ${p2(Math.round(dk % 60))} dk`
/** Form alanı (datetime-local, Türkiye saati) ↔ ISO. Türkiye sabit UTC+3 kullanır. */
export const yerelZaman = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: TZ }).slice(0, 16).replace(' ', 'T') : '')
export const isoZaman = (y: string | null | undefined) => (y ? new Date(y + ':00+03:00').toISOString() : null)
export const sade = (s: unknown) => String(s ?? '').toLocaleLowerCase('tr-TR').replace(/[ıişğüöçâ]/g, c => ({ ı: 'i', i: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c', â: 'a' })[c]!)

/** Tek yapılı sitede blok hiçbir yerde yazılmaz. Oturum açılınca blok sayısına göre belirlenir. */
let coklu = false
export const blokSayisi = (n: number) => { coklu = n > 1 }
export const cokBlok = () => coklu
/** Listelerde: "A / 12" veya "Daire 12". Cümlede: "A Blok, daire 12" veya "Daire 12" */
export const daireKisa = (d: Satir) => (coklu ? `${d.blok} / ${d.kapi_no}` : `Daire ${d.kapi_no}`)
export const daireUzun = (d: Satir) => (coklu ? `${d.blok} Blok, daire ${d.kapi_no}` : `Daire ${d.kapi_no}`)
export const ILISKI: Record<string, string> = { malik: 'Malik', kiraci: 'Kiracı', aile: 'Aile bireyi' }

export const ROL: Record<string, string> = { yonetici: 'Yönetici', guvenlik: 'Güvenlik', danisma: 'Danışma', kapici: 'Bina görevlisi', sakin: 'Sakin' }
export const KALEM: Record<string, string> = { aidat: 'Aidat', isinma: 'Isınma', sicak_su: 'Sıcak su', demirbas: 'Demirbaş', ek_odeme: 'Ek ödeme', gecikme: 'Gecikme tazminatı', acilis: 'Açılış borcu', diger: 'Diğer' }
export const YONTEM: Record<string, string> = { nakit: 'Nakit', havale: 'Havale/EFT', kart: 'Kart' }
export const DAGITIM: Record<string, string> = { esit: 'Eşit', arsa_payi: 'Arsa payı', m2: 'm²', tip: 'Daire tipi', elle: 'Elle' }
export const secenek = (o: Record<string, string>) => Object.entries(o).map(([deger, etiket]) => ({ deger, etiket }))
