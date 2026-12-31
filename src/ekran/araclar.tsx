import { Car, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Satir } from '../lib/bicim'
import { useDaireler, useRehber } from '../lib/ortak'
import { useOturum } from '../lib/oturum'
import { degistir, ekle, oku, sil, useVeri } from '../lib/veri'
import { FormPencere, Onay, type FAlan } from '../ui/form'
import { Tablo } from '../ui/tablo'
import { Baslik, Bos, Dugme, Durumlu, Kart, SimgeDugme } from '../ui/temel'

const Plaka = ({ p }: { p: string }) => <span className="inline-block whitespace-nowrap rounded-md border border-cizgikoyu/60 bg-yuzey px-2.5 py-0.5 font-bold tabular-nums tracking-wide">{p}</span>

export function Araclar() { const { ben } = useOturum(); return ben.rol === 'sakin' ? <Benim /> : <Hepsi duzenler={ben.rol !== 'guvenlik'} /> }

function Pencereler({ p, daireler, kapat, sonra }: { p: Satir; daireler: { deger: string; etiket: string }[]; kapat: () => void; sonra: () => void }) {
  if (p.sil) return <Onay baslik={`${p.sil.plaka} silinsin mi?`} dugme="Plakayı sil" is={() => sil('araclar', p.sil.id)} kapat={kapat} sonra={sonra}>Plaka listeden kalkar. İsterseniz sonra yeniden ekleyebilirsiniz.</Onay>
  const x = p.x as Satir | undefined
  return <FormPencere baslik={x ? 'Aracı düzenle' : 'Araç ekle'} anahtar={x ? undefined : 'arac'} basari="Araç kaydedildi." ilk={x ?? { daire_id: daireler.length === 1 ? daireler[0].deger : null }} alanlar={[{ ad: 'plaka', etiket: 'Plaka', zorunlu: true, ipucu: 'Örnek: 34 ABC 123' }, ...(!x && daireler.length !== 1 ? [{ ad: 'daire_id', etiket: 'Daire', tur: 'secim', zorunlu: true, secenekler: daireler } as FAlan] : []), { ad: 'aciklama', etiket: 'Marka ve renk', ipucu: 'İsteğe bağlı. Örnek: Beyaz otomobil' }]}
    kaydet={d => (x ? degistir('araclar', x.id, { plaka: d.plaka, aciklama: d.aciklama }) : ekle('araclar', { plaka: d.plaka, aciklama: d.aciklama, daire_id: d.daire_id ?? daireler[0].deger }))} kapat={kapat} sonra={sonra} />
}
function Benim() {
  const dr = useDaireler(), v = useVeri(() => oku('araclar', q => q.order('created_at'))); const [p, setP] = useState<Satir | null>(null)
  const eklenir = dr.liste.length > 0
  return <><Baslik alt="Plakanızı danışma görür; aracınızla ilgili bir durum olursa size ulaşır." eylem={eklenir && <Dugme tur="ana" simge={Plus} onClick={() => setP({})}>Araç ekle</Dugme>}>Araçlarım</Baslik><Durumlu v={v}>{a => !a.length ? <Kart><Bos baslik="Kayıtlı aracınız yok.">{eklenir ? 'Aracınız varsa plakasını ekleyin. Aracınız yoksa bir şey yapmanız gerekmez.' : 'Hesabınıza bağlı daire yok. Site yönetimine başvurun.'}</Bos></Kart>
    : <ul className="grid gap-3 sm:grid-cols-2">{a.map(x => <li key={x.id} className="flex items-center gap-3 rounded-kart border bg-yuzey p-4"><Car className="size-6 shrink-0 text-anametin" aria-hidden /><div className="min-w-0 flex-1"><Plaka p={x.plaka} /><p className="mt-1 truncate text-soluk">{[x.aciklama, dr.liste.length > 1 && dr.secenek.find(d => d.deger === x.daire_id)?.etiket].filter(Boolean).join(', ')}</p></div><SimgeDugme etiket={`${x.plaka} düzenle`} simge={Pencil} onClick={() => setP({ x })} /><SimgeDugme etiket={`${x.plaka} sil`} simge={Trash2} onClick={() => setP({ sil: x })} /></li>)}</ul>}</Durumlu>{p && dr.veri && <Pencereler p={p} daireler={dr.secenek} kapat={() => setP(null)} sonra={v.yenile} />}</>
}
function Hepsi({ duzenler }: { duzenler: boolean }) {
  const { ben } = useOturum(), r = useRehber(), v = useVeri(() => oku('araclar', q => q.order('plaka'))); const [p, setP] = useState<Satir | null>(null)
  const kisi = (x: Satir) => r.bul.get(x.daire_id)?.kisiler.at(-1)
  return <div className="text-base"><Baslik alt="Sakinlerin kendi eklediği plakalar burada toplanır." eylem={duzenler && <Dugme tur="ana" simge={Plus} onClick={() => setP({})}>Araç ekle</Dugme>}>Araç Plakaları</Baslik><Kart dolgu={false}><Durumlu v={v}>{a => <Tablo satirlar={a} bos="Henüz kayıtlı araç yok." disaAd={ben.rol === 'yonetici' ? 'Araç plakaları' : undefined} kolonlar={[{ baslik: 'Plaka', deger: x => x.plaka, hucre: x => <Plaka p={x.plaka} /> }, { baslik: 'Daire', deger: x => { const d = r.bul.get(x.daire_id); return d && `${d.blok} / ${d.kapi_no}` } }, { baslik: 'Oturan', deger: x => kisi(x)?.ad }, { baslik: 'Telefon', deger: x => kisi(x)?.telefon, hucre: x => kisi(x)?.telefon ? <a className="inline-flex min-h-11 items-center font-medium text-anametin underline underline-offset-4" href={'tel:' + kisi(x).telefon.replace(/\s/g, '')}>{kisi(x).telefon}</a> : '–' }, { baslik: 'Marka ve renk', deger: x => x.aciklama }]}
    islem={duzenler ? x => <><Dugme boy="kucuk" onClick={() => setP({ x })}>Düzenle</Dugme><Dugme boy="kucuk" onClick={() => setP({ sil: x })}>Sil</Dugme></> : undefined} />}</Durumlu></Kart>{p && r.veri && <Pencereler p={p} daireler={r.secenek} kapat={() => setP(null)} sonra={v.yenile} />}</div>
}
