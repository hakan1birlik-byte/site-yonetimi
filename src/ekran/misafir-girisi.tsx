import { Car, LogIn, LogOut, Users } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { bugun, daireUzun, gunEkle, saat, tarih, type Satir } from '../lib/bicim'
import { useRehber } from '../lib/ortak'
import { useOturum } from '../lib/oturum'
import { degistir, hataMetni, oku, useVeri } from '../lib/veri'
import { FormAlani } from '../ui/form'
import { Tablo } from '../ui/tablo'
import { Baslik, Dugme, DURUM, Durumlu, IsDugme, Kart, Olculer, Rozet, Uyari, useBildir } from '../ui/temel'
import { misafirAlanlari, misafirKaydet } from './operasyon'

const TASLAK = 'taslak:misafir-girisi', BOS = { ad: '', daire_id: '', kisi_sayisi: '1', plaka: '', notlar: '' }
/** Kapıda hızlı kayıt: pencere açmadan doldurulur, kayıttan sonra sıradaki misafire hazırdır */
function KayitFormu({ daireler, sonra }: { daireler: { deger: string; etiket: string }[]; sonra: () => void }) {
  const { bildir } = useBildir(); const [d, setD] = useState<Satir>(() => { try { const pl = new URLSearchParams(location.hash.split('?')[1]).get('plaka'); return { ...BOS, ...JSON.parse(sessionStorage.getItem(TASLAK) ?? '{}'), ...(pl && { plaka: pl }) } } catch { return BOS } }); const [h, setH] = useState<Satir>({}), [b, setB] = useState(false); const f = useRef<HTMLFormElement>(null)
  useEffect(() => { sessionStorage.setItem(TASLAK, JSON.stringify(d)) }, [d])
  const gonder = async (e: FormEvent) => {
    e.preventDefault(); if (b) return; const n = Number(d.kisi_sayisi), y: Satir = {}
    if (!d.ad.trim()) y.ad = 'Misafirin adını yazın.'; if (!d.daire_id) y.daire_id = 'Daireyi seçin.'; if (!Number.isInteger(n) || n < 1 || n > 50) y.kisi_sayisi = '1 ile 50 arasında bir sayı yazın.'
    setH(y); if (Object.keys(y).length) return requestAnimationFrame(() => f.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    setB(true)
    try { await misafirKaydet({ ad: d.ad.trim(), daire_id: d.daire_id, kisi_sayisi: n, plaka: d.plaka.trim() || null, notlar: d.notlar.trim() || null }); setD(BOS); bildir(`${d.ad.trim()} için giriş kaydedildi.`); sonra(); f.current?.querySelector('input')?.focus() } catch (x) { setH({ genel: hataMetni(x) }) } setB(false)
  }
  return <Kart baslik="Yeni giriş" alt="Giriş saati kendiliğinden yazılır"><form ref={f} noValidate onSubmit={gonder} className="space-y-4">{h.genel && <Uyari ton="kotu">{h.genel}</Uyari>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">{misafirAlanlari(daireler).map(a => <div key={a.ad} className={{ ad: 'lg:col-span-3', daire_id: 'lg:col-span-3', kisi_sayisi: 'lg:col-span-1', plaka: 'lg:col-span-2', notlar: 'sm:col-span-2 lg:col-span-3' }[a.ad]}><FormAlani a={a} deger={d[a.ad]} yaz={v => setD(x => ({ ...x, [a.ad]: v }))} hata={h[a.ad]} /></div>)}</div>
    <Dugme type="submit" tur="ana" boy="buyuk" simge={LogIn} bekliyor={b} className="w-full sm:w-auto">Girişi kaydet</Dugme></form></Kart>
}
function Kisi({ x, yer, alt, children }: { x: Satir; yer: string; alt: string; children: ReactNode }) {
  return <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5"><div className="min-w-0 flex-1 basis-52"><p className="font-semibold">{x.ad}</p><p className="text-soluk">{yer} · {alt}</p>{(x.kisi_sayisi > 1 || x.plaka || x.notlar) && <p className="mt-0.5 flex flex-wrap gap-x-4 text-soluk">{x.kisi_sayisi > 1 && <span className="inline-flex items-center gap-1.5"><Users className="size-4" aria-hidden />{x.kisi_sayisi} kişi</span>}{x.plaka && <span className="inline-flex items-center gap-1.5"><Car className="size-4" aria-hidden />{x.plaka}</span>}{x.notlar && <span>{x.notlar}</span>}</p>}</div>{children}</li>
}
/** Bölümlü canlı liste düzeni 21st.dev Live List'ten uyarlandı. */
export function MisafirGirisi() {
  const { ben } = useOturum(), r = useRehber(), g = bugun(); const v = useVeri(() => oku('ziyaretciler', q => q.order('created_at', { ascending: false }), 5000))
  useEffect(() => { const z = setInterval(() => document.visibilityState === 'visible' && v.yenile(), 60000); return () => clearInterval(z) }, [v.yenile])
  const yer = (x: Satir) => { const d = r.bul.get(x.daire_id); return d ? daireUzun(d) : 'Site geneli' }
  const gun = (t: string) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }), ne = (t: string) => (gun(t) === g ? saat(t) : `${tarih(t)} ${saat(t)}`)
  return <div className="text-base"><Baslik alt="Binaya gelen misafirleri kaydedin; giriş ve çıkış saatleri saklanır.">Misafir Girişi</Baslik><div className="space-y-5">{r.hata && !r.veri ? <Uyari ton="kotu" eylem={<Dugme boy="kucuk" onClick={r.yenile}>Tekrar dene</Dugme>}>{r.hata}</Uyari> : <KayitFormu daireler={r.secenek} sonra={v.yenile} />}<Durumlu v={v}>{z => {
    const ice = z.filter(x => x.durum === 'iceride'), bek = z.filter(x => x.durum === 'bekleniyor' && x.beklenen_tarih >= g).sort((a, b) => a.beklenen_tarih.localeCompare(b.beklenen_tarih)), kisi = (l: Satir[]) => l.reduce((a, x) => a + x.kisi_sayisi, 0)
    return <><Olculer liste={[{ ad: 'Şu an içeride', deger: `${kisi(ice)} kişi` }, { ad: 'Bugün giren', deger: `${kisi(z.filter(x => x.giris && gun(x.giris) === g))} kişi` }, { ad: 'Bugün beklenen', deger: `${bek.filter(x => x.beklenen_tarih === g).length} misafir` }]} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Kart dolgu={false} baslik="İçeride"><ul className="divide-y border-t">{!ice.length && <li className="px-5 py-6 text-soluk">Şu an içeride misafir yok.</li>}{ice.map(x => <Kisi key={x.id} x={x} yer={yer(x)} alt={`${ne(x.giris)} girişli`}><IsDugme simge={LogOut} is={() => degistir('ziyaretciler', x.id, { durum: 'cikti' })} basari="Çıkış kaydedildi." sonra={v.yenile}>Çıkış yaptı</IsDugme></Kisi>)}</ul></Kart>
        <Kart dolgu={false} baslik="Beklenen misafirler" alt="Sakinlerin önceden bildirdikleri"><ul className="mt-3 divide-y border-t">{!bek.length && <li className="px-5 py-6 text-soluk">Beklenen misafir yok.</li>}{bek.map(x => <Kisi key={x.id} x={x} yer={yer(x)} alt={x.beklenen_tarih === g ? 'bugün' : x.beklenen_tarih === gunEkle(g, 1) ? 'yarın' : tarih(x.beklenen_tarih)}><IsDugme tur="ana" simge={LogIn} is={() => degistir('ziyaretciler', x.id, { durum: 'iceride' })} basari="Giriş kaydedildi." sonra={v.yenile}>Geldi</IsDugme></Kisi>)}</ul></Kart></div>
      <Kart dolgu={false} baslik="Kayıt defteri" alt={`Çıkış yapmış misafir kayıtları süresi dolunca kendiliğinden silinir`}><div className="pt-3"><Tablo satirlar={z.filter(x => x.durum !== 'bekleniyor')} bos="Henüz misafir kaydı yok." disaAd={ben.rol === 'yonetici' ? 'Misafir kayıtları' : undefined} suzgecler={[{ ad: 'Zaman', secenekler: [{ deger: '0', etiket: 'Bugün' }, { deger: '-1', etiket: 'Dünden beri' }, { deger: '-7', etiket: 'Son 7 gün' }, { deger: '-30', etiket: 'Son 30 gün' }], uyar: (x, q) => gun(x.giris ?? x.created_at) >= gunEkle(g, +q) }, { ad: 'Durum', secenekler: ['iceride', 'cikti', 'iptal'].map(s => ({ deger: s, etiket: DURUM[s][0] })), uyar: (x, q) => x.durum === q }]}
        kolonlar={[{ baslik: 'Misafir', deger: x => x.ad }, { baslik: 'Daire', deger: yer }, { baslik: 'Kişi', deger: x => x.kisi_sayisi, tur: 'sayi' }, { baslik: 'Plaka', deger: x => x.plaka }, { baslik: 'Giriş', deger: x => x.giris, tur: 'zaman' }, { baslik: 'Çıkış', deger: x => x.cikis, tur: 'zaman' }, { baslik: 'Durum', deger: x => DURUM[x.durum][0], hucre: x => <Rozet d={x.durum} /> }, { baslik: 'Kaydeden', deger: x => x.kaydeden }, { baslik: 'Not', deger: x => x.notlar }]} /></div></Kart></> }}</Durumlu></div></div>
}
