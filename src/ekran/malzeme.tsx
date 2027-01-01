import { Download, Minus, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { sade, sayi, tarih, zaman, type Satir } from '../lib/bicim'
import { excelIndir, type Kolon } from '../lib/disari'
import { useOturum } from '../lib/oturum'
import { cagir, degistir, ekle, oku, useVeri } from '../lib/veri'
import { FormPencere, Gerekce, Onay } from '../ui/form'
import { Tablo } from '../ui/tablo'
import { Baslik, Bos, cx, Dugme, Durumlu, IsDugme, Kart, Pencere, Rozet, Sekmeler, SimgeDugme, Uyari } from '../ui/temel'
import { Stok } from './demirbas'

type Kalem = { kategori: string; ad: string; birim: string; miktar: number }
// Yarım kalan liste cihazda durur; gönderilince silinir
const anahtar = (id: string) => 'malzeme-liste-' + id
const taslakOku = (id: string): Kalem[] => { try { return JSON.parse(localStorage.getItem(anahtar(id)) ?? '[]') } catch { return [] } }
const taslakYaz = (id: string, l: Kalem[]) => { try { localStorage.setItem(anahtar(id), JSON.stringify(l)) } catch { /* depolama kapalı */ } }
export const listeyeEkle = (id: string, k: Kalem) => { const l = taslakOku(id); if (!l.some(x => x.ad === k.ad)) taslakYaz(id, [...l, k]) }
const BIRIM = ['adet', 'şişe', 'bidon', 'litre', 'kg', 'paket', 'kutu', 'koli', 'rulo', 'çift', 'torba']
const KOLON: Kolon[] = [{ baslik: 'Kategori', deger: x => x.kategori, genislik: 26 }, { baslik: 'Malzeme', deger: x => x.ad, genislik: 38 }, { baslik: 'Miktar', deger: x => x.miktar, tur: 'sayi' }, { baslik: 'Birim', deger: x => x.birim }]

export function Malzeme() {
  const { ben } = useOturum(), y = ben.rol === 'yonetici'
  return <div className="text-base"><Baslik alt={y ? 'Bina görevlisinin gönderdiği listeler ve arşiv' : undefined}>{y ? 'Malzeme Listeleri' : 'Malzeme'}</Baslik><Sekmeler liste={y ? [{ id: 'arsiv', ad: 'Listeler ve arşiv', icerik: () => <Arsiv /> }, { id: 'iste', ad: 'Liste hazırla', icerik: () => <Iste /> }, { id: 'sablon', ad: 'Hazır malzemeler', icerik: () => <Sablon /> }]
    : [{ id: 'iste', ad: 'Malzeme iste', icerik: () => <Iste /> }, { id: 'arsiv', ad: 'Arşiv', icerik: () => <Arsiv /> }, { id: 'stok', ad: 'Stok', icerik: () => <Stok /> }]} /></div>
}

function Iste() {
  const { ben } = useOturum(), [, setAdres] = useSearchParams(), v = useVeri(() => oku('malzeme_sablonu', q => q.eq('aktif', true).order('sira').order('ad')))
  const [l, setL] = useState<Kalem[]>(() => taslakOku(ben.id)), [q, setQ] = useState(''), [not, setNot] = useState(''), [p, setP] = useState<'baska' | 'bosalt' | null>(null)
  const yaz = (n: Kalem[]) => { setL(n); taslakYaz(ben.id, n) }, miktar = (ad: string, m: number) => yaz(l.map(x => (x.ad === ad ? { ...x, miktar: Math.min(9999, Math.max(1, m || 1)) } : x)))
  const isaretle = (u: Satir) => yaz(l.some(x => x.ad === u.ad) ? l.filter(x => x.ad !== u.ad) : [...l, { kategori: u.kategori, ad: u.ad, birim: u.birim, miktar: 1 }])
  return <Durumlu v={v}>{s => { const gor = s.filter(x => sade(x.ad + ' ' + x.kategori).includes(sade(q).trim())), grup = [...new Set(gor.map(x => x.kategori))]
    return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Kart baslik="Hazır malzemeler" alt="Gerekenleri işaretleyin, listenize kendiliğinden eklenir" eylem={<Dugme simge={Plus} onClick={() => setP('baska')}>Listede olmayan ekle</Dugme>}>
        <label className="block"><span className="sr-only">Malzeme ara</span><input type="search" className="girdi" placeholder="Malzeme ara" value={q} onChange={e => setQ(e.target.value)} /></label>
        {!gor.length && <Bos baslik="Aramanıza uyan malzeme yok.">"Listede olmayan ekle" ile kendiniz yazabilirsiniz.</Bos>}
        {grup.map(g => <fieldset key={g} className="mt-5"><legend className="mb-2 font-semibold">{g}</legend><div className="grid gap-2 sm:grid-cols-2">{gor.filter(x => x.kategori === g).map(x => { const var_ = l.some(k => k.ad === x.ad); return <label key={x.id} className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-kontrol border px-3 py-2', var_ ? 'border-ana bg-anaacik text-anametin' : 'border-cizgikoyu/60')}><input type="checkbox" className="size-5 shrink-0 accent-(--ana)" checked={var_} onChange={() => isaretle(x)} /><span className="min-w-0">{x.ad}</span></label> })}</div>
          {g === 'Temizlik ürünleri' && <div className="mt-3"><Uyari>Çamaşır suyunu kireç çözücü, tuz ruhu, sirke veya başka bir temizlik ürünüyle karıştırmayın. Zehirli gaz çıkar.</Uyari></div>}</fieldset>)}
      </Kart>
      <div className="lg:sticky lg:top-20"><Kart baslik={`Listem (${l.length})`} eylem={l.length > 0 && <Dugme boy="kucuk" onClick={() => setP('bosalt')}>Boşalt</Dugme>}>
        {!l.length ? <p className="text-soluk">Henüz malzeme işaretlemediniz.</p> : <><ul className="divide-y">{l.map(x => <li key={x.ad} className="flex items-center gap-2 py-2"><span className="min-w-0 flex-1"><span className="block font-medium">{x.ad}</span><span className="text-sm text-soluk">{x.birim}</span></span>
          <SimgeDugme etiket={`${x.ad} azalt`} simge={Minus} disabled={x.miktar <= 1} onClick={() => miktar(x.ad, x.miktar - 1)} /><input aria-label={`${x.ad} miktarı`} className="girdi w-16! px-1! text-center" inputMode="numeric" value={x.miktar} onChange={e => miktar(x.ad, parseInt(e.target.value.replace(/\D/g, '')))} /><SimgeDugme etiket={`${x.ad} artır`} simge={Plus} onClick={() => miktar(x.ad, x.miktar + 1)} /><SimgeDugme etiket={`${x.ad} çıkar`} simge={Trash2} onClick={() => yaz(l.filter(k => k.ad !== x.ad))} /></li>)}</ul>
          <label className="mt-4 block"><span className="mb-1.5 block font-medium">Not</span><textarea className="girdi" rows={2} maxLength={1000} value={not} onChange={e => setNot(e.target.value)} /></label>
          <div className="mt-4 space-y-2"><IsDugme tur="ana" boy="buyuk" className="w-full" is={() => cagir('malzeme_gonder', { p_kalemler: l, p_not: not })} basari={ben.rol === 'yonetici' ? 'Liste arşive kaydedildi.' : 'Liste yöneticiye gitti ve arşive kaydedildi.'} sonra={() => { yaz([]); setNot(''); setAdres({ sekme: 'arsiv' }, { replace: true }) }}>{ben.rol === 'yonetici' ? 'Listeyi kaydet' : 'Listeyi gönder'}</IsDugme><IsDugme simge={Download} className="w-full" is={() => excelIndir('Malzeme listesi', KOLON, l)}>Excel'e aktar</IsDugme></div></>}
      </Kart></div>
      {p === 'baska' && <FormPencere baslik="Listede olmayan malzeme" dugme="Listeme ekle" basari="Listenize eklendi." ilk={{ birim: 'adet', miktar: 1, ad: gor.length ? '' : q.trim() }} alanlar={[{ ad: 'ad', etiket: 'Malzeme', zorunlu: true }, { ad: 'miktar', etiket: 'Miktar', tur: 'sayi', zorunlu: true, enAz: 1, enCok: 9999 }, { ad: 'birim', etiket: 'Birim', tur: 'secim', zorunlu: true, secenekler: BIRIM.map(b => ({ deger: b, etiket: b })) }]} kaydet={async d => { const ad = d.ad.trim(); if (ad.length < 2 || ad.length > 80) throw new Error('Malzeme adı 2 ile 80 karakter arasında olmalı.'); if (l.some(x => sade(x.ad) === sade(ad))) throw new Error('Bu malzeme listenizde zaten var.'); const h = s.find(x => sade(x.ad) === sade(ad)); yaz([...l, { kategori: h?.kategori ?? 'Diğer', ad: h?.ad ?? ad, birim: d.birim, miktar: Math.round(d.miktar) }]) }} kapat={() => setP(null)} />}
      {p === 'bosalt' && <Onay baslik="Listeyi boşalt" dugme="Boşalt" is={async () => yaz([])} kapat={() => setP(null)}>İşaretlediğiniz {l.length} malzeme listeden çıkacak.</Onay>}
    </div> }}</Durumlu>
}

function Arsiv() {
  const { ben } = useOturum(), y = ben.rol === 'yonetici'; const [p, setP] = useState<{ t: 'bak' | 'iptal'; id: string } | null>(null), [n, setN] = useState(0)
  const v = useVeri(async () => { const [l, k] = await Promise.all([oku('malzeme_listeleri', q => q.order('no', { ascending: false })), oku('malzeme_kalemleri', q => q.order('sira'))]); const m = new Map<string, Satir[]>(); for (const x of k) m.set(x.liste_id, [...(m.get(x.liste_id) ?? []), x]); return l.map(x => ({ ...x, kalemler: m.get(x.id) ?? [] })) as Satir[] }, [n])
  const ad = (d: string) => (d === 'yeni' ? 'Bekliyor' : d === 'tamam' ? 'Alındı' : 'Reddedildi'), rozet = (d: string) => <Rozet d={d === 'yeni' ? 'bekliyor' : d === 'tamam' ? 'tamam' : 'reddedildi'}>{ad(d)}</Rozet>
  const indir = (x: Satir) => excelIndir(`Malzeme listesi ${x.no}`, [{ baslik: 'Liste no', deger: () => x.no, tur: 'sayi' }, { baslik: 'Tarih', deger: () => x.created_at, tur: 'zaman', genislik: 18 }, { baslik: 'İsteyen', deger: () => x.isteyen, genislik: 20 }, ...KOLON], x.kalemler)
  const hepsi = (l: Satir[]) => excelIndir('Malzeme arşivi', [{ baslik: 'Liste no', deger: x => x.l.no, tur: 'sayi' }, { baslik: 'Tarih', deger: x => x.l.created_at, tur: 'zaman', genislik: 18 }, { baslik: 'İsteyen', deger: x => x.l.isteyen, genislik: 20 }, { baslik: 'Durum', deger: x => ad(x.l.durum) }, ...KOLON], l.flatMap(x => x.kalemler.map((k: Satir) => ({ ...k, l: x }))))
  return <Kart dolgu={false} baslik="Gönderilen listeler" alt="Gönderilen her liste burada saklanır" eylem={!!v.veri?.length && <IsDugme simge={Download} is={() => hepsi(v.veri!)}>Bütün arşivi Excel'e aktar</IsDugme>}><Durumlu v={v}>{l => { const s = p && l.find(x => x.id === p.id); return <div className="pt-4"><Tablo satirlar={l} bos="Henüz gönderilmiş liste yok." bosEylem={!y && <Link to="/malzeme?sekme=iste" className="font-semibold text-anametin underline">Malzeme iste</Link>} tikla={x => setP({ t: 'bak', id: x.id })}
    suzgecler={[{ ad: 'Durum', secenekler: ['yeni', 'tamam', 'iptal'].map(d => ({ deger: d, etiket: ad(d) })), uyar: (x, d) => x.durum === d }]} kolonlar={[{ baslik: 'Liste', deger: x => `No ${x.no}, ${tarih(x.created_at)}` }, { baslik: 'İsteyen', deger: x => x.isteyen }, { baslik: 'Malzemeler', deger: x => { const a = x.kalemler.map((k: Satir) => k.ad); return a.slice(0, 3).join(', ') + (a.length > 3 ? ` ve ${a.length - 3} malzeme daha` : '') } }, { baslik: 'Durum', deger: x => ad(x.durum), hucre: x => rozet(x.durum) }]}
    islem={x => <><IsDugme boy="kucuk" simge={Download} is={() => indir(x)}>Excel</IsDugme>{y && x.durum === 'yeni' && <IsDugme boy="kucuk" tur="ana" is={() => cagir('malzeme_karar', { p_id: x.id, p_durum: 'tamam' })} basari="Alındı olarak işaretlendi." sonra={() => setN(n + 1)}>Alındı</IsDugme>}</>} />
    {s && p?.t === 'bak' && <Pencere genis baslik={`Malzeme listesi no ${s.no}`} alt={`${s.isteyen}, ${zaman(s.created_at)}`} kapat={() => setP(null)} ayak={<>{y && s.durum === 'yeni' && <Dugme onClick={() => setP({ t: 'iptal', id: s.id })}>Reddet</Dugme>}<IsDugme simge={Download} is={() => indir(s)}>Excel'e aktar</IsDugme>{y && s.durum === 'yeni' && <IsDugme tur="ana" is={() => cagir('malzeme_karar', { p_id: s.id, p_durum: 'tamam' })} basari="Alındı olarak işaretlendi." sonra={() => { setP(null); setN(n + 1) }}>Alındı olarak işaretle</IsDugme>}</>}>
      <div className="space-y-3">{rozet(s.durum)}{s.notlar && <p><span className="text-soluk">Not:</span> {s.notlar}</p>}{s.karar_notu && <p><span className="text-soluk">Yöneticinin notu:</span> {s.karar_notu}</p>}<ul className="divide-y rounded-kart border">{s.kalemler.map((k: Satir) => <li key={k.id} className="flex justify-between gap-4 px-4 py-2.5"><span>{k.ad}</span><span className="shrink-0 font-semibold tabular-nums">{sayi(k.miktar)} {k.birim}</span></li>)}</ul></div></Pencere>}
    {s && p?.t === 'iptal' && <Gerekce baslik={`Liste no ${s.no}`} alt="Yazdığınız neden, listeyi gönderen kişiye bildirilir." dugme="Reddet" is={g => cagir('malzeme_karar', { p_id: s.id, p_durum: 'iptal', p_not: g })} kapat={() => setP(null)} sonra={() => setN(n + 1)} />}</div> }}</Durumlu></Kart>
}

function Sablon() {
  const v = useVeri(() => oku('malzeme_sablonu', q => q.order('sira').order('ad'))); const [p, setP] = useState<{ x?: Satir } | null>(null), kat = [...new Set((v.veri ?? []).map(x => x.kategori))]
  return <Kart dolgu={false} baslik="Hazır malzemeler" alt="Bina görevlisinin işaretlediği liste" eylem={<Dugme tur="ana" simge={Plus} onClick={() => setP({})}>Malzeme ekle</Dugme>}><Durumlu v={v}>{s => <div className="pt-4"><Tablo satirlar={s} sayfa={100} bos="Hazır malzeme yok." suzgecler={[{ ad: 'Kategori', secenekler: kat.map(k => ({ deger: k, etiket: k })), uyar: (x, k) => x.kategori === k }]} kolonlar={[{ baslik: 'Malzeme', deger: x => x.ad }, { baslik: 'Kategori', deger: x => x.kategori }, { baslik: 'Birim', deger: x => x.birim }, { baslik: 'Görünür', deger: x => (x.aktif ? 'Evet' : 'Hayır') }]} islem={x => <Dugme boy="kucuk" onClick={() => setP({ x })}>Düzenle</Dugme>} /></div>}</Durumlu>
    {p && <FormPencere baslik={p.x ? 'Malzemeyi düzenle' : 'Malzeme ekle'} ilk={p.x ?? { kategori: kat[0], birim: 'adet', aktif: true }} alanlar={[{ ad: 'ad', etiket: 'Malzeme', zorunlu: true }, { ad: 'kategori', etiket: 'Kategori', tur: 'secim', zorunlu: true, secenekler: [...new Set([...kat, 'Diğer'])].map(k => ({ deger: k, etiket: k })) }, { ad: 'birim', etiket: 'Birim', tur: 'secim', zorunlu: true, secenekler: [...new Set([...BIRIM, ...(p.x ? [p.x.birim] : [])])].map(b => ({ deger: b, etiket: b })) }, { ad: 'aktif', etiket: 'Listede görünsün', tur: 'onay' }]} kaydet={d => { if ((v.veri ?? []).some(x => x.id !== p.x?.id && sade(x.ad) === sade(d.ad))) throw new Error('Bu malzeme listede zaten var.'); const g = { ad: d.ad.trim(), kategori: d.kategori, birim: d.birim, aktif: !!d.aktif }; return p.x ? degistir('malzeme_sablonu', p.x.id, g) : ekle('malzeme_sablonu', g) }} kapat={() => setP(null)} sonra={v.yenile} />}</Kart>
}
