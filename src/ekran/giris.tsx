import { useState, type FormEvent, type ReactNode } from 'react'
import { useOturum } from '../lib/oturum'
import { cagir, db, hataMetni } from '../lib/veri'
import { Alan, Dugme, IsDugme, Uyari } from '../ui/temel'

const Cerceve = ({ baslik, children }: { baslik: string; children: ReactNode }) => (
  <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 px-5 py-10"><div><img src="./simge.svg" alt="" className="mb-5 size-14 rounded-[14px]" /><h1 className="text-3xl font-bold">{baslik}</h1></div>{children}</main>)

export function GirisEkrani() {
  const { tazele } = useOturum(); const [e, setE] = useState(''), [s, setS] = useState(''), [h, setH] = useState(''), [b, setB] = useState(false), [unuttum, setU] = useState(false)
  const gir = async (o: FormEvent) => {
    o.preventDefault(); if (!e.trim() || !s) return setH('E-posta ve şifrenizi yazın.'); setB(true); setH('')
    const { error } = await db.auth.signInWithPassword({ email: e.trim(), password: s })
    if (error) { setB(false); return setH(/banned/i.test(error.message) ? 'Bu hesap kapatılmış. Site yönetimine başvurun.' : /invalid/i.test(error.message) ? 'E-posta veya şifre hatalı. Kontrol edip tekrar deneyin.' : /rate|many/i.test(error.message) ? 'Çok fazla deneme yapıldı. Birkaç dakika bekleyin.' : hataMetni(error)) }
    location.hash = '#/'; await tazele(); setB(false)
  }
  return <Cerceve baslik={document.title}><form onSubmit={gir} className="space-y-4" noValidate>
    {h && <Uyari ton="kotu">{h}</Uyari>}
    <Alan etiket="E-posta">{p => <input {...p} className="girdi min-h-12!" type="email" autoComplete="username" value={e} onChange={x => setE(x.target.value)} />}</Alan>
    <Alan etiket="Şifre">{p => <input {...p} className="girdi min-h-12!" type="password" autoComplete="current-password" value={s} onChange={x => setS(x.target.value)} />}</Alan>
    <Dugme type="submit" tur="ana" boy="buyuk" bekliyor={b} className="w-full">Giriş yap</Dugme>
    <button type="button" className="min-h-11 font-medium text-anametin underline underline-offset-4" onClick={() => setU(!unuttum)}>Şifremi unuttum</button>
    {unuttum && <Uyari ton="ana">Site yönetimini arayın. Yönetici size yeni bir geçici şifre verir.</Uyari>}
  </form></Cerceve>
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
export function Aydinlatma() {
  const { ayar, tazele, cik } = useOturum()
  return <Cerceve baslik="Kişisel verileriniz"><div className="max-h-[50dvh] overflow-y-auto whitespace-pre-line rounded-kart border bg-yuzey p-4" tabIndex={0}>{ayar.kvkk?.metin}</div><div className="space-y-2"><IsDugme tur="ana" boy="buyuk" className="w-full" is={async () => { await cagir('kvkk_onayla'); await tazele() }}>Okudum, devam et</IsDugme><Dugme tur="sade" className="w-full" onClick={cik}>Çıkış yap</Dugme></div></Cerceve>
}
