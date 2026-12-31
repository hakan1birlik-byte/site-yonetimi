import { ArrowLeft, ChevronRight, ConciergeBell, House, Wrench, type LucideIcon } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ILISKI, secenek, type Satir } from '../lib/bicim'
import { useOturum } from '../lib/oturum'
import { cagir, db, hatirlaAyarla, hatirlaniyor, hataMetni, hesapIslemi, useVeri } from '../lib/veri'
import { FormAlani } from '../ui/form'
import { Alan, cx, Dugme, IsDugme, Pencere, Uyari, Yukleme } from '../ui/temel'

const Cerceve = ({ baslik, alt, geri, children }: { baslik: string; alt?: string; geri?: string; children: ReactNode }) => (
  <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 px-5 py-10"><div>{geri && <Link to={geri} className="-ml-1 mb-4 inline-flex min-h-11 items-center gap-1.5 font-medium text-anametin"><ArrowLeft className="size-4" aria-hidden />Geri</Link>}<img src="./simge.svg" alt="" className="mb-5 size-14 rounded-[14px]" /><h1 className="text-3xl font-bold">{baslik}</h1>{alt && <p className="mt-1 text-soluk">{alt}</p>}</div>{children}</main>)

type Ekran = 'sakin' | 'danisma' | 'kapici'
const EKRAN: Record<Ekran, { ad: string; alt: string; S: LucideIcon }> = {
  sakin: { ad: 'Daire sakini', alt: 'Aidat, arıza, araç ve misafir', S: House },
  danisma: { ad: 'Danışma görevlisi', alt: 'Danışma ve güvenlik personeli', S: ConciergeBell },
  kapici: { ad: 'Kapıcı', alt: 'İşler, arızalar ve kazan dairesi', S: Wrench },
}
const saklanan = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const sakla = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* depolama kapalı */ } }
const baglanti = 'font-medium text-anametin underline underline-offset-4'

/** Adrese göre: #/giris/sakin, #/kayit/kapici … Adres yoksa seçim ekranı; hatırlanan cihazda son ekran açılır */
export function GirisEkrani() {
  const [, tur, e] = useLocation().pathname.split('/')
  if (tur === 'giris' && e === 'yonetici') return <Eposta />
  if (e in EKRAN && tur === 'giris') return <TelefonGiris key={e} e={e as Ekran} />
  if (e in EKRAN && tur === 'kayit') return <Kayit key={e} e={e as Ekran} />
  const son = saklanan('giris-ekran'); if (tur !== 'giris' && son in EKRAN) return <Navigate to={'/giris/' + son} replace />
  return <Cerceve baslik={document.title} alt="Nasıl giriş yapacaksınız?"><ul className="space-y-3">{(Object.keys(EKRAN) as Ekran[]).map(k => { const { ad, alt, S } = EKRAN[k]; return <li key={k}><Link to={'/giris/' + k} className="flex min-h-20 items-center gap-4 rounded-kart border bg-yuzey px-4 py-3 hover:bg-yuzey2"><span className="grid size-12 shrink-0 place-items-center rounded-lg bg-anaacik text-anametin"><S className="size-6" aria-hidden /></span><span className="min-w-0 flex-1"><span className="block text-lg font-semibold">{ad}</span><span className="block text-soluk">{alt}</span></span><ChevronRight className="size-5 shrink-0 text-soluk" aria-hidden /></Link></li> })}</ul><p className="text-center"><Link to="/giris/yonetici" className={cx(baglanti, 'inline-flex min-h-11 items-center')}>Yönetici girişi</Link></p></Cerceve>
}
const Hatirla = ({ v, yaz }: { v: boolean; yaz: (v: boolean) => void }) => <FormAlani a={{ ad: 'hatirla', etiket: 'Beni hatırla', tur: 'onay', ipucu: 'Ortak kullanılan bilgisayarda işaretlemeyin.' }} deger={v} yaz={yaz} />
function Unuttum() { const [a, setA] = useState(false); return <><button type="button" className={cx(baglanti, 'min-h-11')} onClick={() => setA(!a)}>Şifremi unuttum</button>{a && <Uyari ton="ana">Site yönetimini arayın. Yönetici size yeni bir geçici şifre verir.</Uyari>}</> }

function TelefonGiris({ e }: { e: Ekran }) {
  const { tazele } = useOturum(); const onceki = saklanan('giris-tel'); const [d, setD] = useState<Satir>({ telefon: onceki, sifre: '', hatirla: !!onceki }), [h, setH] = useState(''), [b, setB] = useState(false); const yaz = (k: string) => (v: any) => setD(x => ({ ...x, [k]: v }))
  const gir = async (o: FormEvent) => {
    o.preventDefault(); if (!d.telefon.trim() || !d.sifre) return setH('Telefon numaranızı ve şifrenizi yazın.'); setB(true); setH('')
    const once = hatirlaniyor()
    try {
      const j = await hesapIslemi({ islem: 'giris', telefon: d.telefon, sifre: d.sifre, ekran: e }); hatirlaAyarla(d.hatirla)
      const { error } = await db.auth.setSession(j); if (error) throw error
      sakla('giris-ekran', d.hatirla ? e : null); sakla('giris-tel', d.hatirla ? d.telefon.trim() : null); location.hash = '#/'; await tazele()
    } catch (x) { hatirlaAyarla(once); setH(hataMetni(x)) } setB(false)
  }
  return <Cerceve baslik={EKRAN[e].ad} alt={document.title} geri="/giris"><form onSubmit={gir} className="space-y-4" noValidate>
    {h && <Uyari ton="kotu">{h}</Uyari>}
    <Alan etiket="Cep telefonu">{p => <input {...p} className="girdi min-h-12!" type="tel" inputMode="tel" autoComplete="username" placeholder="05xx xxx xx xx" value={d.telefon} onChange={x => yaz('telefon')(x.target.value)} />}</Alan>
    <Alan etiket="Şifre">{p => <input {...p} className="girdi min-h-12!" type="password" autoComplete="current-password" value={d.sifre} onChange={x => yaz('sifre')(x.target.value)} />}</Alan>
    <Hatirla v={d.hatirla} yaz={yaz('hatirla')} />
    <Dugme type="submit" tur="ana" boy="buyuk" bekliyor={b} className="w-full">Giriş yap</Dugme><Unuttum />
    <div className="border-t pt-4"><p className="mb-2">Hesabınız yok mu?</p><Link to={'/kayit/' + e} className="flex min-h-12 items-center justify-center rounded-kontrol border border-cizgikoyu/60 font-semibold hover:bg-yuzey2">Kayıt ol</Link></div>
  </form><MetinBaglantilari rol={e} /></Cerceve>
}
function Eposta() {
  const { tazele } = useOturum(); const [e, setE] = useState(''), [s, setS] = useState(''), [hat, setHat] = useState(false), [h, setH] = useState(''), [b, setB] = useState(false)
  const gir = async (o: FormEvent) => {
    o.preventDefault(); if (!e.trim() || !s) return setH('E-posta ve şifrenizi yazın.'); setB(true); setH(''); const once = hatirlaniyor(); hatirlaAyarla(hat)
    const { error } = await db.auth.signInWithPassword({ email: e.trim(), password: s })
    if (error) { hatirlaAyarla(once); setB(false); return setH(/banned/i.test(error.message) ? 'Bu hesap kapatılmış. Site yönetimine başvurun.' : /invalid/i.test(error.message) ? 'E-posta veya şifre hatalı. Kontrol edip tekrar deneyin.' : /rate|many/i.test(error.message) ? 'Çok fazla deneme yapıldı. Birkaç dakika bekleyin.' : hataMetni(error)) }
    location.hash = '#/'; await tazele(); setB(false)
  }
  return <Cerceve baslik="Yönetici girişi" alt={document.title} geri="/giris"><form onSubmit={gir} className="space-y-4" noValidate>
    {h && <Uyari ton="kotu">{h}</Uyari>}
    <Alan etiket="E-posta">{p => <input {...p} className="girdi min-h-12!" type="email" autoComplete="username" value={e} onChange={x => setE(x.target.value)} />}</Alan>
    <Alan etiket="Şifre">{p => <input {...p} className="girdi min-h-12!" type="password" autoComplete="current-password" value={s} onChange={x => setS(x.target.value)} />}</Alan>
    <Hatirla v={hat} yaz={setHat} /><Dugme type="submit" tur="ana" boy="buyuk" bekliyor={b} className="w-full">Giriş yap</Dugme>
  </form></Cerceve>
}

// ---- Yasal metinler ----
type Metin = { aydinlatma: string; aydinlatma_surum: string; kosullar: string; kosullar_surum: string }
type Belge = 'aydinlatma' | 'kosullar'
const BELGE: Record<Belge, string> = { aydinlatma: 'Kişisel veri aydınlatma metni', kosullar: 'Kullanım koşulları' }
const useMetin = (rol: string) => useVeri(() => cagir<Metin>('yasal_metinler', { p_rol: rol }), [rol])
const Oku = ({ m, b, kapat }: { m: Metin; b: Belge; kapat: () => void }) => <Pencere genis baslik={BELGE[b]} kapat={kapat} ayak={<Dugme tur="ana" onClick={kapat}>Kapat</Dugme>}><p className="whitespace-pre-line leading-relaxed">{m[b]}</p></Pencere>
export function MetinBaglantilari({ rol }: { rol: string }) {
  const v = useMetin(rol); const [b, setB] = useState<Belge | null>(null); if (!v.veri) return null
  return <><p className="flex flex-wrap gap-x-5 text-sm">{(Object.keys(BELGE) as Belge[]).map(k => <button key={k} type="button" className={cx(baglanti, 'min-h-11')} onClick={() => setB(k)}>{BELGE[k]}</button>)}</p>{b && <Oku m={v.veri} b={b} kapat={() => setB(null)} />}</>
}
/** İki ayrı metin, iki ayrı beyan. Aydınlatma için kabul veya rıza istenmez; kutucuklar boş gelir. */
function Kutucuklar({ m, d, yaz, hata }: { m: Metin; d: Satir; yaz: (k: Belge, v: boolean) => void; hata?: boolean }) {
  const [b, setB] = useState<Belge | null>(null)
  const satir = (k: Belge, beyan: string) => <div className={cx('rounded-kart border p-4', hata && !d[k] && 'border-kotu')}><div className="mb-1 flex flex-wrap items-center justify-between gap-x-3"><h2 className="font-semibold">{BELGE[k]}</h2><button type="button" className={cx(baglanti, 'min-h-11')} aria-label={BELGE[k] + ' oku'} onClick={() => setB(k)}>Metni oku</button></div><label className="flex min-h-11 items-start gap-3 py-1.5"><input type="checkbox" checked={!!d[k]} aria-invalid={(hata && !d[k]) || undefined} onChange={e => yaz(k, e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-(--ana)" /><span>{beyan}</span></label></div>
  return <div className="space-y-3">{satir('aydinlatma', 'Aydınlatma metnini okudum ve anladım.')}{satir('kosullar', 'Kullanım koşullarını okudum, kabul ediyorum.')}{hata && (!d.aydinlatma || !d.kosullar) && <p role="alert" className="text-sm text-kotu">Metinleri okuyup iki kutucuğu da işaretleyin.</p>}{b && <Oku m={m} b={b} kapat={() => setB(null)} />}</div>
}
function Kayit({ e }: { e: Ekran }) {
  const v = useMetin(e); const [d, setD] = useState<Satir>({ ad: '', soyad: '', telefon: '', daire_no: '', iliski: '', sifre: '', sifre2: '' }), [h, setH] = useState<Record<string, string>>({}), [genel, setG] = useState(''), [b, setB] = useState(false), [bitti, setBitti] = useState(false); const yaz = (k: string, x: any) => { setD(y => ({ ...y, [k]: x })); setH(y => (y[k] ? { ...y, [k]: '' } : y)) }
  const alan = (ad: string, etiket: string, ek: Satir = {}) => <FormAlani a={{ ad, etiket, zorunlu: true, ...ek }} deger={d[ad]} yaz={x => yaz(ad, x)} hata={h[ad] || undefined} />
  const gonder = async (o: FormEvent) => {
    o.preventDefault(); if (b || !v.veri) return; const y: Record<string, string> = {}
    for (const k of ['ad', 'soyad', 'telefon', ...(e === 'sakin' ? ['daire_no', 'iliski'] : [])]) if (!d[k].trim()) y[k] = 'Bu alanı doldurun.'
    if (d.telefon && !/^(00)?(90)?0?5\d{9}$/.test(d.telefon.replace(/\D/g, ''))) y.telefon = 'Örnek: 0532 123 45 67'
    if (d.sifre.length < 10) y.sifre = 'En az 10 karakter yazın.'; else if (d.sifre !== d.sifre2) y.sifre2 = 'Şifreler aynı değil.'
    if (!d.aydinlatma || !d.kosullar) y.metin = '1'
    setH(y); setG(''); if (Object.keys(y).length) return requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    setB(true)
    try { await hesapIslemi({ islem: 'kayit', rol: e, ad: d.ad, soyad: d.soyad, telefon: d.telefon, daire_no: d.daire_no, iliski: d.iliski, sifre: d.sifre, aydinlatma_okundu: d.aydinlatma, kosullar_kabul: d.kosullar, aydinlatma: v.veri.aydinlatma_surum, kosullar: v.veri.kosullar_surum }); setBitti(true); scrollTo(0, 0) } catch (x) { setG(hataMetni(x)); scrollTo(0, 0) } setB(false)
  }
  if (bitti) return <Cerceve baslik="Başvurunuz alındı"><p>Yönetici onayladıktan sonra telefon numaranız ve belirlediğiniz şifreyle girebilirsiniz.</p><p className="text-soluk">Bu numarayla zaten hesabınız varsa yeni hesap açılmaz; eski şifrenizle girin.</p><Link to={'/giris/' + e} className="flex min-h-12 items-center justify-center rounded-kontrol bg-ana font-semibold text-anaustu">Giriş ekranına dön</Link></Cerceve>
  return <Cerceve baslik="Kayıt ol" alt={`${EKRAN[e].ad} hesabı. Yönetici onaylayınca açılır.`} geri={'/giris/' + e}><form onSubmit={gonder} className="space-y-4" noValidate>
    {genel && <Uyari ton="kotu">{genel}</Uyari>}{alan('ad', 'Ad')}{alan('soyad', 'Soyad')}{alan('telefon', 'Cep telefonu', { tur: 'tel', ipucu: 'Girişte bu numarayı kullanacaksınız.' })}
    {e === 'sakin' && <>{alan('daire_no', 'Daire no')}{alan('iliski', 'Durumunuz', { tur: 'secim', secenekler: secenek(ILISKI) })}</>}
    {alan('sifre', 'Şifre belirleyin', { tur: 'sifre', ipucu: 'En az 10 karakter. Başka yerde kullanmadığınız bir şifre seçin.' })}{alan('sifre2', 'Şifre tekrar', { tur: 'sifre' })}
    {v.hata ? <Uyari ton="kotu" eylem={<Dugme boy="kucuk" onClick={v.yenile}>Tekrar dene</Dugme>}>{v.hata}</Uyari> : v.veri ? <Kutucuklar m={v.veri} d={d} yaz={yaz} hata={!!h.metin} /> : <Yukleme />}
    <Dugme type="submit" tur="ana" boy="buyuk" bekliyor={b} disabled={!v.veri} className="w-full">Başvuruyu gönder</Dugme></form></Cerceve>
}
export function KodEkrani() {
  const { tazele, cik } = useOturum(); const [k, setK] = useState(''), [h, setH] = useState(''), [b, setB] = useState(false)
  const gir = async (o: FormEvent) => {
    o.preventDefault(); setB(true); setH('')
    try { const { data, error } = await db.auth.mfa.listFactors(); if (error) throw error; const r = await db.auth.mfa.challengeAndVerify({ factorId: data.totp[0].id, code: k.trim() }); if (r.error) throw r.error; await tazele() }
    catch (x) { const m = hataMetni(x); setH(/invalid|totp/i.test(m) ? 'Kod hatalı veya süresi dolmuş. Uygulamadaki yeni kodu yazın.' : m) } setB(false)
  }
  return <Cerceve baslik="Doğrulama kodu"><form onSubmit={gir} className="space-y-4">{h && <Uyari ton="kotu">{h}</Uyari>}<Alan etiket="Doğrulama uygulamasındaki 6 haneli kod">{p => <input {...p} className="girdi min-h-14! text-center text-2xl! tracking-[.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={k} onChange={x => setK(x.target.value.replace(/\D/g, ''))} />}</Alan><Dugme type="submit" tur="ana" boy="buyuk" className="w-full" bekliyor={b} disabled={k.length !== 6}>Doğrula</Dugme><Dugme tur="sade" className="w-full" onClick={cik}>Başka hesapla gir</Dugme></form></Cerceve>
}
/** Hesabı yönetici açtıysa veya metinler değiştiyse girişte bir kez gösterilir */
export function Aydinlatma() {
  const { ben, tazele, cik } = useOturum(), v = useMetin(ben.rol); const [d, setD] = useState<Satir>({}), [h, setH] = useState(false)
  if (!v.veri) return <Cerceve baslik="Devam etmeden önce">{v.hata ? <Uyari ton="kotu" eylem={<Dugme boy="kucuk" onClick={v.yenile}>Tekrar dene</Dugme>}>{v.hata}</Uyari> : <Yukleme />}</Cerceve>
  const m = v.veri
  return <Cerceve baslik="Devam etmeden önce" alt="Aşağıdaki iki metni okuyun."><Kutucuklar m={m} d={d} yaz={(k, x) => setD(y => ({ ...y, [k]: x }))} hata={h} /><div className="space-y-2">{d.aydinlatma && d.kosullar ? <IsDugme tur="ana" boy="buyuk" className="w-full" is={async () => { await cagir('yasal_onayla', { p_aydinlatma: m.aydinlatma_surum, p_kosullar: m.kosullar_surum }); await tazele() }}>Devam et</IsDugme> : <Dugme tur="ana" boy="buyuk" className="w-full" onClick={() => setH(true)}>Devam et</Dugme>}<Dugme tur="sade" className="w-full" onClick={cik}>Çıkış yap</Dugme></div></Cerceve>
}
