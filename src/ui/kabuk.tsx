import { Banknote, Bell, CalendarRange, Car, Boxes, Building2, CalendarClock, CircleUser, ClipboardList, DoorOpen, FileBarChart, Flame, Home, Inbox, Landmark, ListChecks, LogOut, Megaphone, Menu, MessageCircle, Package, ReceiptText, Settings, ShieldCheck, Trash2, UserRoundCheck, Users, Wallet, Wrench, X, CalendarDays, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ROL, zaman, type Satir } from '../lib/bicim'
import { useOturum } from '../lib/oturum'
import { cagir, DEMO, db, oku, useTazele, useVeri } from '../lib/veri'
import { bildirimEsitle } from '../lib/bildirim'
import { BildirimKarti } from './bildirim-izni'
import { Onay } from './form'
import { Bos, cx, Dugme, Pencere, SimgeDugme, useBildir } from './temel'

type M = [string, string, LucideIcon]
const MENU: Record<string, { baslik?: string; m: M[] }[]> = {
  yonetici: [{ m: [['/', 'Ana Ekran', Home], ['/daireler', 'Daireler', Building2], ['/sakinler', 'Sakinler', Users]] }, { baslik: 'Para', m: [['/aidat', 'Aidat ve Borç', Banknote], ['/kasa', 'Kasa ve Gider', Wallet], ['/raporlar', 'Raporlar', FileBarChart]] },
    { baslik: 'Günlük işler', m: [['/mesajlar', 'Mesajlar', MessageCircle], ['/misafir-girisi', 'Misafir Girişi', UserRoundCheck], ['/danisma', 'Danışma Çizelgesi', CalendarRange], ['/talepler', 'Arıza ve İstekler', Wrench], ['/istekler', 'Bildirilen İstekler', Inbox], ['/araclar', 'Araç Plakaları', Car], ['/operasyon', 'Kargo ve Olaylar', Package], ['/personel', 'Personel ve Vardiya', CalendarClock], ['/gorevler', 'Görevler', ClipboardList], ['/malzeme', 'Malzeme Listeleri', ListChecks], ['/isitma', 'Isıtma', Flame]] },
    { baslik: 'Yönetim', m: [['/duyurular', 'Duyurular', Megaphone], ['/kurul', 'Proje ve Genel Kurul', Landmark], ['/demirbas', 'Demirbaş ve Stok', Boxes], ['/ayarlar', 'Ayarlar', Settings]] }],
  guvenlik: [{ m: [['/', 'Ana Ekran', Home], ['/mesajlar', 'Mesajlar', MessageCircle], ['/misafir-girisi', 'Misafir Girişi', UserRoundCheck], ['/araclar', 'Araç Plakaları', Car], ['/operasyon', 'Kayıtlar', DoorOpen], ['/vardiyam', 'Vardiyam', CalendarClock], ['/talepler', 'Talepler', Wrench], ['/duyurular', 'Duyurular', Megaphone]] }],
  danisma: [{ m: [['/', 'Ana Ekran', Home], ['/mesajlar', 'Mesajlar', MessageCircle], ['/misafir-girisi', 'Misafir Girişi', UserRoundCheck], ['/danisma', 'Danışma Çizelgesi', CalendarRange], ['/talepler', 'Arıza ve İstekler', Wrench], ['/araclar', 'Araç Plakaları', Car], ['/operasyon', 'Kargo ve Olaylar', DoorOpen], ['/vardiyam', 'Vardiyam', CalendarClock], ['/islerim', 'İşlerim', ClipboardList], ['/qr', 'Giriş kodu ekranı', ShieldCheck], ['/duyurular', 'Duyurular', Megaphone]] }],
  kapici: [{ m: [['/', 'İşlerim', Home], ['/mesajlar', 'Mesajlar', MessageCircle], ['/talepler', 'Talepler', Wrench], ['/kazan', 'Kazan', Flame], ['/vardiyam', 'Vardiyam', CalendarClock], ['/malzeme', 'Malzeme', Boxes], ['/duyurular', 'Duyurular', Megaphone]] }],
  sakin: [{ m: [['/', 'Ana Ekran', Home], ['/mesajlar', 'Mesajlar', MessageCircle], ['/borcum', 'Borcum', Banknote], ['/talepler', 'Arıza ve İstek', Wrench], ['/araclar', 'Araçlarım', Car], ['/misafir', 'Misafir ve Kargo', Users], ['/duyurular', 'Duyurular', Megaphone], ['/giderlerim', 'Daire Giderlerim', ReceiptText]] }],
}
const ALT: Record<string, string[]> = { yonetici: ['/', '/aidat', '/personel', '/talepler'], guvenlik: ['/', '/misafir-girisi', '/vardiyam', '/talepler'], danisma: ['/', '/misafir-girisi', '/danisma', '/talepler'], kapici: ['/', '/talepler', '/kazan', '/vardiyam'], sakin: ['/', '/borcum', '/talepler', '/araclar'] }
const KISA: Record<string, string> = { '/': 'Ana', '/aidat': 'Aidat', '/personel': 'Vardiya', '/misafir-girisi': 'Misafir', '/danisma': 'Çizelge', '/talepler': 'Arıza', '/araclar': 'Araçlar' }

/** Yan menü düzeni 21st.dev Dashboard Shell'den uyarlandı: dar ekranda çekmece, etkin öğe beyaz zeminde. */
export function Kabuk({ children }: { children: ReactNode }) {
  const { ben, ayar, cik } = useOturum(); const [acik, setAcik] = useState(false), [bild, setBild] = useState(false); const [cevrim, setCevrim] = useState(navigator.onLine); const yer = useLocation(), git = useNavigate()
  const b = useVeri(() => oku('bildirimler', q => q.order('created_at', { ascending: false }), 50)); const okunmamis = (b.veri ?? []).filter(x => !x.okundu).length
  useEffect(() => { setAcik(false); window.scrollTo(0, 0); void b.yenile() }, [yer.pathname, yer.search]) // eslint-disable-line
  useEffect(() => { const c = document.documentElement.classList; c.toggle('calisan', ['guvenlik', 'danisma', 'kapici'].includes(ben.rol)); return () => c.remove('calisan') }, [ben.rol])
  useEffect(() => { const f = () => setCevrim(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); const o = () => void b.yenile(); addEventListener('bildirim-oku', o); const z = setInterval(() => document.visibilityState === 'visible' && b.yenile(), 60000); return () => { removeEventListener('online', f); removeEventListener('offline', f); removeEventListener('bildirim-oku', o); clearInterval(z) } }, []) // eslint-disable-line
  const gruplar = MENU[ben.rol].map((g, i) => ({ ...g, m: [...g.m.filter(x => x[0] !== '/giderlerim' || ben.giderlerim), ...(ayar.rezervasyon?.aktif && i === MENU[ben.rol].length - 1 && ['yonetici', 'danisma', 'sakin'].includes(ben.rol) ? [['/rezervasyon', 'Rezervasyon', CalendarDays] as M] : [])] })); const hepsi = gruplar.flatMap(g => g.m)
  const ac = async (x: Satir) => { setBild(false); await db.from('bildirimler').update({ okundu: true }).eq('id', x.id); void b.yenile(); const y = String(x.baglanti ?? '/'); ackapa(y) }
  const ackapa = (y: string) => { if (hepsi.some(m => m[0] === y.split('?')[0])) git(y) }
  const [hepsiniSil, setHS] = useState(false), { dene } = useBildir(), bildirimSil = async (id: string | null) => { await dene(() => cagir('bildirim_sil', { p_id: id })); await b.yenile() }
  useEffect(() => { void bildirimEsitle(ben.id); if (!('serviceWorker' in navigator)) return; const f = (e: MessageEvent) => { if (e.data === 'bildirim') void b.yenile(); else if (e.data?.git) ackapa(String(e.data.git)) }; navigator.serviceWorker.addEventListener('message', f); return () => navigator.serviceWorker.removeEventListener('message', f) }, [ben.id]) // eslint-disable-line
  const menu = (
    <nav aria-label="Ana menü" className="flex-1 overflow-y-auto px-2.5 py-3">{gruplar.map((g, i) => <div key={i} className={i ? 'mt-4' : ''}>{g.baslik && <h2 className="mb-1 px-3 text-sm font-medium text-soluk">{g.baslik}</h2>}<ul className="space-y-0.5">{g.m.map(([y, ad, S]) => <li key={y}>
      <NavLink end={y === '/'} to={y} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-kontrol px-3 font-medium lg:min-h-10', isActive ? 'bg-yuzey text-anametin shadow-[0_0_0_1px_var(--cizgi)]' : 'text-soluk hover:bg-yuzey2 hover:text-metin')}><S className="size-[18px] shrink-0" aria-hidden />{ad}</NavLink></li>)}</ul></div>)}{['sakin', 'yonetici'].includes(ben.rol) && <NobetMenu />}</nav>)
  const alt = (<div className="border-t p-2.5"><NavLink to="/hesabim" className="flex min-h-12 items-center gap-3 rounded-kontrol px-3 hover:bg-yuzey2"><CircleUser className="size-6 shrink-0 text-soluk" aria-hidden /><span className="min-w-0"><span className="block truncate font-semibold leading-tight">{ben.ad}</span><span className="text-sm text-soluk">{ROL[ben.rol]} · Hesabım</span></span></NavLink><button type="button" onClick={cik} className="flex min-h-11 w-full items-center gap-3 rounded-kontrol px-3 font-medium text-soluk hover:bg-yuzey2 hover:text-metin"><LogOut className="size-[18px]" aria-hidden />Çıkış yap</button></div>)
  const marka = <span className="flex min-w-0 items-center gap-2.5"><img src="./simge.svg" alt="" className="size-8 rounded-lg" /><span className="truncate font-bold">{ben.site_ad}</span></span>
  return (
    <div className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <a href="#icerik" onClick={e => { e.preventDefault(); document.getElementById('icerik')?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-yuzey focus:p-3">İçeriğe geç</a>
      <aside className="yazdirma sticky top-0 hidden h-dvh flex-col border-r lg:flex"><div className="flex h-16 items-center px-5">{marka}</div>{menu}{alt}</aside>
      {acik && <Cekmece kapat={() => setAcik(false)}><div className="flex h-16 items-center justify-between pl-5 pr-2">{marka}<SimgeDugme etiket="Menüyü kapat" simge={X} onClick={() => setAcik(false)} /></div>{menu}{alt}</Cekmece>}
      <div className="min-w-0">
        <header className="yazdirma sticky top-0 z-20 box-content flex h-14 items-center gap-2 border-b bg-zemin px-4 pt-[env(safe-area-inset-top)] lg:h-16 lg:border-0 lg:px-8"><span className="min-w-0 flex-1 lg:invisible">{marka}</span>{DEMO && <span className="rounded-md bg-uyariacik px-2 py-0.5 text-sm font-semibold text-uyari">DEMO</span>}
          <button type="button" onClick={() => setBild(true)} aria-label={`Bildirimler, ${okunmamis} okunmamış`} className="relative grid size-11 place-items-center rounded-kontrol hover:bg-yuzey2"><Bell className="size-5" aria-hidden />{okunmamis > 0 && <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-kotu px-1 text-center text-[12px] font-bold leading-5 text-zemin">{okunmamis > 9 ? '9+' : okunmamis}</span>}</button></header>
        {!cevrim && <p role="alert" className="bg-uyariacik px-4 py-2 text-center font-semibold text-uyari">İnternet bağlantısı yok. Yazdıklarınız kaybolmaz ama bağlantı gelene kadar kayıt yapılamaz.</p>}
        <main id="icerik" tabIndex={-1} className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 outline-none lg:px-8 lg:pb-12 lg:pt-1">{yer.pathname === '/' && <BildirimKarti />}{children}</main>
      </div>
      <nav aria-label="Hızlı menü" className="yazdirma fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t bg-yuzey pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:hidden">
        {ALT[ben.rol].map(y => { const [, ad, S] = hepsi.find(m => m[0] === y)!; return <NavLink key={y} end={y === '/'} to={y} className={({ isActive }) => cx('flex min-h-16 flex-col items-center justify-center gap-1 text-[13px] font-medium', isActive ? 'text-anametin' : 'text-soluk')}>{({ isActive }) => <><span className={cx('rounded-lg px-3.5 py-0.5', isActive && 'bg-anaacik')}><S className="size-6" aria-hidden /></span>{KISA[y] ?? ad}</>}</NavLink> })}
        <button type="button" onClick={() => setAcik(true)} className="flex min-h-16 flex-col items-center justify-center gap-1 text-[13px] font-medium text-soluk"><span className="py-0.5"><Menu className="size-6" aria-hidden /></span>Menü</button>
      </nav>
      {bild && <Pencere baslik="Bildirimler" kapat={() => setBild(false)} ayak={!!b.veri?.length && <><Dugme onClick={() => setHS(true)}>Tümünü sil</Dugme>{okunmamis > 0 && <Dugme onClick={async () => { await db.from('bildirimler').update({ okundu: true }).eq('okundu', false); void b.yenile() }}>Tümünü okundu yap</Dugme>}</>}>
        {!b.veri?.length ? <Bos baslik="Bildiriminiz yok." /> : <ul className="-m-5 divide-y">{b.veri.map(x => <li key={x.id} className={cx('flex items-start', !x.okundu && 'bg-anaacik/50')}><button type="button" onClick={() => ac(x)} className="block min-w-0 flex-1 py-3 pl-5 pr-2 text-left [overflow-wrap:anywhere] hover:bg-yuzey2"><span className={x.okundu ? '' : 'font-bold'}>{x.baslik}</span>{x.metin && <span className="block text-soluk">{x.metin}</span>}<span className="text-sm text-soluk">{zaman(x.created_at)}</span></button><span className="p-2"><SimgeDugme etiket={`Bildirimi sil: ${x.baslik}`} simge={Trash2} onClick={() => void bildirimSil(x.id)} /></span></li>)}</ul>}
      </Pencere>}
      {hepsiniSil && <Onay baslik="Bütün bildirimleri sil" dugme="Tümünü sil" is={() => cagir('bildirim_sil', { p_id: null })} kapat={() => setHS(false)} sonra={b.yenile}>Okumadıklarınız dahil bütün bildirimleriniz silinecek.</Onay>}
    </div>
  )
}
/** Menünün altında o anki nöbetçi; dokununca mesaj ekranı açılır */
function NobetMenu() {
  const v = useVeri(() => cagir<Satir[]>('nobetci')); useTazele(v.yenile); const yer = useLocation(); if (!v.veri?.length) return null
  const c = 'flex min-h-11 items-center gap-3 rounded-kontrol px-3 py-1.5 font-semibold', N = ({ x }: { x: Satir }) => <><UserRoundCheck className="size-[18px] shrink-0 text-iyi" aria-hidden /><span className="min-w-0 flex-1 truncate">{x.ad}</span></>
  return <div className="mt-4 border-t pt-4"><h2 className="mb-1 px-3 text-sm font-medium text-soluk">Nöbetçi</h2><ul>{v.veri.map(x => { const y = '/mesajlar?kisi=' + x.kullanici_id; return <li key={x.ad}>{x.kullanici_id ? <Link to={y} aria-label={`Nöbetçi ${x.ad}, mesaj yaz`} className={cx(c, yer.pathname + yer.search === y ? 'bg-yuzey text-anametin shadow-[0_0_0_1px_var(--cizgi)]' : 'hover:bg-yuzey2')}><N x={x} /><MessageCircle className="size-4 shrink-0 text-soluk" aria-hidden /></Link> : <span className={c} title="Uygulama hesabı yok, mesaj gönderilemez"><N x={x} /></span>}</li> })}</ul></div>
}
function Cekmece({ children, kapat }: { children: ReactNode; kapat: () => void }) {
  const [d, setD] = useState<HTMLDialogElement | null>(null)
  useEffect(() => { d?.showModal() }, [d])
  return <dialog ref={setD} aria-label="Menü" onCancel={kapat} onClick={e => e.target === d && kapat()} className="m-0 h-dvh max-h-none w-[min(300px,86vw)] flex-col bg-zemin p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] open:flex">{children}</dialog>
}
