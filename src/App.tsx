import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ayarEksik } from './lib/veri'
import { useOturum } from './lib/oturum'
import { Bos, Dugme, Uyari, Yukleme } from './ui/temel'
import { Kabuk } from './ui/kabuk'
import { Aydinlatma, GirisEkrani, KodEkrani } from './ekran/giris'

const t = (f: () => Promise<any>, ad: string) => lazy(() => f().then(m => ({ default: m[ad] as ComponentType })))
const Ana: Record<string, ComponentType> = { yonetici: t(() => import('./ekran/ana-yonetici'), 'AnaYonetici'), guvenlik: t(() => import('./ekran/personel-panel'), 'AnaGuvenlik'), danisma: t(() => import('./ekran/personel-panel'), 'AnaDanisma'), kapici: t(() => import('./ekran/personel-panel'), 'AnaKapici'), sakin: t(() => import('./ekran/sakin'), 'AnaSakin') }
const Talepler = t(() => import('./ekran/talepler'), 'Talepler'), Duyurular = t(() => import('./ekran/duyurular'), 'Duyurular'), Hesabim = t(() => import('./ekran/hesabim'), 'Hesabim'), Vardiyam = t(() => import('./ekran/personel-panel'), 'Vardiyam'), Operasyon = t(() => import('./ekran/operasyon'), 'Operasyon'), MisafirGirisi = t(() => import('./ekran/misafir-girisi'), 'MisafirGirisi'), Danisma = t(() => import('./ekran/danisma'), 'Danisma'), Araclar = t(() => import('./ekran/araclar'), 'Araclar'), Rezervasyon = t(() => import('./ekran/rezervasyon'), 'Rezervasyon'), Mesajlar = t(() => import('./ekran/mesajlar'), 'Mesajlar')
const YOLLAR: Record<string, [string, ComponentType][]> = {
  yonetici: [['mesajlar', Mesajlar], ['istekler', t(() => import('./ekran/talepler'), 'Istekler')], ['sakinler', t(() => import('./ekran/sakinler'), 'Sakinler')], ['daireler', t(() => import('./ekran/daireler'), 'Daireler')], ['aidat', t(() => import('./ekran/aidat'), 'Aidat')], ['kasa', t(() => import('./ekran/kasa'), 'Kasa')], ['isitma', t(() => import('./ekran/isitma'), 'Isitma')], ['personel', t(() => import('./ekran/personel'), 'Personel')], ['gorevler', t(() => import('./ekran/gorevler'), 'Gorevler')], ['talepler', Talepler], ['operasyon', Operasyon], ['misafir-girisi', MisafirGirisi], ['danisma', Danisma], ['araclar', Araclar], ['duyurular', Duyurular], ['kurul', t(() => import('./ekran/kurul'), 'Kurul')], ['demirbas', t(() => import('./ekran/demirbas'), 'Demirbas')], ['malzeme', t(() => import('./ekran/malzeme'), 'Malzeme')], ['raporlar', t(() => import('./ekran/raporlar'), 'Raporlar')], ['ayarlar', t(() => import('./ekran/ayarlar'), 'Ayarlar')], ['rezervasyon', Rezervasyon]],
  guvenlik: [['mesajlar', Mesajlar], ['misafir-girisi', MisafirGirisi], ['araclar', Araclar], ['vardiyam', Vardiyam], ['operasyon', Operasyon], ['talepler', Talepler], ['duyurular', Duyurular]],
  danisma: [['mesajlar', Mesajlar], ['misafir-girisi', MisafirGirisi], ['danisma', Danisma], ['araclar', Araclar], ['vardiyam', Vardiyam], ['operasyon', Operasyon], ['talepler', Talepler], ['duyurular', Duyurular], ['rezervasyon', Rezervasyon], ['islerim', t(() => import('./ekran/gorevler'), 'Islerim')], ['qr', t(() => import('./ekran/personel-panel'), 'QrEkrani')]],
  kapici: [['mesajlar', Mesajlar], ['vardiyam', Vardiyam], ['islerim', t(() => import('./ekran/gorevler'), 'Islerim')], ['talepler', Talepler], ['kazan', t(() => import('./ekran/isitma'), 'KazanDairesi')], ['malzeme', t(() => import('./ekran/malzeme'), 'Malzeme')], ['duyurular', Duyurular]],
  sakin: [['mesajlar', Mesajlar], ['araclar', Araclar], ['borcum', t(() => import('./ekran/sakin'), 'Borcum')], ['talepler', Talepler], ['misafir', t(() => import('./ekran/sakin'), 'Misafir')], ['duyurular', Duyurular], ['giderlerim', t(() => import('./ekran/giderlerim'), 'Giderlerim')], ['rezervasyon', Rezervasyon]],
}
class HataSiniri extends Component<{ children: ReactNode }, { h?: Error }> { state: { h?: Error } = {}; static getDerivedStateFromError(h: Error) { return { h } } render() { return this.state.h ? <Bos baslik="Bu ekran açılamadı." eylem={<Dugme tur="ana" onClick={() => location.reload()}>Yeniden yükle</Dugme>}>Uygulama güncellenmiş veya bağlantı kopmuş olabilir. Sayfayı yeniden yükleyin.</Bos> : this.props.children } }

export default function App() {
  const o = useOturum()
  if (ayarEksik) return <Orta><Uyari baslik="Kurulum tamamlanmamış">Supabase adresi ve herkese açık anahtar tanımlı değil. KURULUM.md dosyasındaki 5. adımı uygulayın.</Uyari></Orta>
  if (o.durum === 'bekle') return <Orta><Yukleme /></Orta>
  if (o.durum === 'hata') return <Orta><Uyari ton="kotu" eylem={<Dugme boy="kucuk" onClick={o.tazele}>Tekrar dene</Dugme>}>{o.hata}</Uyari><p className="mt-5 text-center text-soluk">Sorun sürerse çıkış yapıp yeniden girin.</p><Dugme className="mt-2" onClick={o.cik}>Çıkış yap</Dugme></Orta>
  if (o.durum === 'giris') return <GirisEkrani />
  if (o.durum === 'kod') return <KodEkrani />
  if (o.durum === 'kapali') return <Orta><Bos baslik="Bu hesap kullanıma açık değil." eylem={<Dugme onClick={o.cik}>Çıkış yap</Dugme>}>Hesabınız kapatılmış veya henüz tanımlanmamış olabilir. Site yönetimine başvurun.</Bos></Orta>
  if (o.ben.yasal_eksik) return <Aydinlatma />
  const A = Ana[o.ben.rol]
  return <Kabuk><HataSiniri><Suspense fallback={<Yukleme />}><Routes><Route path="/" element={<A />} />{[...YOLLAR[o.ben.rol], ['hesabim', Hesabim] as const].map(([y, E]) => <Route key={y} path={'/' + y} element={<E />} />)}<Route path="*" element={<Navigate to="/" replace />} /></Routes></Suspense></HataSiniri></Kabuk>
}
const Orta = ({ children }: { children: ReactNode }) => <main className="mx-auto grid min-h-dvh max-w-md content-center p-5">{children}</main>
