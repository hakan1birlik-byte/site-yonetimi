import { ChevronRight, CheckCircle2, RefreshCw, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ayAdi, bugun, cokBlok, daireKisa, daireUzun, gunAdi, para, ROL, saat, sayi, tarih, yuzde, zaman, type Satir } from '../lib/bicim'
import { cagir, oku, useTazele, useVeri } from '../lib/veri'
import { daireSirasi } from '../lib/ortak'
import { Baslik, Bos, cx, Dugme, DURUM, Durumlu, Ilerleme, Kart, Olculer, Rozet, TON } from '../ui/temel'
import { DaireKarti } from './daireler'
import { Basvurular } from './degisiklikler'
import { DuyuruPanosu } from './duyurular'
import { NobetKarti, OkunmamisMesaj } from './mesajlar'

export function AnaYonetici() {
  const v = useVeri(async () => { const [o, d] = await Promise.all([cagir('yonetici_ozet'), oku('daire_bakiye')]); return { o, d } }); useTazele(v.yenile)
  return <><Baslik alt={`${tarih(bugun())} ${gunAdi(bugun(), 'long')}`} eylem={<><Link to="/mesajlar?kisi=grup" className="inline-flex min-h-11 items-center gap-2 rounded-kontrol bg-ana px-4 font-semibold text-anaustu"><Users className="size-[18px]" aria-hidden />Görevlilere yaz</Link><Dugme simge={RefreshCw} onClick={v.yenile} bekliyor={v.yukleniyor}>Yenile</Dugme></>}>Ana Ekran</Baslik><Basvurular sonra={v.yenile} /><div className="mb-5 space-y-5"><OkunmamisMesaj /><DuyuruPanosu /><NobetKarti /></div><Durumlu v={v}>{({ o, d }) => <Icerik o={o} d={d} yenile={v.yenile} />}</Durumlu></>
}
function Icerik({ o, d, yenile }: { o: Satir; d: Satir[]; yenile: () => void }) {
  const t = o.tahsilat, oran = t.tahakkuk ? (t.tahsil / t.tahakkuk) * 100 : 0, son = o.isitma.son
  const fark = o.isitma.gecen_ay > 0 ? ((o.isitma.bu_ay - o.isitma.gecen_ay) / o.isitma.gecen_ay) * 100 : null
  return (
    <div className="space-y-5">
      <Kart baslik="Dikkat isteyenler" dolgu={false}>
        {o.dikkat.length ? <ul className="divide-y border-t">{o.dikkat.map((x: Satir, i: number) => <li key={i}><Link to={x.link} className="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-yuzey2 sm:px-5"><Rozet ton={x.onem === '1' ? 'kotu' : x.onem === '2' ? 'uyari' : 'notr'}>{x.onem === '1' ? 'Acil' : x.onem === '2' ? 'Bekliyor' : 'Bilgi'}</Rozet><span className="min-w-0 flex-1">{x.metin}</span><ChevronRight className="size-5 shrink-0 text-soluk" aria-hidden /></Link></li>)}</ul>
          : <p className="flex items-center gap-2 border-t px-5 py-5 font-medium text-iyi"><CheckCircle2 className="size-5" aria-hidden />Bugün acil bir iş yok.</p>}
      </Kart>
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Kart baslik={`${ayAdi(bugun())} tahsilatı`} eylem={<Link className="inline-flex min-h-9 items-center font-medium text-anametin underline underline-offset-4" to="/aidat">Borçları aç</Link>}>
          {t.tahakkuk ? <><p className="flex flex-wrap items-baseline gap-x-3"><span className="text-3xl font-bold tabular-nums">{para(t.tahsil)}</span><span className="text-soluk">/ {para(t.tahakkuk)}</span></p><div className="my-3"><Ilerleme oran={oran} etiket="Tahsilat yüzdesi" /></div>
            <dl className="grid grid-cols-3 gap-4"><div><dt className="text-sm text-soluk">Tahsilat</dt><dd className="text-lg font-semibold">{yuzde(oran)}</dd></div><div><dt className="text-sm text-soluk">Kalan</dt><dd className="text-lg font-semibold tabular-nums">{para(t.kalan)}</dd></div><div><dt className="text-sm text-soluk">Ödemeyen</dt><dd className="text-lg font-semibold">{t.odemeyen} daire</dd></div></dl></>
            : <Bos baslik="Bu ay henüz borçlandırma yapılmadı." eylem={<Link to="/aidat?sekme=borclandir" className="font-semibold text-anametin underline">Aidatı borçlandır</Link>} />}
        </Kart>
        <Kart baslik="Şu anda görevde" eylem={<Link className="inline-flex min-h-9 items-center font-medium text-anametin underline underline-offset-4" to="/personel">Planı aç</Link>}>
          {o.gorevde.length ? <ul className="space-y-3">{o.gorevde.map((g: Satir, i: number) => <li key={i} className="flex justify-between gap-3"><span><span className="block font-semibold">{g.ad}</span><span className="text-sm text-soluk">{ROL[g.gorev]}</span></span><span className="text-right text-sm text-soluk">{saat(g.giris)} girişli<br />{g.bitis && `${saat(g.bitis)} bitiş`}</span></li>)}</ul> : <p className="text-soluk">Şu anda giriş yapmış personel yok.</p>}
          {o.siradaki.length > 0 && <div className="mt-4 border-t pt-3"><p className="text-sm text-soluk">Sıradaki</p>{o.siradaki.map((g: Satir, i: number) => <p key={i} className="flex justify-between"><span>{g.ad}</span><span className="tabular-nums text-soluk">{tarih(g.baslangic) !== tarih(bugun()) && tarih(g.baslangic).slice(0, 5) + ' '}{saat(g.baslangic)}</span></p>)}</div>}
        </Kart>
      </div>
      <Olculer liste={[{ ad: 'Kasa', deger: para(o.para.kasa) }, { ad: 'Banka', deger: para(o.para.banka) }, { ad: 'Bu ay gelir', deger: para(o.para.gelir), ton: 'iyi' }, { ad: 'Bu ay gider', deger: para(o.para.gider) }, { ad: 'Toplam alacak', deger: para(o.toplam_borc), alt: 'Bütün dönemler, tazminat dahil' }]} />
      <Kart baslik="Isıtma" eylem={<Link className="inline-flex min-h-9 items-center font-medium text-anametin underline underline-offset-4" to="/isitma">Isıtmayı aç</Link>}>
        {son ? <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4"><div><dt className="text-sm text-soluk">Kazan</dt><dd className="mt-1"><Rozet d={son.durum} /></dd><dd className="mt-1 text-sm text-soluk">{zaman(son.zaman)}</dd></div><div><dt className="text-sm text-soluk">Gidiş / dönüş suyu</dt><dd className="text-lg font-semibold">{sayi(son.gidis)} / {sayi(son.donus)} °C</dd></div><div><dt className="text-sm text-soluk">Basınç</dt><dd className="text-lg font-semibold">{sayi(son.basinc)} bar</dd></div>
          <div><dt className="text-sm text-soluk">Bu ay gaz</dt><dd className="text-lg font-semibold">{sayi(o.isitma.bu_ay)} m³</dd><dd className="text-sm text-soluk">Geçen ay {sayi(o.isitma.gecen_ay)} m³{fark !== null && ` (${fark > 0 ? '+' : ''}${sayi(Math.round(fark))}%)`}</dd></div></dl> : <Bos baslik="Henüz kazan kaydı yok.">Bina görevlisi, kazan dairesi formunu doldurunca burada görünür.</Bos>}
      </Kart>
      <DaireHaritasi d={d} yenile={yenile} />
    </div>
  )
}
export function DaireHaritasi({ d, yenile }: { d: Satir[]; yenile: () => void }) {
  const [sec, setSec] = useState<string | null>(null); const sirali = [...d].sort(daireSirasi), bloklar = [...new Set(sirali.map(x => x.blok as string))]
  return (
    <Kart baslik={`${d.length} daire`} alt="Ayrıntı için daireye dokunun" eylem={<ul className="flex flex-wrap gap-1.5" aria-label="Renk açıklaması">{['odendi', 'bekliyor', 'kismi', 'gecikti', 'bos'].map(k => <li key={k}><Rozet d={k}>{DURUM[k][0]} {d.filter(x => x.odeme_durumu === k).length}</Rozet></li>)}</ul>}>
      {!d.length ? <Bos baslik="Henüz daire yok." eylem={<Link to="/daireler" className="font-semibold text-anametin underline">Excel'den yükle</Link>} /> :
        <div className="grid gap-x-8 gap-y-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">{bloklar.map(b => { const l = sirali.filter(x => x.blok === b), katlar = [...new Set(l.map(x => x.kat as number))].sort((a, c) => c - a); return (
          <section key={b} aria-label={cokBlok() ? b + ' Blok' : 'Daireler'}>{cokBlok() && <h3 className="mb-2 font-semibold">{b} Blok</h3>}<div className="space-y-1.5">{katlar.map(k => <div key={k} className="flex gap-2">{katlar.length > 1 && <span className="w-9 shrink-0 pt-2.5 text-sm text-soluk" title={k ? undefined : 'Kat bilgisi girilmedi'}>{k ? `${k}. kat` : '–'}</span>}<div className="grid flex-1 gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(64px,1fr))]">{l.filter(x => x.kat === k).map(x => { const [ad, ton, S] = DURUM[x.odeme_durumu]; return (
            <button key={x.daire_id} type="button" onClick={() => setSec(x.daire_id)} title={`${daireKisa(x)}: ${ad}${x.bakiye > 0 ? ', ' + para(x.bakiye) : ''}`} aria-label={`${daireUzun(x)}, ${ad}${x.bakiye > 0 ? ', borç ' + para(x.bakiye) : ''}`} className={cx('flex min-h-11 items-center justify-between rounded-lg px-2.5 font-bold tabular-nums hover:opacity-75', TON[ton])}>{x.kapi_no}<S className="size-4" aria-hidden /></button>) })}</div></div>)}</div></section>) })}</div>}
      {sec && <DaireKarti id={sec} kapat={() => { setSec(null); yenile() }} />}
    </Kart>
  )
}
