import { AlertTriangle, Ban, CheckCircle2, Circle, CircleDashed, Clock, Info, Loader2, PieChart, RotateCw, X, XCircle, type LucideIcon } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { hataMetni } from '../lib/veri'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

const TUR = {
  ana: 'bg-ana text-anaustu hover:opacity-90', ikincil: 'bg-yuzey text-metin border border-cizgikoyu/60 hover:bg-yuzey2', sade: 'text-metin hover:bg-yuzey2', tehlike: 'bg-kotuacik text-kotu hover:opacity-80',
}
type DP = ButtonHTMLAttributes<HTMLButtonElement> & { tur?: keyof typeof TUR; boy?: 'kucuk' | 'orta' | 'buyuk'; simge?: LucideIcon; bekliyor?: boolean }
export function Dugme({ tur = 'ikincil', boy = 'orta', simge: S, bekliyor, className, children, ...p }: DP) {
  return (
    <button type="button" {...p} disabled={p.disabled || bekliyor} aria-busy={bekliyor || undefined}
      className={cx('inline-flex items-center justify-center gap-2 rounded-kontrol font-semibold transition-[opacity,background-color] disabled:opacity-50', TUR[tur], boy === 'kucuk' ? 'min-h-11 px-3 text-sm sm:min-h-9' : boy === 'buyuk' ? 'min-h-14 px-5 text-lg' : 'min-h-11 px-4 text-[15px]', className)}>
      {bekliyor ? <Loader2 className="size-4 animate-spin" aria-hidden /> : S && <S className={boy === 'buyuk' ? 'size-6' : 'size-4'} aria-hidden />}{children}
    </button>
  )
}
export function SimgeDugme({ etiket, simge: S, ...p }: { etiket: string; simge: LucideIcon } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={etiket} title={etiket} {...p} className={cx('grid size-11 shrink-0 place-items-center rounded-kontrol text-soluk hover:bg-yuzey2 hover:text-metin disabled:opacity-40', p.className)}><S className="size-5" aria-hidden /></button>
}

export function Kart({ baslik, alt, eylem, children, className, dolgu = true }: { baslik?: ReactNode; alt?: ReactNode; eylem?: ReactNode; children?: ReactNode; className?: string; dolgu?: boolean }) {
  return (
    <section className={cx('min-w-0 rounded-kart border bg-yuzey', className)}>
      {baslik && <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5"><div><h2 className="text-lg font-semibold">{baslik}</h2>{alt && <p className="text-sm text-soluk">{alt}</p>}</div>{eylem && <div className="flex flex-wrap gap-2">{eylem}</div>}</header>}
      <div className={dolgu ? 'p-4 sm:p-5' : 'pt-3'}>{children}</div>
    </section>
  )
}
export function Baslik({ children, alt, eylem }: { children: ReactNode; alt?: ReactNode; eylem?: ReactNode }) {
  return <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div><h1 className="text-2xl font-bold sm:text-[28px]">{children}</h1>{alt && <p className="mt-0.5 max-w-prose text-soluk">{alt}</p>}</div>{eylem && <div className="flex flex-wrap gap-2">{eylem}</div>}</header>
}

/** Bitişik istatistik şeridi. Düzen: 21st.dev Statistics Card 7'den uyarlandı. */
export function Olculer({ liste }: { liste: { ad: string; deger: ReactNode; alt?: ReactNode; ton?: Ton }[] }) {
  return (
    <dl className="grid overflow-hidden rounded-kart border bg-cizgi [gap:1px] [grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr))] sm:[grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
      {liste.map(o => <div key={o.ad} className="bg-yuzey px-4 py-4 sm:px-5"><dt className="text-sm text-soluk">{o.ad}</dt><dd className={cx('mt-1 whitespace-nowrap text-[17px] font-bold tabular-nums sm:text-2xl', o.ton === 'kotu' && 'text-kotu', o.ton === 'iyi' && 'text-iyi')}>{o.deger}</dd>{o.alt && <dd className="mt-0.5 text-sm text-soluk">{o.alt}</dd>}</div>)}
    </dl>
  )
}

export type Ton = 'iyi' | 'uyari' | 'kotu' | 'notr' | 'ana'
export const TON: Record<Ton, string> = { iyi: 'bg-iyiacik text-iyi', uyari: 'bg-uyariacik text-uyari', kotu: 'bg-kotuacik text-kotu', notr: 'bg-notracik text-soluk', ana: 'bg-anaacik text-anametin' }
/** Bütün durumlar tek yerde: renk + simge + yazı */
export const DURUM: Record<string, [string, Ton, LucideIcon]> = {
  odendi: ['Ödedi', 'iyi', CheckCircle2], kismi: ['Kısmi', 'uyari', PieChart], gecikti: ['Gecikti', 'kotu', AlertTriangle], bekliyor: ['Bekliyor', 'notr', Clock], bos: ['Boş', 'notr', CircleDashed], iptal: ['İptal', 'notr', Ban],
  odenecek: ['Ödenecek', 'uyari', Clock], aktif: ['Geçerli', 'iyi', CheckCircle2], taslak: ['Taslak', 'uyari', CircleDashed], yayinda: ['Yayında', 'iyi', CheckCircle2], onayli: ['Onaylı', 'iyi', CheckCircle2], onaylandi: ['Onaylandı', 'iyi', CheckCircle2], reddedildi: ['Onaylanmadı', 'kotu', XCircle], gecici: ['Geçici', 'uyari', Clock], arsiv: ['Arşiv', 'notr', Circle],
  yeni: ['Yeni', 'ana', Circle], devam: ['Üzerinde çalışılıyor', 'uyari', RotateCw], tamam: ['Tamamlandı', 'iyi', CheckCircle2],
  calisiyor: ['Çalışıyor', 'iyi', CheckCircle2], kapali: ['Kapalı', 'notr', Circle], ariza: ['Arızalı', 'kotu', AlertTriangle],
  dusuk: ['Düşük', 'notr', Circle], normal: ['Normal', 'ana', Circle], acil: ['Acil', 'kotu', AlertTriangle],
  bekleniyor: ['Bekleniyor', 'uyari', Clock], iceride: ['İçeride', 'ana', Circle], cikti: ['Çıktı', 'notr', CheckCircle2], teslim_edildi: ['Teslim edildi', 'iyi', CheckCircle2], eslesti: ['Eşleşti', 'iyi', CheckCircle2], yoksayildi: ['Yok sayıldı', 'notr', Ban],
  planli: ['Planlı', 'notr', Clock], gecikiyor: ['Gecikiyor', 'kotu', AlertTriangle], gelmedi: ['Gelmedi', 'kotu', XCircle], kayit_yok: ['Giriş kaydı yok', 'notr', CircleDashed], gorevde: ['Görevde', 'ana', Circle], gec_geldi: ['Geç geldi', 'uyari', Clock], erken_cikti: ['Erken çıktı', 'uyari', Clock], gec_ve_erken: ['Geç geldi, erken çıktı', 'uyari', Clock], cikis_unutuldu: ['Çıkış unutuldu', 'kotu', AlertTriangle],
  engelle: ['Düzeltilmeli', 'kotu', XCircle], uyar: ['Uyarı', 'uyari', AlertTriangle],
}
export function Rozet({ d, children, ton }: { d?: string; children?: ReactNode; ton?: Ton }) {
  const [ad, t, S] = DURUM[d ?? ''] ?? [d, 'notr', Info]
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[13px] font-semibold', TON[ton ?? t])}>{d && <S className="size-3.5 shrink-0" aria-hidden />}{children ?? ad}</span>
}

export function Uyari({ ton = 'uyari', baslik, children, eylem }: { ton?: Ton; baslik?: ReactNode; children?: ReactNode; eylem?: ReactNode }) {
  const S = ton === 'iyi' ? CheckCircle2 : ton === 'ana' ? Info : AlertTriangle
  return <div role={ton === 'kotu' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-kart px-4 py-3', TON[ton])}><S className="mt-0.5 size-5 shrink-0" aria-hidden /><div className="min-w-0 flex-1 whitespace-pre-line break-words">{baslik && <p className="font-semibold">{baslik}</p>}{children}</div>{eylem}</div>
}
export function Bos({ baslik, children, eylem }: { baslik: string; children?: ReactNode; eylem?: ReactNode }) {
  return <div className="flex flex-col items-center gap-2 px-6 py-10 text-center"><p className="font-semibold">{baslik}</p>{children && <p className="max-w-md text-soluk">{children}</p>}{eylem && <div className="mt-2 flex flex-wrap justify-center gap-2">{eylem}</div>}</div>
}
export function Yukleme() { return <div className="space-y-3 py-2" role="status" aria-label="Yükleniyor">{[0, 1, 2].map(i => <div key={i} className="h-14 animate-pulse rounded-kart bg-yuzey2" />)}</div> }
export function Durumlu<T>({ v, children }: { v: { veri?: T; hata?: string; yukleniyor: boolean; yenile: () => void }; children: (d: T) => ReactNode }) {
  if (v.veri === undefined) return v.hata ? <Uyari ton="kotu" eylem={<Dugme boy="kucuk" onClick={v.yenile}>Tekrar dene</Dugme>}>{v.hata}</Uyari> : <Yukleme />
  return <>{v.hata && <div className="mb-4"><Uyari ton="kotu" eylem={<Dugme boy="kucuk" onClick={v.yenile}>Tekrar dene</Dugme>}>{v.hata} Ekrandaki bilgiler eski olabilir.</Uyari></div>}{children(v.veri)}</>
}

export function Pencere({ baslik, alt, kapat, children, genis, ayak }: { baslik: ReactNode; alt?: ReactNode; kapat: () => void; children: ReactNode; genis?: boolean; ayak?: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null), id = useId(); const k = useRef(kapat); k.current = kapat
  useEffect(() => { const d = r.current!; const onceki = document.activeElement as HTMLElement | null; d.showModal(); return () => { d.close(); onceki?.focus?.() } }, [])
  return (
    <dialog ref={r} aria-labelledby={id} onCancel={e => { e.preventDefault(); k.current() }} className={cx('m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-kart bg-yuzey p-0 shadow-xl open:flex', genis ? 'max-w-4xl' : 'max-w-lg')}>
      <header className="flex items-start justify-between gap-3 border-b py-3 pl-5 pr-3"><div className="pt-1.5"><h2 id={id} className="text-lg font-semibold">{baslik}</h2>{alt && <p className="text-sm text-soluk">{alt}</p>}</div><SimgeDugme etiket="Kapat" simge={X} onClick={kapat} /></header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      {ayak && <footer className="flex flex-wrap justify-end gap-2 border-t p-4">{ayak}</footer>}
    </dialog>
  )
}

export function Alan({ etiket, ipucu, hata, children, zorunlu }: { etiket: ReactNode; ipucu?: ReactNode; hata?: string; children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode; zorunlu?: boolean }) {
  const id = useId()
  return <div><label htmlFor={id} className="mb-1.5 block font-medium">{etiket}{zorunlu && <span className="text-kotu" aria-hidden> *</span>}</label>{children({ id, 'aria-describedby': hata || ipucu ? id + 'a' : undefined, 'aria-invalid': !!hata || undefined })}{(hata || ipucu) && <p id={id + 'a'} className={cx('mt-1 text-sm', hata ? 'text-kotu' : 'text-soluk')}>{hata ?? ipucu}</p>}</div>
}

/** Adrese yazılan sekmeler: ?sekme=… */
export function Sekmeler({ liste, ad = 'sekme' }: { liste: { id: string; ad: string; sayi?: number; icerik: () => ReactNode }[]; ad?: string }) {
  const [p, setP] = useSearchParams(); const s = liste.find(x => x.id === p.get(ad)) ?? liste[0]
  return (
    <>
      <nav aria-label="Bölümler" className="yazdirma -mx-4 mb-5 flex gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        {liste.map(x => <button key={x.id} type="button" aria-current={x === s ? 'page' : undefined} onClick={() => setP(o => { const n = new URLSearchParams(o); n.set(ad, x.id); return n }, { replace: true })} className={cx('-mb-px min-h-11 whitespace-nowrap border-b-2 px-3 font-medium', x === s ? 'border-ana text-anametin' : 'border-transparent text-soluk hover:text-metin')}>{x.ad}{!!x.sayi && <span className="ml-1.5 rounded-md bg-uyariacik px-1.5 text-[13px] text-uyari">{x.sayi}</span>}</button>)}
      </nav>
      <div key={s.id}>{s.icerik()}</div>
    </>
  )
}

type Bilgi = { m: string; ton: Ton; no: number }
const BB = createContext<{ bildir: (m: string, ton?: Ton) => void; dene: (is: () => Promise<unknown>, basari?: string) => Promise<boolean> }>(null as any)
export const useBildir = () => useContext(BB)
export function BildirimSaglayici({ children }: { children: ReactNode }) {
  const [l, setL] = useState<Bilgi[]>([])
  const bildir = useCallback((m: string, ton: Ton = 'iyi') => { const no = Math.random(); setL(x => [...x.slice(-2), { m, ton, no }]); setTimeout(() => setL(x => x.filter(y => y.no !== no)), ton === 'kotu' ? 9000 : 4000) }, [])
  const dene = useCallback(async (is: () => Promise<unknown>, basari?: string) => { try { await is(); if (basari) bildir(basari); return true } catch (e) { bildir(hataMetni(e), 'kotu'); return false } }, [bildir])
  const [deger] = useState({ bildir, dene })
  const r = useRef<HTMLDivElement>(null)
  useEffect(() => { const e = r.current as any; if (!e?.showPopover) return; if (e.matches(':popover-open')) e.hidePopover(); if (l.length) e.showPopover() }, [l]) // açık pencerelerin üstünde görünsün
  return <BB.Provider value={deger}>{children}<div ref={r} popover="manual" aria-live="polite" className="fixed inset-x-4 bottom-20 top-auto m-0 mx-auto max-w-md space-y-2 overflow-visible bg-transparent p-0 lg:bottom-6">{l.map(b => <div key={b.no} className="rounded-kart border bg-yuzey shadow-lg"><Uyari ton={b.ton}>{b.m}</Uyari></div>)}</div></BB.Provider>
}
/** Tıklayınca bekleyen, hatayı gösteren düğme */
export function IsDugme({ is, basari, sonra, ...p }: Omit<DP, 'onClick' | 'is'> & { is: () => Promise<unknown>; basari?: string; sonra?: () => void }) {
  const { dene } = useBildir(); const [b, setB] = useState(false)
  return <Dugme {...p} bekliyor={b} onClick={async () => { setB(true); const t = await dene(is, basari); setB(false); if (t) sonra?.() }} />
}
export function Ilerleme({ oran, etiket }: { oran: number; etiket: string }) {
  const y = Math.max(0, Math.min(100, oran)); return <div role="progressbar" aria-label={etiket} aria-valuenow={Math.round(y)} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-md bg-yuzey2"><div className="h-full rounded-md bg-ana" style={{ width: y + '%' }} /></div>
}
export const Bilgiler = ({ liste }: { liste: [ReactNode, ReactNode][] }) => <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{liste.map(([a, b], i) => <div key={i}><dt className="text-sm text-soluk">{a}</dt><dd className="font-medium">{b}</dd></div>)}</dl>
