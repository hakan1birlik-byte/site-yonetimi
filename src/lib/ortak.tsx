import { FileText } from 'lucide-react'
import { useMemo } from 'react'
import { cagir, dosyaBaglantisi, oku, useVeri } from './veri'
import type { Satir } from './bicim'
import { Dugme, useBildir } from '../ui/temel'

export const daireAdi = (d?: Satir | null) => (d ? `${d.blok} / ${d.kapi_no}` : '–')
export async function daireleriGetir(): Promise<Satir[]> {
  const [d, b] = await Promise.all([oku('daireler'), oku('bloklar')]); const m = new Map(b.map(x => [x.id, x]))
  return d.map(x => ({ ...x, blok: m.get(x.blok_id)?.ad ?? '?', blok_sira: m.get(x.blok_id)?.sira ?? 0 })).sort(daireSirasi)
}
export const daireSirasi = (a: Satir, b: Satir) => a.blok_sira - b.blok_sira || a.blok.localeCompare(b.blok, 'tr') || a.kat - b.kat || a.kapi_no.localeCompare(b.kapi_no, 'tr', { numeric: true })
export function useDaireler() {
  const v = useVeri(daireleriGetir); const l = v.veri
  return useMemo(() => ({ ...v, liste: l ?? [], bul: new Map((l ?? []).map(d => [d.id, d])), secenek: (l ?? []).map(d => ({ deger: d.id, etiket: `${d.blok} Blok / Daire ${d.kapi_no}` })) }), [v, l])
}
export function useEkip() {
  const v = useVeri(() => cagir<Satir[]>('ekip')); const l = v.veri
  return useMemo(() => ({ ...v, liste: l ?? [], ad: new Map((l ?? []).map(d => [d.id, d.ad as string])), secenek: (l ?? []).map(d => ({ deger: d.id as string, etiket: d.ad as string, gorev: d.gorev })) }), [v, l])
}
export function Belge({ yol, ad = 'Belgeyi aç' }: { yol?: string | null; ad?: string }) {
  const { dene } = useBildir(); if (!yol) return null
  // Pencere tıklama anında açılır; yoksa telefon tarayıcıları engeller
  return <Dugme boy="kucuk" simge={FileText} onClick={() => { const w = window.open('', '_blank'); void dene(async () => { try { const u = await dosyaBaglantisi(yol); if (w) { w.opener = null; w.location.href = u } else location.href = u } catch (e) { w?.close(); throw e } }) }}>{ad}</Dugme>
}
/** 0500 000 00 00 → 90500… ; yurt dışı numarası + ile yazılır */
export const waNumara = (t?: string | null) => { const r = (t ?? '').replace(/\D/g, ''); if (/^0?5\d{9}$/.test(r)) return '90' + r.replace(/^0/, ''); return r.length >= 11 && r.length <= 15 ? r : null }
export const Telefon = ({ t }: { t?: string | null }) => (t ? <a className="inline-flex min-h-9 items-center font-medium text-anametin underline underline-offset-4" href={'tel:' + t.replace(/\s/g, '')}>{t}</a> : <>–</>)
/** Personelin görebildiği daire rehberi: borç içermez */
export function useRehber() {
  const v = useVeri(() => cagir<Satir[]>('daire_rehberi')); const l = v.veri
  return useMemo(() => ({ ...v, liste: l ?? [], bul: new Map((l ?? []).map(d => [d.daire_id, d])), secenek: (l ?? []).map(d => ({ deger: d.daire_id as string, etiket: `${d.blok} / ${d.kapi_no}${d.kisiler[0] ? ' · ' + d.kisiler.at(-1).ad : ''}` })) }), [v, l])
}
