import { useState } from 'react'
import { cx } from './temel'
/** Aylık iki serili sütun grafik. Aynı veriler altındaki tabloda da bulunur. */
export function CiftSutun({ etiketler, seriler, bicim, baslik }: { etiketler: string[]; seriler: [{ ad: string; degerler: number[] }, { ad: string; degerler: number[] }]; bicim: (n: number) => string; baslik: string }) {
  const [u, setU] = useState<number | null>(null); const enb = Math.max(1, ...seriler.flatMap(s => s.degerler)), adim = 10 ** Math.floor(Math.log10(enb)), tavan = [1, 2, 5, 10].map(k => k * adim).find(k => k >= enb)!
  return (
    <figure aria-label={baslik}>
      <figcaption className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">{seriler.map((s, i) => <span key={s.ad} className="inline-flex items-center gap-2"><span className="size-3 rounded-[3px]" style={{ background: `var(--seri${i + 1})` }} aria-hidden />{s.ad}</span>)}<span className="ml-auto min-h-5 tabular-nums" aria-live="polite">{u !== null && `${etiketler[u]}: ${seriler.map(s => `${s.ad} ${bicim(s.degerler[u])}`).join(', ')}`}</span></figcaption>
      <div className="relative h-52 border-b"><span className="absolute left-0 top-0 text-[12px] text-soluk">{bicim(tavan)}</span><span className="absolute inset-x-0 top-0 border-t" aria-hidden /><span className="absolute inset-x-0 top-1/2 border-t" aria-hidden />
        <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${etiketler.length},1fr)` }}>{etiketler.map((e, i) => <button key={e} type="button" aria-label={`${e}: ${seriler.map(s => `${s.ad} ${bicim(s.degerler[i])}`).join(', ')}`} onMouseEnter={() => setU(i)} onMouseLeave={() => setU(null)} onFocus={() => setU(i)} onBlur={() => setU(null)} onClick={() => setU(i)} className={cx('flex h-full items-end justify-center gap-[2px] px-[10%]', u === i && 'bg-yuzey2/70')}>{seriler.map((s, j) => <span key={s.ad} className="w-full max-w-4 rounded-t-[4px]" style={{ height: `${(Math.max(0, s.degerler[i]) / tavan) * 100}%`, background: `var(--seri${j + 1})` }} />)}</button>)}</div></div>
      <div className="mt-1.5 grid text-center text-[12px] text-soluk" style={{ gridTemplateColumns: `repeat(${etiketler.length},1fr)` }} aria-hidden>{etiketler.map(e => <span key={e}>{e.slice(0, 3)}</span>)}</div>
    </figure>
  )
}
