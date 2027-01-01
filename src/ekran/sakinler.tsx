import { Download, MessageCircle, Plus, Upload } from 'lucide-react'
import { useState } from 'react'
import { bugun, cokBlok, daireKisa, ILISKI, sade, secenek, type Satir } from '../lib/bicim'
import { excelIndir, tabloOku } from '../lib/disari'
import { daireleriGetir, daireSirasi, Telefon, waNumara } from '../lib/ortak'
import { cagir, hataMetni, oku, useVeri } from '../lib/veri'
import { FormPencere } from '../ui/form'
import { Basvurular, OnayBekleyenler } from './degisiklikler'
import { Kiracilar } from './kira'
import { Tablo } from '../ui/tablo'
import { Baslik, Bos, Dugme, Durumlu, IsDugme, Kart, Pencere, Sekmeler, Uyari } from '../ui/temel'

/** "Ayşe Nur Yılmaz" → ad: Ayşe Nur, soyad: Yılmaz */
export const adAyir = (k: Satir) => { const t = String(k.ad ?? '').trim(), s = k.soyad ?? (t.includes(' ') ? t.split(/\s+/).at(-1) : ''); return { ad: s && t.endsWith(s) ? t.slice(0, -s.length).trim() || t : t, soyad: s as string } }

/** Yeni kişi veya var olan kişi–daire bağı. Kişi, not ve plakalar birlikte kaydedilir. */
export function SakinForm({ bag, daire, kapat, sonra }: { bag?: string; daire?: string; kapat: () => void; sonra: () => void }) {
  const v = useVeri(async () => {
    const d = daire || bag ? [] : await daireleriGetir(); if (!bag) return { d, ilk: { daire_id: daire, iliski: 'malik', baslangic: bugun() } as Satir }
    const b = (await oku('daire_kisileri', q => q.eq('id', bag)))[0]; const [k, n, a] = await Promise.all([oku('kisiler', q => q.eq('id', b.kisi_id)), oku('kisi_notlari', q => q.eq('kisi_id', b.kisi_id)), oku('araclar', q => q.eq('daire_id', b.daire_id).eq('kisi_id', b.kisi_id).order('plaka'))])
    return { d, ilk: { ...b, ...k[0], ...adAyir(k[0]), plakalar: a.map(x => x.plaka).join(', '), notlar: n[0]?.metin } as Satir }
  }, [bag, daire])
  if (!v.veri) return v.hata ? <Pencere baslik="Sakin" kapat={kapat}><Uyari ton="kotu">{v.hata}</Uyari></Pencere> : null
  const { d, ilk } = v.veri
  if (!bag && !daire && !d.length) return <Pencere baslik="Sakin ekle" kapat={kapat}><Bos baslik="Henüz daire yok.">Önce Daireler ekranından daireleri oluşturun veya sakin listesini Excel'den yükleyin.</Bos></Pencere>
  return <FormPencere baslik={bag ? 'Sakini düzenle' : 'Sakin ekle'} anahtar={bag ? undefined : 'sakin-' + (daire ?? '')} ilk={ilk} kapat={kapat} sonra={sonra} alanlar={[
    { ad: 'ad', etiket: 'Ad', zorunlu: true }, { ad: 'soyad', etiket: 'Soyad', zorunlu: true },
    ...(bag || daire ? [] : [{ ad: 'daire_id', etiket: 'Daire no', tur: 'secim' as const, zorunlu: true, secenekler: d.map(x => ({ deger: x.id, etiket: daireKisa(x) })) }]),
    { ad: 'telefon', etiket: 'Cep telefonu', tur: 'tel', zorunlu: true, ipucu: 'Örnek: 0532 123 45 67' },
    { ad: 'iliski', etiket: 'Durumu', tur: 'secim', zorunlu: true, secenekler: secenek(ILISKI) },
    { ad: 'plakalar', etiket: 'Araç plakası', ipucu: 'Aracı yoksa boş bırakın. Birden fazlaysa virgülle ayırın: 34 ABC 123, 34 XYZ 45' },
    { ad: 'iletisim', etiket: 'Dairenin iletişim kişisi', tur: 'onay', ipucu: 'Aidat hatırlatmaları bu kişiye gider. Seçmezseniz borcun sorumlusuna gider.' },
    { ad: 'telefon2', etiket: 'İkinci telefon', tur: 'tel' }, { ad: 'eposta', etiket: 'E-posta', tur: 'eposta' }, { ad: 'baslangic', etiket: 'Taşınma tarihi', tur: 'tarih', zorunlu: true },
    { ad: 'notlar', etiket: 'Not', tur: 'uzun', ipucu: 'Yalnızca yönetici görür.' }]}
    kaydet={async x => {
      const g = { ...x, bag_id: bag ?? null, daire_id: daire ?? x.daire_id, plakalar: String(x.plakalar ?? '').split(/[,;\n]/).map(p => p.trim()).filter(Boolean) }
      const no = waNumara(x.telefon), ayni = no && (await oku('kisiler')).find(k => k.id !== ilk.kisi_id && waNumara(k.telefon) === no)
      if (ayni && !window.confirm(`Bu telefon ${ayni.ad} adına da kayıtlı. Yine de kaydedilsin mi?`)) throw new Error('Kaydedilmedi. Telefon numarasını kontrol edin.')
      await cagir('sakin_kaydet', { p: g })
    }} />
}

const SABLON: [string, string, string[]][] = [['Blok', 'blok', []], ['Daire No', 'kapi_no', ['daire', 'kapi no', 'daire numarasi']], ['Ad', 'ad', ['adi', 'isim']], ['Soyad', 'soyad', ['soyadi', 'soyisim']], ['Cep No', 'telefon', ['cep', 'cep telefonu', 'telefon', 'gsm']], ['Durumu', 'iliski', ['durum']], ['Plaka 1', 'plaka1', ['plaka', 'arac plaka', 'arac plaka no', 'arac plakasi']], ['Plaka 2', 'plaka2', []]]
/** Excel sakin listesini denetler; hatalar satır numarasıyla döner */
export function sakinSatirlari(s: Satir[], cok = cokBlok()) {
  const hatalar: { satir: number; mesaj: string }[] = [], iyi: Satir[] = [], plakalar = new Map<string, number>()
  s.forEach((r, i) => {
    const satir = i + 2, h: string[] = [], o: Satir = { satir }
    for (const [b, a, es] of SABLON) { const k = Object.keys(r).find(x => [sade(b), ...es].includes(sade(x).trim())); const v = k ? String(r[k] ?? '').trim() : ''; o[a] = v || null }
    if (!o.kapi_no && !o.ad && !o.soyad && !o.telefon) return // boş bırakılmış daire satırı
    if (cok && !o.blok) h.push('Blok boş'); if (!cok) o.blok = null
    if (!o.kapi_no) h.push('Daire no boş'); else o.kapi_no = o.kapi_no.replace(/\.0$/, '')
    if (!o.ad && !o.soyad && !o.telefon) return
    if (o.ad && !o.soyad && o.ad.includes(' ')) Object.assign(o, adAyir({ ad: o.ad }))
    if (!o.ad) h.push('Ad boş'); if (!o.soyad) h.push('Soyad boş')
    if (!o.telefon) h.push('Cep no boş'); else if (!waNumara(o.telefon)) h.push(`Cep no geçersiz: ${o.telefon}`)
    if (o.iliski) { const k = Object.entries({ malik: ['malik', 'ev sahibi'], kiraci: ['kiraci'], aile: ['aile', 'aile bireyi'] }).find(([, l]) => l.includes(sade(o.iliski)))?.[0]; if (!k) h.push('Durumu "Malik", "Kiracı" veya "Aile bireyi" olmalı'); o.iliski = k }
    o.plakalar = [o.plaka1, o.plaka2].filter(Boolean); delete o.plaka1; delete o.plaka2
    for (const p of o.plakalar) { const t = sade(p).replace(/[^a-z0-9]/g, ''); if (t.length < 4 || t.length > 12 || !/\d/.test(t)) h.push(`Plaka geçersiz: ${p}`); else if (plakalar.has(t)) h.push(`${p} plakası ${plakalar.get(t)}. satırda da var`); else plakalar.set(t, satir) }
    if (h.length) hatalar.push({ satir, mesaj: h.join(', ') }); else iyi.push(o)
  })
  return { iyi, hatalar }
}
function SakinYukle({ kapat, sonra, hedef }: { kapat: () => void; sonra: () => void; hedef: number }) {
  const [r, setR] = useState<ReturnType<typeof sakinSatirlari> | null>(null), [h, setH] = useState(''); const v = useVeri(daireleriGetir), mevcut = v.veri ?? []
  const kol = SABLON.filter(x => cokBlok() || x[1] !== 'blok'), an = (d: Satir) => (cokBlok() ? sade(d.blok) + '/' : '') + d.kapi_no
  const yeni = [...new Set((r?.iyi ?? []).map(an))].filter(x => !mevcut.some(d => an(d) === x)).length, toplam = mevcut.length + yeni
  const sablon = () => excelIndir('Sakin listesi şablonu', kol.map(([b, a]) => ({ baslik: b, deger: (s: Satir) => s[a] })), mevcut.length > 1 ? mevcut : Array.from({ length: hedef }, (_, i) => ({ kapi_no: String(i + 1) })))
  return <Pencere genis baslik="Excel'den sakin yükle" kapat={kapat} ayak={<><Dugme onClick={kapat}>Vazgeç</Dugme><IsDugme tur="ana" disabled={!r || r.hatalar.length > 0 || !r.iyi.length || !v.veri} is={() => cagir('sakin_yukle', { p_satirlar: r!.iyi })} basari={`${r?.iyi.length} sakin kaydedildi.`} sonra={() => { sonra(); kapat() }}>{r?.iyi.length ? `${r.iyi.length} sakini kaydet` : 'Kaydet'}</IsDugme></>}>
    <div className="space-y-4"><p>Şablonda daire numaraları hazır gelir. Ad, soyad, cep no ve varsa plakayı yazıp dosyayı yükleyin. Aynı dairede ikinci kişi varsa daire numarasını yazarak yeni satır ekleyin.</p>
      <div className="flex flex-wrap items-center gap-3"><IsDugme simge={Download} is={sablon}>Şablonu indir</IsDugme><label className="inline-flex min-h-11 items-center gap-2 rounded-kontrol bg-ana px-4 font-semibold text-anaustu focus-within:outline-2 focus-within:outline-offset-2"><Upload className="size-4" aria-hidden />Dosya seç<input type="file" accept=".xlsx,.csv" className="sr-only" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setH(''); setR(null); try { setR(sakinSatirlari((await tabloOku(f)).satirlar)) } catch (x) { setH(hataMetni(x)) } }} /></label></div>
      {h && <Uyari ton="kotu">{h}</Uyari>}
      {r && <>{r.hatalar.length > 0 ? <Uyari ton="kotu" baslik={`${r.hatalar.length} satırda hata var. Dosyada düzeltip yeniden yükleyin.`}><ul className="mt-1 max-h-48 overflow-y-auto">{r.hatalar.map(x => <li key={x.satir}>Satır {x.satir}: {x.mesaj}</li>)}</ul></Uyari> : <Uyari ton={r.iyi.length ? 'iyi' : 'kotu'}>{r.iyi.length ? `${r.iyi.length} satır hatasız.${yeni ? ` ${yeni} yeni daire açılacak.` : ''}` : 'Dosyada doldurulmuş satır yok.'}</Uyari>}
        {r.iyi.length > 0 && toplam !== hedef && <Uyari>Yükleme sonunda {toplam} daire olacak; site {hedef} daire olarak tanımlı.</Uyari>}
        {r.iyi.length > 0 && <Tablo sayfa={15} ara={false} satirlar={r.iyi} anahtar={x => x.satir} kolonlar={[{ baslik: 'Daire', deger: daireKisa }, { baslik: 'Ad', deger: x => x.ad }, { baslik: 'Soyad', deger: x => x.soyad }, { baslik: 'Cep no', deger: x => x.telefon }, { baslik: 'Durumu', deger: x => ILISKI[x.iliski ?? 'malik'] }, { baslik: 'Plakalar', deger: x => x.plakalar.join(', ') }]} />}</>}
    </div></Pencere>
}

export function Sakinler() {
  const v = useVeri(async () => {
    const [d, dk, k, a, s] = await Promise.all([daireleriGetir(), oku('daire_kisileri', q => q.is('bitis', null)), oku('kisiler'), oku('araclar', q => q.order('plaka')), oku('siteler')]); const dm = new Map(d.map(x => [x.id, x])), km = new Map(k.map(x => [x.id, x]))
    return { hedef: s[0]?.daire_sayisi ?? 81, l: dk.map(b => ({ ...dm.get(b.daire_id), ...km.get(b.kisi_id), ...adAyir(km.get(b.kisi_id) ?? {}), tamAd: km.get(b.kisi_id)?.ad, id: b.id, iliski: b.iliski, iletisim: b.iletisim, plakalar: a.filter(x => x.kisi_id === b.kisi_id && x.daire_id === b.daire_id).map(x => x.plaka) }) as Satir).sort((x, y) => daireSirasi(x, y) || x.tamAd.localeCompare(y.tamAd, 'tr')) }
  })
  const [p, setP] = useState<{ t: 'ekle' | 'yukle' | 'duzelt'; id?: string } | null>(null)
  const yukle = <Dugme simge={Upload} onClick={() => setP({ t: 'yukle' })}>Excel'den yükle</Dugme>
  return <><Baslik alt="Ad, daire, telefon veya plakayla arayın" eylem={<>{yukle}<Dugme tur="ana" simge={Plus} onClick={() => setP({ t: 'ekle' })}>Sakin ekle</Dugme></>}>Sakinler</Baslik><Basvurular sonra={v.yenile} /><OnayBekleyenler sonra={v.yenile} />
    <Durumlu v={v}>{({ l }) => <Sekmeler liste={[{ id: 'liste', ad: 'Sakin listesi', icerik: () => <Kart dolgu={false}><div className="pt-4"><Tablo satirlar={l} sayfa={100} bos="Henüz sakin yok." bosEylem={yukle} disaAd="Sakin listesi" suzgecler={[{ ad: 'Durumu', secenekler: secenek(ILISKI), uyar: (x, f) => x.iliski === f }]}
      kolonlar={[{ baslik: 'Daire No', deger: x => (cokBlok() ? daireKisa(x) : x.kapi_no) }, { baslik: 'Ad', deger: x => x.ad }, { baslik: 'Soyad', deger: x => x.soyad }, { baslik: 'Cep No', deger: x => x.telefon, hucre: x => <Telefon t={x.telefon} /> }, { baslik: 'Plakalar', deger: x => x.plakalar.join(', ') }, { baslik: 'Durumu', deger: x => ILISKI[x.iliski] }]}
      islem={x => <>{waNumara(x.telefon) && <a aria-label={`${x.tamAd} ile WhatsApp'tan yazış`} className="inline-flex min-h-9 items-center gap-1.5 rounded-kontrol border border-cizgikoyu/60 px-3 text-sm font-semibold" target="_blank" rel="noopener noreferrer" href={'https://wa.me/' + waNumara(x.telefon)}><MessageCircle className="size-4" aria-hidden />WhatsApp</a>}<Dugme boy="kucuk" onClick={() => setP({ t: 'duzelt', id: x.id })}>Düzenle</Dugme></>} /></div></Kart> }, { id: 'kiraci', ad: 'Kiracılar', icerik: () => <Kiracilar l={l} /> }]} />}</Durumlu>
    {p?.t === 'ekle' && <SakinForm kapat={() => setP(null)} sonra={v.yenile} />}{p?.t === 'duzelt' && <SakinForm bag={p.id} kapat={() => setP(null)} sonra={v.yenile} />}{p?.t === 'yukle' && <SakinYukle hedef={v.veri?.hedef ?? 81} kapat={() => setP(null)} sonra={v.yenile} />}</>
}
