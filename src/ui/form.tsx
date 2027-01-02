import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { isoZaman, kurus, ondalik, paraGirdi, yerelZaman, type Satir } from '../lib/bicim'
import { dosyaYukle, hataMetni } from '../lib/veri'
import { useOturum } from '../lib/oturum'
import { Alan, Dugme, Pencere, Uyari, useBildir } from './temel'

export type Secenek = { deger: string; etiket: string }
export type FAlan = {
  ad: string; etiket: string; tur?: 'metin' | 'uzun' | 'sayi' | 'para' | 'tarih' | 'saat' | 'zaman' | 'secim' | 'onay' | 'dosya' | 'coklu' | 'eposta' | 'tel' | 'sifre'
  zorunlu?: boolean; ipucu?: ReactNode; secenekler?: Secenek[]; klasor?: string; goster?: (d: Satir) => boolean; bosEtiket?: string; enAz?: number; enCok?: number
}
/** Formdaki yazılar: para, sayı ve zaman veritabanı biçimine çevrilir */
const disari = (a: FAlan, v: any) => {
  if (a.tur === 'onay') return !!v
  if (a.tur === 'coklu') return v ?? []
  if (v === '' || v === undefined || v === null) return null
  if (a.tur === 'para') return kurus(v); if (a.tur === 'sayi') return ondalik(v); if (a.tur === 'zaman') return isoZaman(v)
  return typeof v === 'string' ? v.trim() || null : v
}
const iceri = (a: FAlan, v: any) => (a.tur === 'para' ? paraGirdi(v) : a.tur === 'sayi' ? (v == null ? '' : String(v).replace('.', ',')) : a.tur === 'zaman' ? yerelZaman(v) : a.tur === 'onay' ? !!v : a.tur === 'coklu' ? (v ?? []) : (v ?? ''))

export function FormPencere({ baslik, alt, alanlar, ilk = {}, kaydet, kapat, sonra, dugme = 'Kaydet', basari = 'Kaydedildi.', anahtar, onizleme, genis, tehlike }: {
  baslik: string; alt?: ReactNode; alanlar: FAlan[]; ilk?: Satir; kaydet: (d: Satir) => Promise<unknown>; kapat: () => void; sonra?: () => void; dugme?: string; basari?: string; anahtar?: string; onizleme?: (d: Satir) => ReactNode; genis?: boolean; tehlike?: boolean
}) {
  const { ben } = useOturum(), { bildir } = useBildir(); const ta = anahtar && 'taslak:' + anahtar
  const [d, setD] = useState<Satir>(() => { const b = Object.fromEntries(alanlar.map(a => [a.ad, iceri(a, ilk[a.ad])])); try { const t = ta && sessionStorage.getItem(ta); if (t) return { ...b, ...JSON.parse(t) } } catch { /* bozuk taslak yok sayılır */ } return b })
  const [hatalar, setH] = useState<Record<string, string>>({}), [genel, setG] = useState(''), [b, setB] = useState(false); const form = useRef<HTMLFormElement>(null); const degisti = useRef(false)
  useEffect(() => { if (ta && degisti.current) sessionStorage.setItem(ta, JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k, v]) => !(v instanceof File) && alanlar.find(a => a.ad === k)?.tur !== 'sifre')))) }, [d, ta]) // eslint-disable-line
  const yaz = (ad: string, v: any) => { degisti.current = true; setD(x => ({ ...x, [ad]: v })); setH(h => (h[ad] ? { ...h, [ad]: '' } : h)) }
  const gorunen = alanlar.filter(a => !a.goster || a.goster(d))
  const cikti = useMemo(() => Object.fromEntries(gorunen.map(a => [a.ad, a.tur === 'dosya' ? d[a.ad] : disari(a, d[a.ad])])), [d, alanlar]) // eslint-disable-line
  const gonder = async () => {
    const h: Record<string, string> = {}
    for (const a of gorunen) {
      const v = cikti[a.ad], ham = d[a.ad]
      if (a.zorunlu && (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) && !ham) h[a.ad] = 'Bu alanı doldurun.'
      else if ((a.tur === 'para' || a.tur === 'sayi') && ham && v === null) h[a.ad] = a.tur === 'para' ? 'Tutarı 1.250,00 biçiminde yazın.' : 'Geçerli bir sayı yazın.'
      else if (a.tur === 'para' && a.zorunlu && (v as number) <= 0) h[a.ad] = 'Tutar sıfırdan büyük olmalı.'
      else if (typeof v === 'number' && ((a.enAz !== undefined && v < a.enAz) || (a.enCok !== undefined && v > a.enCok))) h[a.ad] = `${a.enAz ?? ''} – ${a.enCok ?? ''} arasında olmalı.`
    }
    setH(h); setG(''); if (Object.keys(h).length) { requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()); return }
    setB(true)
    try {
      const son = { ...cikti }; for (const a of gorunen) if (a.tur === 'dosya') son[a.ad] = d[a.ad] instanceof File ? await dosyaYukle(a.klasor ?? 'diger', d[a.ad], ben) : (d[a.ad] || null)
      await kaydet(son); if (ta) sessionStorage.removeItem(ta); bildir(basari); sonra?.(); kapat()
    } catch (e) { setG(hataMetni(e)); setB(false) }
  }
  return (
    <Pencere baslik={baslik} alt={alt} kapat={kapat} genis={genis} ayak={<><Dugme onClick={() => { if (ta) sessionStorage.removeItem(ta); kapat() }}>Vazgeç</Dugme><Dugme tur={tehlike ? 'tehlike' : 'ana'} bekliyor={b} onClick={gonder}>{dugme}</Dugme></>}>
      <form ref={form} noValidate onSubmit={e => { e.preventDefault(); if (!b) void gonder() }} className="space-y-4">
        {genel && <Uyari ton="kotu">{genel}</Uyari>}
        {gorunen.map(a => <FormAlani key={a.ad} a={a} deger={d[a.ad]} yaz={v => yaz(a.ad, v)} hata={hatalar[a.ad]} />)}
        {onizleme?.(cikti)}
        <button type="submit" hidden />
      </form>
    </Pencere>
  )
}
export function FormAlani({ a, deger, yaz, hata }: { a: FAlan; deger: any; yaz: (v: any) => void; hata?: string }) {
  if (a.tur === 'onay') return <label className="flex min-h-11 items-start gap-3 py-1.5"><input type="checkbox" checked={!!deger} onChange={e => yaz(e.target.checked)} className="mt-0.5 size-5 accent-(--ana)" /><span><span className="font-medium">{a.etiket}</span>{a.ipucu && <span className="block text-sm text-soluk">{a.ipucu}</span>}</span></label>
  if (a.tur === 'coklu') return <fieldset><legend className="mb-1.5 font-medium">{a.etiket}{a.zorunlu && <span className="text-kotu"> *</span>}</legend><div className="flex flex-wrap gap-2">{a.secenekler!.map(s => { const v = (deger as string[]).includes(s.deger); return <label key={s.deger} className={'flex min-h-11 items-center gap-2 rounded-kontrol border px-3 ' + (v ? 'border-ana bg-anaacik text-anametin' : 'border-cizgikoyu/60')}><input type="checkbox" className="accent-(--ana)" checked={v} onChange={() => yaz(v ? deger.filter((x: string) => x !== s.deger) : [...deger, s.deger])} />{s.etiket}</label> })}</div>{(hata || a.ipucu) && <p className={'mt-1 text-sm ' + (hata ? 'text-kotu' : 'text-soluk')}>{hata || a.ipucu}</p>}</fieldset>
  return (
    <Alan etiket={a.etiket} ipucu={a.ipucu} hata={hata} zorunlu={a.zorunlu}>{p =>
      a.tur === 'uzun' ? <textarea {...p} className="girdi" value={deger} onChange={e => yaz(e.target.value)} />
        : a.tur === 'secim' ? <select {...p} className="girdi" value={deger} onChange={e => yaz(e.target.value)}><option value="">{a.bosEtiket ?? 'Seçin'}</option>{a.secenekler!.map(s => <option key={s.deger} value={s.deger}>{s.etiket}</option>)}</select>
          : a.tur === 'dosya' ? <input {...p} type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" className="girdi file:mr-3 file:rounded-md file:border-0 file:bg-anaacik file:px-3 file:py-1.5 file:font-semibold file:text-anametin" onChange={e => yaz(e.target.files?.[0] ?? '')} />
            : a.tur === 'sifre' ? <SifreGirdi {...p} value={deger} onChange={e => yaz(e.target.value)} />
            : <input {...p} className="girdi" value={deger} onChange={e => yaz(e.target.value)} type={({ tarih: 'date', saat: 'time', zaman: 'datetime-local', eposta: 'email', tel: 'tel' } as Record<string, string>)[a.tur ?? ''] ?? 'text'} autoComplete="off" inputMode={a.tur === 'para' || a.tur === 'sayi' ? 'decimal' : undefined} placeholder={a.tur === 'para' ? '0,00' : undefined} />
    }</Alan>
  )
}
/** Gerekçe isteyen işlemler (iptal, ret) */
export const Gerekce = ({ baslik, alt, is, kapat, sonra, dugme = 'İptal et' }: { baslik: string; alt?: ReactNode; is: (neden: string) => Promise<unknown>; kapat: () => void; sonra?: () => void; dugme?: string }) =>
  <FormPencere baslik={baslik} alt={alt} tehlike dugme={dugme} basari="İşlem tamamlandı." alanlar={[{ ad: 'neden', etiket: 'Gerekçe', tur: 'uzun', zorunlu: true, ipucu: 'İşlem geçmişinde saklanır.' }]} kaydet={d => is(d.neden)} kapat={kapat} sonra={sonra} />
/** Silme ve benzeri onaylar */
export function Onay({ baslik, children, is, kapat, sonra, dugme }: { baslik: string; children: ReactNode; is: () => Promise<unknown>; kapat: () => void; sonra?: () => void; dugme: string }) {
  const { dene } = useBildir(); const [b, setB] = useState(false)
  return <Pencere kucuk baslik={baslik} kapat={kapat} ayak={<><Dugme onClick={kapat}>Vazgeç</Dugme><Dugme tur="tehlike" bekliyor={b} onClick={async () => { setB(true); if (await dene(is, 'İşlem tamamlandı.')) { sonra?.(); kapat() } else setB(false) }}>{dugme}</Dugme></>}>{children}</Pencere>
}

function SifreGirdi(p: InputHTMLAttributes<HTMLInputElement>) {
  const [acik, setAcik] = useState(false)
  return <div className="flex gap-2"><input {...p} className="girdi min-w-0 flex-1" type={acik ? 'text' : 'password'} autoComplete="new-password" autoCapitalize="none" spellCheck={false} /><Dugme type="button" aria-pressed={acik} onClick={() => setAcik(!acik)}>{acik ? 'Gizle' : 'Göster'}</Dugme></div>
}
