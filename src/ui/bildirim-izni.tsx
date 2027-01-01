import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { bildirimAc, bildirimAcikMi, bildirimKapat, destek, secim, secimYaz } from '../lib/bildirim'
import { useOturum } from '../lib/oturum'
import { Dugme, IsDugme, Kart, Rozet } from './temel'

const IOS = 'iPhone ve iPad’de önce uygulamayı ana ekrana ekleyin: Safari’de Paylaş düğmesine dokunun, “Ana Ekrana Ekle”yi seçin ve uygulamayı oradan açın. Sonra bildirimleri açabilirsiniz.'
const Halka = () => <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-dashed border-ana bg-anaacik text-anametin"><Bell className="size-5" /></span>
/** Ana ekrandaki izin kartı. Düzen: 21st.dev Push Permission'dan (f0rextasy, MIT) uyarlandı. */
export function BildirimKarti() {
  const { ben } = useOturum(); const [g, setG] = useState(false), d = destek()
  useEffect(() => { const s = secim(ben.id); setG((d === 'var' || d === 'ios') && s !== 'acik' && s !== 'kapali' && !(Number(s) > Date.now())) }, [ben.id, d])
  if (!g) return null
  return <section aria-label="Telefon bildirimleri" className="mb-5 flex flex-wrap items-center gap-4 rounded-kart border bg-yuzey p-4 sm:px-5"><Halka /><div className="min-w-0 flex-1 basis-60"><h2 className="font-semibold">Duyurular telefonunuza gelsin mi?</h2><p className="text-soluk">{d === 'ios' ? IOS : 'Yeni duyuru, anket ve size ait haberler uygulama kapalıyken de bildirilir.'}</p></div>
    <div className="flex gap-2">{d === 'var' && <IsDugme tur="ana" is={() => bildirimAc(ben.id)} basari="Bildirimler açıldı." sonra={() => setG(false)}>Bildirimleri aç</IsDugme>}<Dugme onClick={() => { secimYaz(ben.id, String(Date.now() + 14 * 864e5)); setG(false) }}>{d === 'ios' ? 'Tamam' : 'Sonra'}</Dugme></div></section>
}
export function BildirimAyari() {
  const { ben } = useOturum(); const [a, setA] = useState<boolean | null>(null), d = destek(), bak = () => { void bildirimAcikMi(ben.id).then(setA) }; useEffect(bak, [ben.id]) // eslint-disable-line
  return <Kart baslik="Telefon bildirimleri" alt="Duyuru, anket ve size ait haberler bu cihaza gelir">{d === 'ios' ? <p>{IOS}</p> : d === 'yok' ? <p>Bu tarayıcı bildirimleri desteklemiyor.</p> : d === 'engelli' ? <p>Bu siteye bildirim izni kapalı. Tarayıcınızın site ayarlarından bildirime izin verip sayfayı yenileyin.</p>
    : a === null ? null : a ? <div className="flex flex-wrap items-center gap-3"><Rozet d="aktif">Açık</Rozet><IsDugme is={() => bildirimKapat(ben.id)} basari="Bu cihazda bildirimler kapandı." sonra={bak}>Kapat</IsDugme></div> : <IsDugme tur="ana" simge={Bell} is={() => bildirimAc(ben.id)} basari="Bildirimler açıldı." sonra={bak}>Bildirimleri aç</IsDugme>}</Kart>
}
