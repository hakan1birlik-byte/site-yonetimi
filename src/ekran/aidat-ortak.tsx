import { useMemo, useState } from 'react'
import { ayAdi, ayBasi, bugun, cokBlok, KALEM, kurus, para, paraGirdi, secenek, tarih, YONTEM, type Satir } from '../lib/bicim'
import { makbuzPdf } from '../lib/disari'
import { daireAdi, useDaireler, waNumara } from '../lib/ortak'
import { cagir, ekle, oku, useVeri } from '../lib/veri'
import { FormPencere, type FAlan } from '../ui/form'
import { Uyari } from '../ui/temel'

export const useHesaplar = () => { const v = useVeri(() => oku('hesap_bakiye', q => q.order('ad'))); return { ...v, secenek: (v.veri ?? []).filter(h => h.aktif).map(h => ({ deger: h.id as string, etiket: h.ad as string })) } }

export function TahsilatForm({ daire, kapat, sonra }: { daire?: string; kapat: () => void; sonra: () => void }) {
  const d = useDaireler(), h = useHesaplar(); const [istek] = useState(() => crypto.randomUUID()); const [elle, setElle] = useState(false), [dag, setDag] = useState<Record<string, string>>({})
  const v = useVeri(async () => (daire ? { b: (await oku('daire_bakiye', q => q.eq('daire_id', daire)))[0], t: await oku('tahakkuk_durum', q => q.eq('daire_id', daire).eq('durum', 'aktif').gt('kalan', 0).order('vade')) } : { b: null as Satir | null, t: [] as Satir[] }), [daire])
  const alanlar = useMemo<FAlan[]>(() => [...(daire ? [] : [{ ad: 'daire', etiket: 'Daire', tur: 'secim', zorunlu: true, secenekler: d.secenek } as FAlan]), { ad: 'tutar', etiket: 'Tutar (TL)', tur: 'para', zorunlu: true }, { ad: 'tarih', etiket: 'Ödeme tarihi', tur: 'tarih', zorunlu: true }, { ad: 'yontem', etiket: 'Ödeme şekli', tur: 'secim', zorunlu: true, secenekler: secenek(YONTEM).slice(0, 2) }, { ad: 'hesap', etiket: 'Hesap', tur: 'secim', zorunlu: true, secenekler: h.secenek }, { ad: 'aciklama', etiket: 'Açıklama' }, { ad: 'dekont', etiket: 'Dekont', tur: 'dosya', klasor: 'dekont' }], [d.secenek, h.secenek, daire])
  if (!v.veri || !h.veri || (!daire && !d.veri)) return null
  const top = Object.values(dag).reduce((t, x) => t + (kurus(x) ?? 0), 0)
  return <FormPencere baslik="Tahsilat al" alt={v.veri.b ? `${daireAdi(v.veri.b)}, toplam borç ${para(v.veri.b.bakiye)}` : undefined} dugme="Tahsilatı kaydet" basari="Tahsilat kaydedildi, makbuz oluştu." kapat={kapat} sonra={sonra} alanlar={alanlar} ilk={{ tutar: v.veri.b && v.veri.b.bakiye > 0 ? v.veri.b.bakiye : null, tarih: bugun(), yontem: 'havale', hesap: h.veri.find(x => x.tur === 'banka' && x.aktif)?.id }}
    kaydet={async x => { if (elle && top > x.tutar) throw new Error('Dağıtılan tutar, ödeme tutarından fazla.'); return cagir('tahsilat_ekle', { p_daire: daire ?? x.daire, p_tutar: x.tutar, p_tarih: x.tarih, p_yontem: x.yontem, p_hesap: x.hesap, p_aciklama: x.aciklama, p_dekont: x.dekont, p_dagitim: elle ? Object.fromEntries(Object.entries(dag).map(([k, y]) => [k, kurus(y) ?? 0]).filter(y => y[1])) : null, p_istek: istek }) }}
    onizleme={x => daire && v.veri!.t.length > 0 && <div className="rounded-kart border p-4"><label className="flex min-h-9 items-center gap-3 font-medium"><input type="checkbox" className="size-5 accent-(--ana)" checked={elle} onChange={e => setElle(e.target.checked)} />Hangi borca sayılacağını ben seçeceğim</label>
      {!elle ? <p className="text-sm text-soluk">Seçmezseniz en eski vadeli borçtan başlanır. Fazlası alacak olarak kalır.</p> : <div className="mt-2 space-y-2">{v.veri!.t.map(t => <label key={t.id} className="flex items-center gap-3"><span className="flex-1">{KALEM[t.kalem]} {ayAdi(t.donem)}<span className="block text-sm text-soluk">Kalan {para(t.kalan)}</span></span><input aria-label={`${KALEM[t.kalem]} ${ayAdi(t.donem)} için tutar`} className="girdi w-36! text-right" inputMode="decimal" value={dag[t.id] ?? ''} placeholder="0,00" onChange={e => setDag({ ...dag, [t.id]: e.target.value })} /></label>)}<p className="text-sm font-medium">Dağıtılan {para(top)}. {(x.tutar ?? 0) - top >= 0 ? `Kalan ${para((x.tutar ?? 0) - top)} en eski borca sayılır.` : 'Ödeme tutarını aşıyor.'}</p></div>}</div>} />
}
export function BorcForm({ daire, kapat, sonra }: { daire: string; kapat: () => void; sonra: () => void }) {
  return <FormPencere baslik="Bu daireye borç ekle" dugme="Borçlandır" kapat={kapat} sonra={sonra} ilk={{ kalem: 'diger', donem: ayBasi(), vade: bugun() }} alanlar={[{ ad: 'kalem', etiket: 'Kalem', tur: 'secim', zorunlu: true, secenekler: secenek(KALEM).filter(k => k.deger !== 'gecikme') }, { ad: 'tutar', etiket: 'Tutar (TL)', tur: 'para', zorunlu: true }, { ad: 'donem', etiket: 'Dönem', tur: 'tarih', zorunlu: true, ipucu: 'Ayın herhangi bir gününü seçin' }, { ad: 'vade', etiket: 'Son ödeme tarihi', tur: 'tarih', zorunlu: true }, { ad: 'aciklama', etiket: 'Açıklama' }]} kaydet={x => cagir('tahakkuk_ekle', { p_daire: daire, p_kalem: x.kalem, p_donem: x.donem, p_tutar: x.tutar, p_vade: x.vade, p_aciklama: x.aciklama })} />
}
export async function makbuzIndir(s: Satir, site: string) {
  const [dg, t, d, k] = await Promise.all([oku('tahsilat_dagitimlari', q => q.eq('tahsilat_id', s.id).eq('aktif', true)), oku('tahakkuklar', q => q.eq('daire_id', s.daire_id)), oku('daire_bakiye', q => q.eq('daire_id', s.daire_id)), s.kisi_id ? oku('kisiler', q => q.eq('id', s.kisi_id)) : Promise.resolve([])])
  const tm = new Map(t.map(x => [x.id, x])); const kalemler = dg.map(x => { const y = tm.get(x.tahakkuk_id); return { ad: y ? `${KALEM[y.kalem]} ${ayAdi(y.donem)}` : 'Borç', tutar: Number(x.tutar) } }), fazla = s.tutar - kalemler.reduce((a, x) => a + x.tutar, 0); if (fazla > 0) kalemler.push({ ad: s.durum === 'iptal' ? 'İptal edilen ödeme' : 'Alacak olarak kalan', tutar: fazla })
  await makbuzPdf({ site, no: s.makbuz_no, tarih: s.tarih, daire: daireAdi(d[0]), kisi: k[0]?.ad ?? '–', tutar: s.tutar, yontem: YONTEM[s.yontem], aciklama: s.aciklama, iptal: s.durum === 'iptal', kalemler })
}
export const mesajDoldur = (m: string, t: Satir, d: Satir, ad: string) => (cokBlok() ? m : m.replace(/\{blok\}\s*(Blok)?\s*/g, '')).replaceAll('{ad}', ad).replaceAll('{blok}', d.blok).replaceAll('{daire}', d.kapi_no).replaceAll('{ay}', ayAdi(t.donem)).replaceAll('{tutar}', paraGirdi(Number(t.kalan) + Number(t.gecikme ?? 0))).replaceAll('{tarih}', tarih(t.vade)).replaceAll('aidatının', t.kalem === 'aidat' ? 'aidatının' : `${KALEM[t.kalem].toLocaleLowerCase('tr-TR')} borcunun`)
/** Hazır mesajla WhatsApp'ı açar; gönderimi yönetici yapar. Seçilmişse iletişim kişisine, yoksa borcun sorumlusuna gider. */
export function waHatirlat(t: Satir, d: Satir, kisiler: Satir[], mesaj?: string) {
  const uygun = kisiler.filter(k => !k.bitis && waNumara(k.telefon)); const k = uygun.find(x => x.iletisim) ?? uygun.find(x => x.kisi_id === t.sorumlu_kisi_id) ?? uygun.find(x => x.iliski !== 'aile'); if (!k) return false
  const w = window.open('', '_blank'); if (w) w.opener = null
  void (async () => { const m = mesaj ?? (await cagir('ayarlar_getir')).hatirlatma.mesaj; const u = `https://wa.me/${waNumara(k.telefon)}?text=${encodeURIComponent(mesajDoldur(m, t, d, k.ad))}`; if (w) w.location.href = u; else location.href = u })()
  return true
}
export const hatirlatildi = (t: Satir, tur: string) => ekle('hatirlatmalar', { daire_id: t.daire_id, tahakkuk_id: t.id, tur })
export const KopyaUyari = () => <Uyari ton="ana">Borç bilgisi yalnızca ilgili kişiye gönderilir. Borçlu listesini ortak gruba veya duyuruya yazmayın.</Uyari>
