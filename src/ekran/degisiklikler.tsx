import { useState } from 'react'
import { daireKisa, ILISKI, ROL, zaman, type Satir } from '../lib/bicim'
import { Telefon, useRehber } from '../lib/ortak'
import { cagir, oku, useVeri } from '../lib/veri'
import { Gerekce, Onay } from '../ui/form'
import { Dugme, IsDugme, Kart, Rozet, Uyari } from '../ui/temel'

export const GONDERILDI = 'Yönetici onayına gönderildi.'
const arac = (x: Satir) => [x.plaka, x.aciklama].filter(Boolean).join(', ')
const ozet = (x: Satir) => x.tur === 'telefon' ? `Telefon: ${x.eski.telefon ?? 'yok'} → ${x.yeni.telefon}` : x.tur === 'arac_ekle' ? `Araç ekleme: ${arac(x.yeni)}` : x.tur === 'arac_sil' ? `Araç silme: ${arac(x.eski)}` : `Araç değişikliği: ${arac(x.eski)} → ${arac(x.yeni)}`

/** Yönetici: sakin ve danışmanın istediği değişiklikler. Onaylanmadan hiçbiri uygulanmaz. */
export function OnayBekleyenler({ sonra }: { sonra: () => void }) {
  const r = useRehber(), v = useVeri(() => oku('bilgi_degisiklik_talepleri', q => q.eq('durum', 'bekliyor').order('created_at'))); const [red, setRed] = useState<Satir | null>(null)
  const bitti = () => { void v.yenile(); sonra() }
  if (v.hata) return <div className="mb-5"><Uyari ton="kotu">{v.hata}</Uyari></div>
  if (!v.veri?.length) return null
  return <div className="mb-5"><Kart dolgu={false} baslik={`Onay bekleyen değişiklikler (${v.veri.length})`} alt="Siz onaylamadan hiçbiri uygulanmaz"><ul className="mt-3 divide-y border-t">{v.veri.map(x => { const d = r.bul.get(x.daire_id); return <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"><div className="min-w-0"><p className="font-semibold">{ozet(x)}</p><p className="text-sm text-soluk">{[d && daireKisa(d), x.isteyen, zaman(x.created_at)].filter(Boolean).join(' · ')}</p></div><div className="flex gap-2"><IsDugme tur="ana" is={() => cagir('degisiklik_karar', { p_id: x.id, p_onay: true })} basari="Onaylandı ve uygulandı." sonra={bitti}>Onayla</IsDugme><Dugme onClick={() => setRed(x)}>Reddet</Dugme></div></li> })}</ul></Kart>
    {red && <Gerekce baslik="Değişikliği reddet" alt="Yazdığınız neden, talebi açan kişiye bildirilir." is={n => cagir('degisiklik_karar', { p_id: red.id, p_onay: false, p_not: n })} kapat={() => setRed(null)} sonra={bitti} />}</div>
}
/** Sakin ve danışma: kendi açtığı talepler */
export function Taleplerim({ telefon, surum }: { telefon?: boolean; surum?: unknown }) {
  const v = useVeri(() => oku('bilgi_degisiklik_talepleri', q => q.in('durum', ['bekliyor', 'reddedildi']).order('created_at', { ascending: false })), [surum])
  const l = (v.veri ?? []).filter(x => (x.tur === 'telefon') === !!telefon && (x.durum === 'bekliyor' || Date.now() - Date.parse(x.karar_zamani) < 14 * 864e5))
  if (!l.length) return null
  return <div className="mt-5"><Kart dolgu={false} baslik="Taleplerim"><ul className="mt-3 divide-y border-t">{l.map(x => <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"><div className="min-w-0"><p className="font-semibold">{ozet(x)}</p>{x.karar_notu && <p className="text-soluk">{x.karar_notu}</p>}</div><div className="flex items-center gap-2"><Rozet d={x.durum}>{x.durum === 'bekliyor' ? 'Onay bekliyor' : 'Onaylanmadı'}</Rozet>{x.durum === 'bekliyor' && <IsDugme boy="kucuk" is={() => cagir('degisiklik_geri_cek', { p_id: x.id })} basari="Talep geri çekildi." sonra={v.yenile}>Geri çek</IsDugme>}</div></li>)}</ul></Kart></div>
}
/** Yönetici: kendi kaydını yapan sakin ve personel. Onaylanmadan hesap çalışmaz. */
export function Basvurular({ sonra }: { sonra: () => void }) {
  const v = useVeri(() => cagir<Satir[]>('basvurular')); const [red, setRed] = useState<Satir | null>(null); const bitti = () => { void v.yenile(); sonra() }
  if (v.hata) return <div className="mb-5"><Uyari ton="kotu">{v.hata}</Uyari></div>
  if (!v.veri?.length) return null
  return <div className="mb-5"><Kart dolgu={false} baslik={`Kayıt başvuruları (${v.veri.length})`} alt="Onaylamadan hesap çalışmaz. Tanımadığınız kişiyi onaylamadan önce arayın; telefonun ona ait olduğu otomatik doğrulanmaz."><ul className="mt-3 divide-y border-t">{v.veri.map(x => <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"><div className="min-w-0"><p className="font-semibold">{x.ad} <span className="font-normal text-soluk">{x.rol === 'sakin' ? `${daireKisa(x)}, ${ILISKI[x.iliski]}` : ROL[x.rol]}</span></p><p className="flex flex-wrap items-center gap-x-3"><Telefon t={x.telefon} /><span className="text-sm text-soluk">{zaman(x.zaman)}</span></p>
    <p className={'text-sm ' + (x.eslesen ? 'text-iyi' : 'text-uyari')}>{x.eslesen ? `Telefonu listenizde ${x.eslesen} adına kayıtlı.` : x.rol === 'sakin' ? `Bu telefon dairenin kayıtlarında yok.${x.dairedekiler ? ` Dairede kayıtlı: ${x.dairedekiler}.` : ' Dairede kayıtlı kimse yok.'} Onaylarsanız sakin olarak eklenir.` : 'Bu telefonla personel kartı yok. Önce Personel kartlarında telefonu düzeltin.'}</p></div>
    <div className="flex gap-2"><IsDugme tur="ana" is={() => cagir('basvuru_karar', { p_id: x.id, p_onay: true })} basari={`${x.ad} artık giriş yapabilir.`} sonra={bitti}>Onayla</IsDugme><Dugme onClick={() => setRed(x)}>Reddet</Dugme></div></li>)}</ul></Kart>
    {red && <Onay baslik="Başvuruyu reddet" dugme="Reddet" is={() => cagir('basvuru_karar', { p_id: red.id, p_onay: false })} kapat={() => setRed(null)} sonra={bitti}>{red.ad} adlı kişinin başvurusu ve yazdığı bilgiler silinecek.</Onay>}</div>
}
