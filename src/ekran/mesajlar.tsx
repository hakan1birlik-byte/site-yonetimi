import { ArrowLeft, MessageCircle, Send, UserRoundCheck } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { bugun, saat, tarih, zaman, type Satir } from '../lib/bicim'
import { useOturum } from '../lib/oturum'
import { cagir, hataMetni, oku, useTazele, useVeri } from '../lib/veri'
import { Baslik, Bos, cx, Dugme, Durumlu, Kart, SimgeDugme, Uyari } from '../ui/temel'

const kisaZaman = (t: string) => (tarih(t) === tarih(bugun()) ? saat(t) : zaman(t))
/** Ana ekranda şu an nöbette olan görevli */
export function NobetKarti() {
  const v = useVeri(() => cagir<Satir[]>('nobetci')); useTazele(v.yenile)
  if (!v.veri) return null
  return <section aria-label="Şu an nöbette" className="rounded-kart border bg-yuzey px-4 py-4 sm:px-5">{!v.veri.length ? <p className="text-soluk">Şu an nöbette görünen görevli yok.</p> : <ul className="space-y-4">{v.veri.map(x => <li key={x.ad} className="flex flex-wrap items-center gap-x-4 gap-y-3"><span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-iyiacik text-iyi"><UserRoundCheck className="size-5" /></span><div className="min-w-0 flex-1 basis-40"><p className="text-sm text-soluk">Şu an nöbette</p><p className="text-lg font-bold leading-tight">{x.ad}</p><p className="text-sm text-soluk">{x.bitis ? `${saat(x.baslangic)}–${saat(x.bitis)} nöbeti` : `${saat(x.giris)} girişli`}</p></div>
    {x.kullanici_id ? <Link to={'/mesajlar?kisi=' + x.kullanici_id} className="inline-flex min-h-11 items-center gap-2 rounded-kontrol bg-ana px-4 font-semibold text-anaustu"><MessageCircle className="size-[18px]" aria-hidden />Mesaj yaz</Link> : <p className="text-sm text-soluk">Uygulama hesabı yok, mesaj gönderilemez.</p>}</li>)}</ul>}</section>
}
/** Görevlinin ana ekranındaki uyarı */
export function OkunmamisMesaj() {
  const v = useVeri(() => cagir<Satir[]>('mesaj_kisileri')); useTazele(v.yenile); const l = (v.veri ?? []).filter(x => x.okunmamis > 0), n = l.reduce((t, x) => t + x.okunmamis, 0)
  return n ? <Uyari ton="ana" eylem={<Link to={l.length === 1 ? '/mesajlar?kisi=' + l[0].kisi : '/mesajlar'} className="font-semibold underline">Oku</Link>}>{n} okunmamış mesajınız var.</Uyari> : null
}
export function Mesajlar() {
  const { ben } = useOturum(), [a, setA] = useSearchParams(), kisi = a.get('kisi'); const v = useVeri(() => cagir<Satir[]>('mesaj_kisileri')); useTazele(v.yenile, 15000)
  const gorevli = ['danisma', 'guvenlik'].includes(ben.rol)
  return <div className="text-base"><div className={cx(kisi && 'max-lg:hidden')}><Baslik alt={gorevli ? 'Nöbetteyken size yazanlar' : 'Nöbetteki görevliye yazabilirsiniz'}>Mesajlar</Baslik></div><Durumlu v={v}>{l => { const s = l.find(x => x.kisi === kisi)
    if (!l.length) return <Kart><Bos baslik={gorevli ? 'Henüz mesajınız yok.' : 'Şu an mesaj yazabileceğiniz görevli yok.'}>{gorevli ? 'Nöbetteyken sakinler ve yönetici size buradan yazar.' : 'Nöbetteki görevlinin uygulama hesabı yoksa danışmaya telefonla ulaşın.'}</Bos></Kart>
    return <div className="grid items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]"><div className={cx('overflow-hidden rounded-kart border bg-yuzey', kisi && 'max-lg:hidden')}><ul className="divide-y">{l.map(x => <li key={x.kisi}><button type="button" aria-current={x.kisi === kisi || undefined} onClick={() => setA({ kisi: x.kisi })} className={cx('block w-full px-4 py-3 text-left hover:bg-yuzey2', x.kisi === kisi && 'bg-anaacik')}><span className="flex items-center gap-2"><span className={cx('min-w-0 flex-1 truncate', x.okunmamis ? 'font-bold' : 'font-semibold')}>{x.ad}</span>{x.okunmamis > 0 && <span className="min-w-5 rounded-full bg-kotu px-1.5 text-center text-[13px] font-bold leading-5 text-zemin" aria-label={`${x.okunmamis} okunmamış`}>{x.okunmamis}</span>}</span>{(x.nobette || x.alt) && <span className={cx('block text-sm', x.nobette ? 'text-iyi' : 'text-soluk')}>{x.nobette ? 'Şu an nöbette' : x.alt}</span>}{x.son_metin && <span className="block truncate text-sm text-soluk">{x.son_benim && 'Siz: '}{x.son_metin}</span>}</button></li>)}</ul></div>
      {kisi ? <Yazisma key={kisi} kisi={kisi} k={s} geri={() => setA({})} sonra={v.yenile} /> : <Kart className="max-lg:hidden"><Bos baslik="Yazışmak için bir kişi seçin." /></Kart>}</div> }}</Durumlu></div>
}
/** Balon düzeni 21st.dev Chat Bubble'dan (jakobhoeg, MIT) uyarlandı */
function Yazisma({ kisi, k, geri, sonra }: { kisi: string; k?: Satir; geri: () => void; sonra: () => void }) {
  const { ben } = useOturum(), [m, setM] = useState(''), [h, setH] = useState(''), [b, setB] = useState(false), kutu = useRef<HTMLDivElement>(null)
  const v = useVeri(() => oku('mesajlar', q => q.in('gonderen', [kisi, ben.id]).in('alici', [kisi, ben.id]).order('created_at', { ascending: false }), 200)); useTazele(v.yenile, 8000)
  const l = [...(v.veri ?? [])].reverse(), son = l.at(-1)?.id, yeni = l.some(x => x.alici === ben.id && !x.okundu_zamani)
  useEffect(() => { if (kutu.current) kutu.current.scrollTop = kutu.current.scrollHeight }, [son])
  useEffect(() => { if (yeni) void cagir('mesaj_okundu', { p_kisi: kisi }).then(() => { void v.yenile(); sonra(); dispatchEvent(new Event('bildirim-oku')) }).catch(() => {}) }, [yeni, son]) // eslint-disable-line
  const gonder = async (e: FormEvent) => { e.preventDefault(); if (b || !m.trim()) return; setB(true); setH(''); try { await cagir('mesaj_gonder', { p_alici: kisi, p_metin: m }); setM(''); await v.yenile(); sonra() } catch (x) { setH(hataMetni(x)) } setB(false) }
  return <section aria-label={`${k?.ad ?? 'Kişi'} ile yazışma`} className="flex h-[calc(100dvh-13rem)] min-h-96 flex-col overflow-hidden rounded-kart border bg-yuzey lg:h-[calc(100dvh-12rem)]">
    <header className="flex items-center gap-2 border-b px-3 py-2.5"><span className="lg:hidden"><SimgeDugme etiket="Kişilere dön" simge={ArrowLeft} onClick={geri} /></span><div className="min-w-0 px-1"><h2 className="truncate text-lg font-bold">{k?.ad ?? 'Görevli'}</h2>{(k?.nobette || k?.alt) && <p className={cx('text-sm', k.nobette ? 'text-iyi' : 'text-soluk')}>{k.nobette ? 'Şu an nöbette' : k.alt}</p>}</div></header>
    <div ref={kutu} role="log" aria-live="polite" tabIndex={0} aria-label="Mesajlar" className="flex-1 space-y-3 overflow-y-auto p-4">{v.hata && !v.veri ? <Uyari ton="kotu">{v.hata}</Uyari> : v.veri && !l.length && <p className="py-8 text-center text-soluk">Henüz mesaj yok. İlk mesajı yazın.</p>}
      {l.map(x => { const benim = x.gonderen === ben.id; return <div key={x.id} className={cx('flex', benim && 'justify-end')}><div className={cx('max-w-[82%] rounded-2xl px-4 py-2.5', benim ? 'rounded-br-md bg-ana text-anaustu' : 'rounded-bl-md bg-yuzey2')}><p className="whitespace-pre-line [overflow-wrap:anywhere]">{x.metin}</p><p className={cx('mt-0.5 text-right text-xs', benim ? 'opacity-85' : 'text-soluk')}>{kisaZaman(x.created_at)}{benim && x.okundu_zamani && ', okundu'}</p></div></div> })}</div>
    {k && !k.yazilabilir ? <p className="border-t p-4 text-soluk">{['danisma', 'guvenlik'].includes(ben.rol) ? 'Bu kişiye şu anda yazılamıyor.' : 'Bu görevli şu anda nöbette değil. Ana ekranda görünen nöbetçiye yazabilirsiniz.'}</p>
      : <form onSubmit={gonder} className="border-t p-3">{h && <div className="mb-3"><Uyari ton="kotu">{h}</Uyari></div>}<div className="flex items-end gap-2"><textarea aria-label="Mesajınız" placeholder="Mesajınızı yazın" rows={1} maxLength={1000} className="girdi max-h-36 min-h-12! flex-1 resize-none [field-sizing:content]" value={m} onChange={e => setM(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) void gonder(e) }} /><Dugme type="submit" tur="ana" simge={Send} className="min-h-12!" bekliyor={b} disabled={!m.trim()}>Gönder</Dugme></div><p className="mt-2 text-sm text-soluk">Acil durumda 112’yi arayın.</p></form>}
  </section>
}
