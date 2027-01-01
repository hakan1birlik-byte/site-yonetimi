import { useState } from 'react'
import { bugun, cokBlok, daireKisa, gunEkle, tarih, type Satir } from '../lib/bicim'
import { daireAdi, Telefon, useDaireler } from '../lib/ortak'
import { useOturum } from '../lib/oturum'
import { cagir, oku, useVeri } from '../lib/veri'
import { FormPencere, type FAlan } from '../ui/form'
import { Tablo } from '../ui/tablo'
import { Bilgiler, Dugme, Durumlu, Kart, Pencere, Rozet, Uyari } from '../ui/temel'

/** Kayıt, hesap ve yönetici ekranı aynı alanları kullanır */
export const KIRA: FAlan[] = [{ ad: 'baslangic', etiket: 'Sözleşme başlangıcı', tur: 'tarih' }, { ad: 'bitis', etiket: 'Kira bitiş tarihi', tur: 'tarih' }, { ad: 'sahip_ad', etiket: 'Ev sahibinin adı soyadı', zorunlu: true }, { ad: 'sahip_telefon', etiket: 'Ev sahibinin telefonu', tur: 'tel', zorunlu: true }, { ad: 'sahip_eposta', etiket: 'Ev sahibinin e-postası', tur: 'eposta' }, { ad: 'notlar', etiket: 'Sözleşme ayrıntısı', tur: 'uzun', ipucu: 'İsteğe bağlı. Örnek: 1 yıllık, yenilenir.' }]
const sure = (b?: string | null) => (!b ? null : b < bugun() ? <Rozet ton="kotu">Süresi doldu</Rozet> : b <= gunEkle(bugun(), 30) ? <Rozet ton="uyari">30 günden az kaldı</Rozet> : null)
export const kiraOzeti = (k: Satir) => [`Ev sahibi ${k.sahip_ad}, ${k.sahip_telefon}`, k.bitis ? `kira bitişi ${tarih(k.bitis)}` : 'kira bitişi yazılmadı'].join('; ')
const KiraForm = ({ bag, x, baslik, kapat, sonra }: { bag: string; x?: Satir; baslik: string; kapat: () => void; sonra: () => void }) => <FormPencere baslik={baslik} ilk={x ?? {}} alanlar={KIRA} kaydet={d => cagir('kira_kaydet', { p_bag: bag, p: d })} kapat={kapat} sonra={sonra} />

const benim = (kisi: string | null) => async () => { const [b, k] = await Promise.all([oku('daire_kisileri', q => q.eq('iliski', 'kiraci')), oku('kira_bilgileri')]); return b.filter(x => x.kisi_id === kisi && (!x.bitis || x.bitis >= bugun())).map(x => ({ bag: x, kira: k.find(y => y.bag_id === x.id) })) }
/** Kiracının kendi bilgisi. Malikte ve aile bireyinde görünmez. */
export function KiraBilgim() {
  const { ben } = useOturum(), dr = useDaireler(), v = useVeri(benim(ben.kisi_id)); const [p, setP] = useState<{ bag: Satir; kira?: Satir } | null>(null)
  return <>{v.veri?.map(({ bag, kira }) => <Kart key={bag.id} baslik="Kira bilgilerim" alt={`${daireAdi(dr.bul.get(bag.daire_id))}. Sizden başka yalnızca yönetici görür.`} eylem={<Dugme tur={kira ? 'ikincil' : 'ana'} onClick={() => setP({ bag, kira })}>{kira ? 'Düzenle' : 'Bilgileri gir'}</Dugme>}>{kira ? <Bilgiler liste={[['Ev sahibi', kira.sahip_ad], ['Ev sahibinin telefonu', kira.sahip_telefon], ['Sözleşme başlangıcı', tarih(kira.baslangic)], ['Kira bitiş tarihi', <span key="b" className="flex flex-wrap items-center gap-2">{tarih(kira.bitis)}{sure(kira.bitis)}</span>], ...(kira.sahip_eposta ? [['Ev sahibinin e-postası', kira.sahip_eposta] as [string, string]] : []), ...(kira.notlar ? [['Sözleşme ayrıntısı', kira.notlar] as [string, string]] : [])]} /> : <p className="text-soluk">Ev sahibinizin adını, telefonunu ve kira bitiş tarihini girin.</p>}</Kart>)}
    {p && <KiraForm baslik="Kira bilgilerim" bag={p.bag.id} x={p.kira} kapat={() => setP(null)} sonra={v.yenile} />}</>
}
/** Ana ekranda: kira bilgisi eksik kiracıya hatırlatma */
export function KiraEksik() {
  const { ben } = useOturum(), v = useVeri(benim(ben.kisi_id)); const [p, setP] = useState(false), x = v.veri?.find(q => !q.kira)
  return <>{x && <Uyari ton="ana" eylem={<Dugme boy="kucuk" onClick={() => setP(true)}>Bilgileri gir</Dugme>}>Kira bilgileriniz eksik. Ev sahibinizi ve kira bitiş tarihini yazın; yalnızca yönetici görür.</Uyari>}{p && x && <KiraForm baslik="Kira bilgilerim" bag={x.bag.id} kapat={() => setP(false)} sonra={v.yenile} />}</>
}
/** Yönetici: bütün kiracılar, sözleşme ve ev sahibi bilgileriyle */
export function Kiracilar({ l }: { l: Satir[] }) {
  const v = useVeri(() => oku('kira_bilgileri')); const [p, setP] = useState<Satir | null>(null), [a, setA] = useState<Satir | null>(null)
  return <Kart dolgu={false} baslik="Kiracılar" alt="Sözleşme ve ev sahibi bilgilerini yalnızca siz görürsünüz"><Durumlu v={v}>{kb => { const s = l.filter(x => x.iliski === 'kiraci').map(x => ({ ...x, kira: kb.find(k => k.bag_id === x.id) }) as Satir)
    return <div className="pt-4"><Tablo satirlar={s} sayfa={100} tikla={setA} bos="Kayıtlı kiracı yok." disaAd="Kiracı listesi" suzgecler={[{ ad: 'Kira', secenekler: [{ deger: 'yakin', etiket: '30 gün içinde bitiyor' }, { deger: 'doldu', etiket: 'Süresi doldu' }, { deger: 'yok', etiket: 'Bilgi girilmedi' }], uyar: (x, f) => (f === 'yok' ? !x.kira : f === 'doldu' ? x.kira?.bitis < bugun() : x.kira?.bitis >= bugun() && x.kira.bitis <= gunEkle(bugun(), 30)) }]}
      kolonlar={[{ baslik: 'Daire No', deger: x => (cokBlok() ? daireKisa(x) : x.kapi_no) }, { baslik: 'Kiracı', deger: x => x.tamAd }, { baslik: 'Cep No', deger: x => x.telefon, hucre: x => <Telefon t={x.telefon} /> }, { baslik: 'Kira bitişi', deger: x => x.kira?.bitis, tur: 'tarih', hucre: x => <span className="inline-flex flex-wrap items-center gap-2">{x.kira ? tarih(x.kira.bitis) : 'Girilmedi'}{sure(x.kira?.bitis)}</span> }, { baslik: 'Başlangıç', deger: x => x.kira?.baslangic, tur: 'tarih', ekranYok: true }, { baslik: 'Ev sahibi', deger: x => x.kira?.sahip_ad, hucre: x => (x.kira ? <span className="flex flex-col">{x.kira.sahip_ad}<Telefon t={x.kira.sahip_telefon} /></span> : '–') }, { baslik: 'Ev sahibi telefonu', deger: x => x.kira?.sahip_telefon, ekranYok: true }, { baslik: 'Ev sahibi e-postası', deger: x => x.kira?.sahip_eposta, ekranYok: true }, { baslik: 'Sözleşme ayrıntısı', deger: x => x.kira?.notlar, ekranYok: true }]}
      islem={x => <Dugme boy="kucuk" onClick={() => setP(x)}>{x.kira ? 'Düzenle' : 'Bilgi gir'}</Dugme>} /></div> }}</Durumlu>{a && <Pencere baslik={a.tamAd} alt={daireKisa(a)} kapat={() => setA(null)} ayak={<Dugme tur="ana" onClick={() => { setP(a); setA(null) }}>{a.kira ? 'Düzenle' : 'Bilgi gir'}</Dugme>}><Bilgiler liste={[['Kiracının telefonu', <Telefon key="t" t={a.telefon} />], ['Kiracının e-postası', a.eposta || '–'], ['Sözleşme başlangıcı', tarih(a.kira?.baslangic)], ['Kira bitiş tarihi', <span key="b" className="flex flex-wrap items-center gap-2">{tarih(a.kira?.bitis)}{sure(a.kira?.bitis)}</span>], ['Ev sahibi', a.kira?.sahip_ad ?? 'Girilmedi'], ['Ev sahibinin telefonu', <Telefon key="s" t={a.kira?.sahip_telefon} />], ['Ev sahibinin e-postası', a.kira?.sahip_eposta || '–'], ['Sözleşme ayrıntısı', a.kira?.notlar || '–']]} /></Pencere>}{p && <KiraForm baslik={`${p.tamAd}: kira bilgileri`} bag={p.id} x={p.kira} kapat={() => setP(null)} sonra={v.yenile} />}</Kart>
}
