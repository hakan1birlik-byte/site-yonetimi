import { useState } from 'react'
import { ROL } from '../lib/bicim'
import { useOturum } from '../lib/oturum'
import { cagir, db, oku, useVeri } from '../lib/veri'
import { MetinBaglantilari } from './giris'
import { KiraBilgim } from './kira'
import { GONDERILDI, Taleplerim } from './degisiklikler'
import { tema, temaUygula, type Tema } from '../lib/tema'
import { BildirimAyari } from '../ui/bildirim-izni'
import { FormPencere, Onay } from '../ui/form'
import { Baslik, Bilgiler, cx, Dugme, Durumlu, Kart, Pencere, IsDugme, Rozet } from '../ui/temel'

export function Hesabim() {
  const { ben } = useOturum(); const [t, setT] = useState<Tema>(tema()), [s, setS] = useState(false)
  return <><Baslik>Hesabım</Baslik><div className="max-w-2xl space-y-5"><Kart><Bilgiler liste={[['Ad', ben.ad], ['Görev', ROL[ben.rol]], ['Cep telefonu', ben.telefon ?? 'Kayıtlı değil'], ['E-posta', ben.eposta ?? 'Kayıtlı değil'], ['Site', ben.site_ad]]} /><Dugme className="mt-4" onClick={() => setS(true)}>Şifremi değiştir</Dugme></Kart>
    {ben.rol === 'sakin' && <><Telefonum /><KiraBilgim /></>}
    <BildirimAyari />
    <Kart baslik="Görünüm"><div role="group" aria-label="Görünüm" className="flex flex-wrap gap-2">{([['sistem', 'Cihaza göre'], ['acik', 'Açık'], ['koyu', 'Koyu']] as [Tema, string][]).map(([a, b]) => <button key={a} type="button" aria-pressed={t === a} onClick={() => { temaUygula(a); setT(a) }} className={cx('min-h-11 rounded-kontrol border px-4 font-semibold', t === a ? 'border-ana bg-anaacik text-anametin' : 'border-cizgikoyu/60')}>{b}</button>)}</div></Kart>
    {ben.rol === 'yonetici' && <IkiAdim />}<Kart baslik="Yasal metinler"><MetinBaglantilari rol={ben.rol} /></Kart></div>
    {s && <FormPencere baslik="Şifremi değiştir" basari="Şifreniz değişti." alanlar={[{ ad: 'eski', etiket: 'Şimdiki şifre', tur: 'sifre', zorunlu: true }, { ad: 'a', etiket: 'Yeni şifre', tur: 'sifre', zorunlu: true, ipucu: `En az ${ben.rol === 'yonetici' ? 10 : 6} karakter.` }, { ad: 'b', etiket: 'Yeni şifre tekrar', tur: 'sifre', zorunlu: true }]} kaydet={async d => { const enAz = ben.rol === 'yonetici' ? 10 : 6; if (d.a.length < enAz) throw new Error(`Yeni şifre en az ${enAz} karakter olmalı.`); if (/^(.)\1+$/.test(d.a) || ['123456', '654321'].includes(d.a)) throw new Error('Bu şifre çok kolay tahmin edilir.'); if (d.a !== d.b) throw new Error('Yeni şifreler aynı değil.'); const { data: u } = await db.auth.getUser(); const g = await db.auth.signInWithPassword({ email: u.user?.email ?? '', password: d.eski }); if (g.error) throw new Error('Şimdiki şifre hatalı.'); const r = await db.auth.updateUser({ password: d.a }); if (r.error) throw new Error(/different/i.test(r.error.message) ? 'Yeni şifre eskisinden farklı olmalı.' : /aal2|mfa/i.test(r.error.message) ? 'İki adımlı giriş açık. Çıkıp kodla yeniden girin, sonra şifreyi değiştirin.' : r.error.message) }} kapat={() => setS(false)} />}</>
}
function Telefonum() {
  const v = useVeri(() => oku('kisiler')); const [p, setP] = useState(false), [n, setN] = useState(0)
  return <div><Kart baslik="Telefonum" alt="Değişiklik yönetici onayından sonra geçerli olur"><Durumlu v={v}>{k => <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-lg font-semibold tabular-nums">{k[0]?.telefon ?? 'Kayıtlı değil'}</p><Dugme onClick={() => setP(true)}>Değiştir</Dugme></div>}</Durumlu></Kart><Taleplerim telefon surum={n} />
    {p && <FormPencere baslik="Telefon numarasını değiştir" dugme="Onaya gönder" basari={GONDERILDI} alanlar={[{ ad: 'telefon', etiket: 'Yeni cep telefonu', tur: 'tel', zorunlu: true, ipucu: 'Örnek: 0532 123 45 67' }]} kaydet={d => cagir('degisiklik_iste', { p_tur: 'telefon', p_telefon: d.telefon })} kapat={() => setP(false)} sonra={() => setN(n + 1)} />}</div>
}
function IkiAdim() {
  const v = useVeri(async () => { const { data, error } = await db.auth.mfa.listFactors(); if (error) throw error; return data }); const [k, setK] = useState<{ id: string; qr: string; gizli: string } | null>(null), [kod, setKod] = useState(''), [kapat, setKapat] = useState(false)
  const basla = async () => { for (const f of v.veri?.all ?? []) if (f.status !== 'verified') await db.auth.mfa.unenroll({ factorId: f.id }); const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Doğrulama ' + Date.now() }); if (error) throw error; const { default: Q } = await import('qrcode'); setKod(''); setK({ id: data.id, qr: await Q.toDataURL(data.totp.uri, { width: 300, margin: 1 }), gizli: data.totp.secret }) }
  return <Kart baslik="İki adımlı giriş" alt="Şifreye ek olarak telefondaki doğrulama uygulamasının kodu istenir"><Durumlu v={v}>{d => d.totp.length ? <div className="flex flex-wrap items-center gap-3"><Rozet d="aktif">Açık</Rozet><Dugme onClick={() => setKapat(true)}>Kapat</Dugme></div> : <IsDugme tur="ana" is={basla}>İki adımlı girişi aç</IsDugme>}</Durumlu>
    {k && <Pencere baslik="Doğrulama uygulamasını bağlayın" kapat={() => setK(null)} ayak={<IsDugme tur="ana" disabled={kod.length !== 6} is={async () => { const r = await db.auth.mfa.challengeAndVerify({ factorId: k.id, code: kod }); if (r.error) throw new Error('Kod hatalı veya süresi dolmuş. Uygulamadaki yeni kodu yazın.') }} basari="İki adımlı giriş açıldı." sonra={() => { setK(null); void v.yenile() }}>Aç</IsDugme>}><ol className="list-decimal space-y-3 pl-5"><li>Telefonunuza bir doğrulama uygulaması kurun (Google Authenticator gibi).</li><li>Uygulamayla bu kodu okutun:<img src={k.qr} alt="Doğrulama QR kodu" className="mt-2 rounded-kart" /><span className="break-all text-sm text-soluk">Okutamazsanız şunu yazın: {k.gizli}</span></li><li>Uygulamadaki 6 haneli kodu yazın:<input aria-label="6 haneli kod" inputMode="numeric" maxLength={6} className="girdi mt-2 max-w-40 text-xl!" value={kod} onChange={e => setKod(e.target.value.replace(/\D/g, ''))} /></li></ol></Pencere>}
    {kapat && <Onay baslik="İki adımlı girişi kapat" dugme="Kapat" is={async () => { for (const f of v.veri!.totp) { const r = await db.auth.mfa.unenroll({ factorId: f.id }); if (r.error) throw r.error } }} kapat={() => setKapat(false)} sonra={v.yenile}>Kapatırsanız hesabınıza yalnızca şifreyle girilir. Şifreniz ele geçerse hesap korunmaz.</Onay>}</Kart>
}
