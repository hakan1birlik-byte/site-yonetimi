import { Download, Pencil, Plus, Receipt, Upload, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { ayAdi, bugun, cokBlok, daireKisa, daireUzun, ILISKI, KALEM, ondalik, para, sade, sayi, tarih, YONTEM, type Satir } from '../lib/bicim'
import { excelIndir, hucreTarih, tabloOku, type Kolon } from '../lib/disari'
import { Belge, daireleriGetir, Telefon } from '../lib/ortak'
import { cagir, degistir, hataMetni, oku, useVeri } from '../lib/veri'
import { useOturum } from '../lib/oturum'
import { FormPencere, Gerekce, type FAlan } from '../ui/form'
import { Tablo } from '../ui/tablo'
import { Baslik, Bilgiler, Bos, Dugme, Durumlu, IsDugme, Kart, Olculer, Pencere, Rozet, Sekmeler, Uyari } from '../ui/temel'
import { SakinForm } from './sakinler'
import { BorcForm, makbuzIndir, TahsilatForm, waHatirlat } from './aidat-ortak'

export function Daireler() {
  const v = useVeri(async () => { const [d, dk, k, s] = await Promise.all([daireleriGetir(), oku('daire_kisileri', q => q.is('bitis', null)), oku('kisiler'), oku('siteler')]); const km = new Map(k.map(x => [x.id, x])); return { hedef: s[0]?.daire_sayisi ?? 81, d: d.map(x => ({ ...x, kisiler: dk.filter(y => y.daire_id === x.id).map(y => ({ ...y, ...km.get(y.kisi_id), iliski: y.iliski })) })) as Satir[] } })
  const [sec, setSec] = useState<string | null>(null), [p, setP] = useState<'ekle' | 'yukle' | 'olustur' | null>(null)
  const kisi = (s: Satir, i: string) => s.kisiler.filter((x: Satir) => x.iliski === i).map((x: Satir) => x.ad).join(', ')
  const kol: Kolon[] = [{ baslik: 'Daire', deger: s => daireKisa(s) }, { baslik: 'Kat', deger: s => s.kat }, { baslik: 'Tip', deger: s => s.tip }, { baslik: 'm²', deger: s => s.m2, tur: 'sayi', toplam: true }, { baslik: 'Arsa payı', deger: s => s.arsa_payi, tur: 'sayi', toplam: true }, { baslik: 'Malik', deger: s => kisi(s, 'malik') }, { baslik: 'Kiracı', deger: s => kisi(s, 'kiraci') }, { baslik: 'Durum', deger: s => (s.durum === 'bos' ? 'Boş' : 'Dolu') }]
  return <><Baslik alt="Kat, kapı bilgileri ve oturanlar" eylem={<><Dugme simge={Upload} onClick={() => setP('yukle')}>Excel'den yükle</Dugme><Dugme tur="ana" simge={Plus} onClick={() => setP('ekle')}>Daire ekle</Dugme></>}>Daireler</Baslik>
    <Durumlu v={v}>{({ d, hedef }) => <div className="space-y-4">
      {d.length !== hedef && <Uyari eylem={d.length < hedef && !cokBlok() && <Dugme boy="kucuk" onClick={() => setP('olustur')}>Eksik daireleri oluştur</Dugme>} baslik={`${hedef} daire olması gerekirken ${d.length} daire kayıtlı.`}>{d.length < hedef ? `${hedef - d.length} daire eksik.` : `${d.length - hedef} daire fazla.`} Site daire sayısını Ayarlar ekranından değiştirebilirsiniz.</Uyari>}
      <Kart dolgu={false}><Tablo satirlar={d} kolonlar={kol} tikla={s => setSec(s.id)} disaAd="Daire listesi" sayfa={100} bos="Henüz daire yok." bosEylem={<Dugme tur="ana" simge={Upload} onClick={() => setP('yukle')}>Excel'den yükle</Dugme>} suzgecler={[...(cokBlok() ? [{ ad: 'Blok', secenekler: [...new Set(d.map(x => x.blok))].map(b => ({ deger: b, etiket: b + ' Blok' })), uyar: (s: Satir, x: string) => s.blok === x }] : []), { ad: 'Durum', secenekler: [{ deger: 'dolu', etiket: 'Dolu' }, { deger: 'bos', etiket: 'Boş' }], uyar: (s, x) => s.durum === x }]} /></Kart></div>}</Durumlu>
    {p === 'olustur' && <FormPencere baslik="Daireleri oluştur" alt="Var olan dairelere dokunulmaz. m² ve arsa payını sonra girebilirsiniz." dugme="Oluştur" basari="Daireler oluşturuldu." ilk={{ ilk: 1, son: v.veri?.hedef ?? 81 }} alanlar={[{ ad: 'ilk', etiket: 'İlk daire no', tur: 'sayi', zorunlu: true, enAz: 1 }, { ad: 'son', etiket: 'Son daire no', tur: 'sayi', zorunlu: true, enAz: 1, enCok: 5000 }, { ad: 'katta', etiket: 'Her katta kaç daire var?', tur: 'sayi', enAz: 1, enCok: 100, ipucu: 'Yazarsanız katlar kendiliğinden dolar. Eşit değilse boş bırakın.' }]} kaydet={x => cagir('daire_olustur', { p_ilk: x.ilk, p_son: x.son, p_katta: x.katta })} kapat={() => setP(null)} sonra={v.yenile} />}{p === 'ekle' && <DaireForm kapat={() => setP(null)} sonra={v.yenile} />}{p === 'yukle' && <DaireYukle hedef={v.veri?.hedef ?? 81} mevcut={v.veri?.d ?? []} kapat={() => { setP(null); void v.yenile() }} />}
    {sec && <DaireKarti id={sec} kapat={() => { setSec(null); void v.yenile() }} />}</>
}
const DAIRE_ALAN: FAlan[] = [{ ad: 'kat', etiket: 'Kat', tur: 'sayi', zorunlu: true }, { ad: 'kapi_no', etiket: 'Kapı no', zorunlu: true }, { ad: 'tip', etiket: 'Tip', ipucu: 'Örnek: 2+1' }, { ad: 'm2', etiket: 'Kullanım alanı (m²)', tur: 'sayi', enAz: 1 }, { ad: 'arsa_payi', etiket: 'Arsa payı', tur: 'sayi', enAz: 0.0001 }, { ad: 'durum', etiket: 'Durum', tur: 'secim', zorunlu: true, secenekler: [{ deger: 'dolu', etiket: 'Dolu' }, { deger: 'bos', etiket: 'Boş' }] }, { ad: 'isi_sayac_no', etiket: 'Isı pay ölçer / kalorimetre no' }]
function DaireForm({ d, kapat, sonra }: { d?: Satir; kapat: () => void; sonra: () => void }) {
  return <FormPencere baslik={d ? 'Daireyi düzenle' : 'Daire ekle'} anahtar={d ? undefined : 'daire'} ilk={d ?? { durum: 'dolu' }} kapat={kapat} sonra={sonra} alanlar={d || !cokBlok() ? DAIRE_ALAN : [{ ad: 'blok', etiket: 'Blok adı', zorunlu: true, ipucu: 'Yoksa yeni blok oluşturulur. Örnek: A' }, ...DAIRE_ALAN]}
    kaydet={async x => { if (d) return degistir('daireler', d.id, x); const b = await oku('bloklar'), v = await daireleriGetir(); if (!cokBlok()) x.blok = b[0]?.ad ?? 'Ana Yapı'; if (v.some(y => y.blok === x.blok && y.kapi_no === x.kapi_no)) throw new Error(`${x.kapi_no} numaralı daire zaten kayıtlı.`); const ad = b.find(y => sade(y.ad) === sade(x.blok))?.ad ?? x.blok; await cagir('daire_yukle', { p_satirlar: [{ ...x, blok: ad }] }) }} />
}

const SABLON: [string, string, string[]][] = [['Blok', 'blok', []], ['Kat', 'kat', []], ['Kapı No', 'kapi_no', ['daire no', 'kapi']], ['Tip', 'tip', []], ['m²', 'm2', ['m2', 'alan', 'kullanim alani']], ['Arsa Payı', 'arsa_payi', []], ['Durum', 'durum', []], ['Isı Sayaç No', 'isi_sayac_no', ['sayac no']], ['Malik', 'malik', ['ev sahibi']], ['Malik Telefon', 'malik_telefon', []], ['Kiracı', 'kiraci', []], ['Kiracı Telefon', 'kiraci_telefon', []], ['Başlangıç', 'baslangic', []]]
/** Excel satırlarını denetler; hatalar satır numarasıyla döner */
export function daireSatirlari(s: Satir[], tekBlok?: string) {
  const gor = new Set<string>(), hatalar: { satir: number; mesaj: string }[] = [], iyi: Satir[] = []
  s.forEach((r, i) => {
    const o: Satir = {}; for (const [b, a, es] of SABLON) { const k = Object.keys(r).find(x => [sade(b), a, ...es].includes(sade(x).replace(/²/g, '2').trim()) || sade(x) === sade(b)); o[a] = k ? r[k] : null }
    const n = i + 2, h: string[] = []; const m = (v: any) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())
    o.blok = tekBlok ?? m(o.blok); o.kapi_no = m(o.kapi_no); if (!o.blok) h.push('Blok boş'); if (!o.kapi_no) h.push('Kapı no boş')
    for (const a of ['kat', 'm2', 'arsa_payi']) { const v = m(o[a]); const x = typeof o[a] === 'number' ? o[a] : ondalik(v); if (v && (x === null || (a !== 'kat' && x <= 0) || (a === 'kat' && !Number.isInteger(x)))) h.push(`${a === 'm2' ? 'm²' : a === 'kat' ? 'Kat' : 'Arsa payı'} geçersiz: ${v}`); o[a] = x }
    const d = sade(o.durum); if (d && !['dolu', 'bos'].includes(d)) h.push('Durum "Dolu" veya "Boş" olmalı'); o.durum = d === 'bos' ? 'bos' : 'dolu'
    for (const a of ['tip', 'isi_sayac_no', 'malik', 'malik_telefon', 'kiraci', 'kiraci_telefon']) o[a] = m(o[a]); if (o.baslangic) { const t = hucreTarih(o.baslangic); if (!t) h.push('Başlangıç tarihi geçersiz'); o.baslangic = t }
    const an = sade(o.blok) + '/' + sade(o.kapi_no); if (o.blok && o.kapi_no) { if (gor.has(an)) h.push('Aynı daire dosyada iki kez var'); gor.add(an) }
    if (h.length) hatalar.push({ satir: n, mesaj: h.join(', ') }); else iyi.push(o)
  })
  return { iyi, hatalar }
}
function DaireYukle({ hedef, mevcut, kapat }: { hedef: number; mevcut: Satir[]; kapat: () => void }) {
  const [r, setR] = useState<ReturnType<typeof daireSatirlari> | null>(null), [h, setH] = useState('')
  const tek = cokBlok() ? undefined : (mevcut[0]?.blok ?? 'Ana Yapı'), alan = SABLON.filter(x => cokBlok() || x[1] !== 'blok')
  const toplam = new Set([...mevcut.map(d => sade(d.blok) + '/' + sade(d.kapi_no)), ...(r?.iyi ?? []).map(d => sade(d.blok) + '/' + sade(d.kapi_no))]).size
  const sablon = () => excelIndir('Daire şablonu', alan.map(([b, a]) => ({ baslik: b, deger: (s: Satir) => s[a], tur: ['kat', 'm2', 'arsa_payi'].includes(a) ? 'sayi' as const : undefined })), [{ blok: 'A', kat: 1, kapi_no: '1', tip: '3+1', m2: 120, arsa_payi: 12, durum: 'Dolu', malik: 'DEMO Örnek Kişi', malik_telefon: '0500 000 00 00', baslangic: '01.01.2027' }])
  return <Pencere genis baslik="Excel'den daire yükle" kapat={kapat} ayak={<><Dugme onClick={kapat}>Vazgeç</Dugme><IsDugme tur="ana" disabled={!r || r.hatalar.length > 0 || !r.iyi.length} is={() => cagir('daire_yukle', { p_satirlar: r!.iyi })} basari={`${r?.iyi.length} daire kaydedildi.`} sonra={kapat}>{r?.iyi.length ? `${r.iyi.length} daireyi kaydet` : 'Kaydet'}</IsDugme></>}>
    <div className="space-y-4"><p>Şablonu indirin, doldurun ve yükleyin. Kaydetmeden önce hatalı satırlar gösterilir.</p>
      <div className="flex flex-wrap items-center gap-3"><IsDugme simge={Download} is={sablon}>Şablonu indir</IsDugme><label className="inline-flex min-h-11 items-center gap-2 rounded-kontrol bg-ana px-4 font-semibold text-anaustu focus-within:outline-2 focus-within:outline-offset-2"><Upload className="size-4" aria-hidden />Dosya seç<input type="file" accept=".xlsx,.csv" className="sr-only" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setH(''); setR(null); try { setR(daireSatirlari((await tabloOku(f)).satirlar, tek)) } catch (x) { setH(hataMetni(x)) } }} /></label></div>
      {h && <Uyari ton="kotu">{h}</Uyari>}
      {r && <>{r.hatalar.length > 0 ? <Uyari ton="kotu" baslik={`${r.hatalar.length} satırda hata var. Dosyada düzeltip yeniden yükleyin.`}><ul className="mt-1 max-h-48 overflow-y-auto">{r.hatalar.map(x => <li key={x.satir}>Satır {x.satir}: {x.mesaj}</li>)}</ul></Uyari> : <Uyari ton="iyi">{r.iyi.length} satır hatasız.</Uyari>}
        {toplam !== hedef && <Uyari>Yükleme sonunda {toplam} daire olacak; site {hedef} daire olarak tanımlı.</Uyari>}
        <Tablo sayfa={15} ara={false} satirlar={r.iyi} kolonlar={[{ baslik: 'Daire', deger: s => daireKisa(s) }, { baslik: 'Kat', deger: s => s.kat }, { baslik: 'Tip', deger: s => s.tip }, { baslik: 'm²', deger: s => s.m2, tur: 'sayi', toplam: true }, { baslik: 'Malik', deger: s => s.malik }, { baslik: 'Kiracı', deger: s => s.kiraci }]} /></>}
    </div></Pencere>
}

export function DaireKarti({ id, kapat }: { id: string; kapat: () => void }) {
  const { ben } = useOturum(); const [p, setP] = useState<Satir | null>(null)
  const v = useVeri(async () => {
    const [d, b, t, s, h, dk, k] = await Promise.all([daireleriGetir(), oku('daire_bakiye', q => q.eq('daire_id', id)), oku('tahakkuk_durum', q => q.eq('daire_id', id).order('vade', { ascending: false })), oku('tahsilatlar', q => q.eq('daire_id', id).order('makbuz_no', { ascending: false })), oku('daire_hareketleri', q => q.eq('daire_id', id).order('zaman')), oku('daire_kisileri', q => q.eq('daire_id', id).order('baslangic')), oku('kisiler')])
    const km = new Map(k.map(x => [x.id, x])); let bk = 0; const hareket = h.map((x, i) => ({ ...x, sira: i, bakiye: (bk += x.tutar) }) as Satir).reverse()
    return { d: d.find(x => x.id === id)!, b: b[0], t, s, hareket, k: dk.map(x => ({ ...km.get(x.kisi_id), ...x, kisi: km.get(x.kisi_id) })) as Satir[] }
  }, [id])
  const y = v.yenile, k0 = () => setP(null)
  return <Pencere genis baslik={v.veri ? daireUzun(v.veri.d) : 'Daire'} kapat={kapat}><Durumlu v={v}>{({ d, b, t, s, hareket, k }) => <div className="space-y-5">
    <Olculer liste={[{ ad: b.bakiye < 0 ? 'Alacağı var' : 'Toplam borç', deger: para(Math.abs(b.bakiye)), ton: b.bakiye > 0 ? 'kotu' : 'iyi', alt: <Rozet d={b.odeme_durumu} /> }, { ad: 'Anapara', deger: para(b.anapara) }, { ad: 'İşleyen tazminat', deger: para(b.gecikme) }]} />
    <div className="flex flex-wrap gap-2"><Dugme tur="ana" simge={Receipt} onClick={() => setP({ tur: 'tahsilat' })}>Tahsilat al</Dugme><Dugme simge={Plus} onClick={() => setP({ tur: 'borc' })}>Borç ekle</Dugme><Dugme simge={UserPlus} onClick={() => setP({ tur: 'kisi' })}>Kişi ekle</Dugme><Dugme simge={Pencil} onClick={() => setP({ tur: 'daire' })}>Düzenle</Dugme></div>
    <div className="[&>nav]:mx-0"><Sekmeler ad="kart" liste={[
      { id: 'borc', ad: 'Borçlar', icerik: () => <Kart dolgu={false}><Tablo ara={false} satirlar={t} bos="Bu dairenin borç kaydı yok." kolonlar={[{ baslik: 'Kalem', deger: x => `${KALEM[x.kalem]} ${ayAdi(x.donem)}` }, { baslik: 'Son ödeme', deger: x => x.vade, tur: 'tarih' }, { baslik: 'Tutar', deger: x => x.tutar, tur: 'para' }, { baslik: 'Kalan', deger: x => x.kalan, tur: 'para', toplam: true }, { baslik: 'Durum', deger: x => x.odeme_durumu, hucre: x => <Rozet d={x.odeme_durumu} /> }]} islem={x => <>{x.kalan > 0 && x.vade <= bugun() && k.some(q => !q.bitis && q.telefon) && <Dugme boy="kucuk" onClick={() => waHatirlat(x, d, k)}>WhatsApp</Dugme>}{x.durum === 'aktif' && x.kalem !== 'gecikme' && !['isinma', 'sicak_su'].includes(x.kalem) && <Dugme boy="kucuk" onClick={() => setP({ tur: 'borc-iptal', x })}>İptal et</Dugme>}</>} /></Kart> },
      { id: 'odeme', ad: 'Ödemeler', icerik: () => <Kart dolgu={false}><Tablo ara={false} satirlar={s} bos="Henüz ödeme yok." kolonlar={[{ baslik: 'Makbuz', deger: x => x.makbuz_no }, { baslik: 'Tarih', deger: x => x.tarih, tur: 'tarih' }, { baslik: 'Şekil', deger: x => YONTEM[x.yontem] }, { baslik: 'Tutar', deger: x => x.tutar, tur: 'para' }, { baslik: 'Durum', deger: x => x.durum, hucre: x => <Rozet d={x.durum} /> }]} islem={x => <><IsDugme boy="kucuk" is={() => makbuzIndir(x, ben.site_ad)}>Makbuz</IsDugme><Belge yol={x.dekont_yol} ad="Dekont" />{x.durum === 'aktif' && <Dugme boy="kucuk" onClick={() => setP({ tur: 'odeme-iptal', x })}>İptal et</Dugme>}</>} /></Kart> },
      { id: 'hareket', ad: 'Hesap özeti', icerik: () => <Kart dolgu={false}><Tablo ara={false} satirlar={hareket} anahtar={x => x.sira} disaAd={`Hesap özeti ${daireUzun(d)}`} kolonlar={[{ baslik: 'Tarih', deger: x => x.tarih, tur: 'tarih' }, { baslik: 'İşlem', deger: x => ({ borc: `${KALEM[x.kalem]} borcu`, borc_iptal: `${KALEM[x.kalem]} iptali`, odeme: `Ödeme, makbuz ${x.makbuz_no}`, odeme_iptal: `Ödeme iptali, makbuz ${x.makbuz_no}` } as Record<string, string>)[x.tur] }, { baslik: 'Açıklama', deger: x => x.aciklama }, { baslik: 'Tutar', deger: x => x.tutar, tur: 'para' }, { baslik: 'Bakiye', deger: x => x.bakiye, tur: 'para' }]} /></Kart> },
      { id: 'kisi', ad: 'Oturanlar', icerik: () => k.length ? <ul className="divide-y rounded-kart border">{k.map(x => <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div><p className="font-semibold">{x.ad} <span className="font-normal text-soluk">{ILISKI[x.iliski]}{x.iletisim && !x.bitis && ' · iletişim kişisi'}</span></p><p className="text-sm text-soluk">{tarih(x.baslangic)} – {x.bitis ? tarih(x.bitis) : 'devam ediyor'}</p></div><div className="flex flex-wrap items-center gap-2"><Telefon t={x.telefon} /><Dugme boy="kucuk" onClick={() => setP({ tur: 'kisi-duzelt', x })}>Düzenle</Dugme>{!x.bitis && <Dugme boy="kucuk" onClick={() => setP({ tur: 'tasindi', x })}>Taşındı</Dugme>}</div></li>)}</ul> : <Bos baslik="Bu daireye kişi bağlanmamış." /> },
      { id: 'bilgi', ad: 'Bilgiler', icerik: () => <Bilgiler liste={[['Kat', d.kat], ['Tip', d.tip ?? '–'], ['Kullanım alanı', sayi(d.m2, 'm²')], ['Arsa payı', sayi(d.arsa_payi)], ['Durum', d.durum === 'bos' ? 'Boş' : 'Dolu'], ['Isı sayaç no', d.isi_sayac_no ?? '–']]} /> }]} /></div>
    {p?.tur === 'tahsilat' && <TahsilatForm daire={id} kapat={k0} sonra={y} />}{p?.tur === 'borc' && <BorcForm daire={id} kapat={k0} sonra={y} />}{p?.tur === 'daire' && <DaireForm d={d} kapat={k0} sonra={y} />}
    {p?.tur === 'kisi' && <SakinForm daire={id} kapat={k0} sonra={y} />}{p?.tur === 'kisi-duzelt' && <SakinForm bag={p.x.id} kapat={k0} sonra={y} />}
    {p?.tur === 'tasindi' && <FormPencere baslik={`${p.x.ad} taşındı`} alt="Kişi silinmez. Eski borç ve ödeme geçmişi korunur." ilk={{ bitis: bugun() }} kapat={k0} sonra={y} alanlar={[{ ad: 'bitis', etiket: 'Bitiş tarihi', tur: 'tarih', zorunlu: true }]} kaydet={x => degistir('daire_kisileri', p.x.id, x)} />}
    {p?.tur === 'borc-iptal' && <Gerekce baslik="Borcu iptal et" alt="Bu borca sayılmış ödeme varsa dairenin alacağına döner ve diğer borçlarına sayılır." is={n => cagir('tahakkuk_iptal', { p_id: p.x.id, p_neden: n })} kapat={k0} sonra={y} />}
    {p?.tur === 'odeme-iptal' && <Gerekce baslik={`${p.x.makbuz_no} numaralı tahsilatı iptal et`} alt="Kayıt silinmez; kasada ters kayıt oluşur ve borç yeniden açılır." is={n => cagir('tahsilat_iptal', { p_id: p.x.id, p_neden: n })} kapat={k0} sonra={y} />}
  </div>}</Durumlu></Pencere>
}
