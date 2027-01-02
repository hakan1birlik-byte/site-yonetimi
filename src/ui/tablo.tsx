import { Download, FileText, Search } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react'
import { para, sade, sayi, type Satir } from '../lib/bicim'
import { excelIndir, goster, pdfIndir, toplamlar, type Kolon } from '../lib/disari'
import { useOturum } from '../lib/oturum'
import { Bos, cx, Dugme, IsDugme } from './temel'

/** Plaka ve telefon boşluksuz yazılınca da bulunur: 34abc123, 05321234567 */
const metin = (h: string[]): [string, string] => [sade(h.join(' ')), sade(h.map(x => x.replace(/\s/g, '')).join('|'))]
export type Suzgec<T> = { ad: string; secenekler: { deger: string; etiket: string }[]; uyar: (s: T, d: string) => boolean; ilk?: string }
/** Bütün listelerin ortak tablosu: arama, süzgeç, Excel/PDF, telefonda kart görünümü */
export function Tablo<T extends Satir>({ satirlar, kolonlar: tumKolonlar, ara = true, suzgecler = [], bos = 'Kayıt yok.', bosEylem, tikla, islem, disaAd, bulunamadi, sayfa = 50, anahtar = (s: T, i: number) => s.id ?? i }: {
  satirlar: T[]; kolonlar: Kolon<T>[]; ara?: boolean; suzgecler?: Suzgec<T>[]; bos?: string; bosEylem?: ReactNode; tikla?: (s: T) => void; islem?: (s: T) => ReactNode; disaAd?: string; bulunamadi?: (aranan: string) => ReactNode; sayfa?: number; anahtar?: (s: T, i: number) => string | number
}) {
  const { ben } = useOturum(); const [q, setQ] = useState(''), dq = useDeferredValue(q); const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(suzgecler.map(s => [s.ad, s.ilk ?? '']))); const [n, setN] = useState(sayfa)
  const kolonlar = tumKolonlar.filter(k => !k.ekranYok)
  const sonuc = useMemo(() => { const k = sade(dq).split(' ').filter(Boolean); return satirlar.filter(s => suzgecler.every(z => !f[z.ad] || z.uyar(s, f[z.ad])) && (!k.length || ((m, bosluksuz) => k.every(x => m.includes(x) || bosluksuz.includes(x)))(...metin(tumKolonlar.map(c => String(goster(c, s))))))) }, [satirlar, dq, f]) // eslint-disable-line
  useEffect(() => setN(sayfa), [dq, f, sayfa])
  const top = toplamlar(kolonlar, sonuc), toplamVar = top.some(t => t !== null) && sonuc.length > 0, sag = (k: Kolon<T>) => k.tur === 'para' || k.tur === 'sayi'
  const h = (k: Kolon<T>, s: T) => (k.hucre ? k.hucre(s) : goster(k, s)); const topla = (i: number) => (kolonlar[i].tur === 'para' ? para(top[i]) : sayi(top[i]))
  if (!satirlar.length) return <Bos baslik={bos} eylem={bosEylem} />
  return (
    <div>
      {(ara || suzgecler.length > 0 || disaAd) && <div className="yazdirma mb-3 flex flex-wrap items-center gap-2 px-4 sm:px-5">
        {ara && <label className="relative w-full sm:w-auto sm:min-w-44 sm:max-w-xs sm:flex-1"><span className="sr-only">Listede ara</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-soluk" aria-hidden /><input type="search" className="girdi pl-9!" placeholder="Ara" value={q} onChange={e => setQ(e.target.value)} /></label>}
        {suzgecler.map(s => <select key={s.ad} aria-label={s.ad} className="girdi w-auto! min-w-0 max-w-full flex-1 sm:flex-none" value={f[s.ad]} onChange={e => setF(x => ({ ...x, [s.ad]: e.target.value }))}><option value="">{s.ad}: tümü</option>{s.secenekler.map(o => <option key={o.deger} value={o.deger}>{o.etiket}</option>)}</select>)}
        {disaAd && <span className="ml-auto flex gap-2"><IsDugme boy="kucuk" simge={Download} is={() => excelIndir(disaAd, tumKolonlar, sonuc)}>Excel</IsDugme><IsDugme boy="kucuk" simge={FileText} is={() => pdfIndir(disaAd, ben.site_ad, tumKolonlar, sonuc)}>PDF</IsDugme></span>}
      </div>}
      {!sonuc.length ? <Bos baslik="Aramanıza uyan kayıt yok." eylem={<div className="flex flex-wrap justify-center gap-2">{q.trim() && bulunamadi?.(q.trim())}<Dugme onClick={() => { setQ(''); setF({}) }}>Aramayı temizle</Dugme></div>} /> : <>
        <div className="relative hidden overflow-x-auto md:block">
          <table className="w-full text-left">
            <thead><tr className="border-b text-sm text-soluk">{kolonlar.map(k => <th key={k.baslik} scope="col" className={cx('whitespace-nowrap px-3 py-2.5 font-medium first:pl-5 last:pr-5', sag(k) && 'text-right')}>{k.baslik}</th>)}{islem && <th scope="col" className="pr-5"><span className="sr-only">İşlemler</span></th>}</tr></thead>
            <tbody>{sonuc.slice(0, n).map((s, i) => <tr key={anahtar(s, i)} className="border-b last:border-0 hover:bg-yuzey2/60">{kolonlar.map((k, j) => <td key={k.baslik} className={cx('px-3 py-2.5 first:pl-5 last:pr-5', sag(k) && 'whitespace-nowrap text-right tabular-nums')}>{j === 0 && tikla ? <button type="button" className="min-h-9 text-left font-semibold text-anametin underline-offset-4 hover:underline" onClick={() => tikla(s)}>{h(k, s)}</button> : h(k, s)}</td>)}{islem && <td className="py-1.5 pr-5"><div className="flex justify-end gap-2">{islem(s)}</div></td>}</tr>)}</tbody>
            {toplamVar && <tfoot><tr className="border-t-2 font-bold">{kolonlar.map((k, i) => <td key={k.baslik} className={cx('px-3 py-3 first:pl-5 last:pr-5', sag(k) && 'whitespace-nowrap text-right tabular-nums')}>{top[i] !== null ? topla(i) : i === 0 ? 'Toplam' : ''}</td>)}{islem && <td />}</tr></tfoot>}
          </table>
        </div>
        <ul className="divide-y md:hidden">{sonuc.slice(0, n).map((s, i) => <li key={anahtar(s, i)} className="px-4 py-3">
          <div className="font-semibold">{tikla ? <button type="button" className="min-h-11 text-left text-anametin underline underline-offset-4" onClick={() => tikla(s)}>{h(kolonlar[0], s)}</button> : h(kolonlar[0], s)}</div>
          <dl className="mt-1 space-y-1">{kolonlar.slice(1).filter(k => { const v = k.deger(s); return v !== null && v !== undefined && v !== '' }).map(k => <div key={k.baslik} className="flex justify-between gap-4"><dt className="shrink-0 text-soluk">{k.baslik}</dt><dd className="min-w-0 break-words text-right tabular-nums">{h(k, s)}</dd></div>)}</dl>
          {islem && <div className="mt-2 flex flex-wrap gap-2 empty:hidden">{islem(s)}</div>}
        </li>)}{toplamVar && <li className="space-y-1 bg-yuzey2 px-4 py-3 font-bold">{kolonlar.map((k, i) => top[i] !== null && <div key={k.baslik} className="flex justify-between"><span>{k.baslik} toplamı</span><span className="tabular-nums">{topla(i)}</span></div>)}</li>}</ul>
        {sonuc.length > n && <div className="flex items-center justify-center gap-3 border-t p-3"><span className="text-sm text-soluk">{n} / {sonuc.length} kayıt</span><Dugme boy="kucuk" onClick={() => setN(n + 100)}>Daha fazla göster</Dugme></div>}
      </>}
    </div>
  )
}
