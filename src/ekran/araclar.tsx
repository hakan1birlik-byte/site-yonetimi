import { Car, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { daireKisa, type Satir } from '../lib/bicim'
import { useDaireler, useRehber } from '../lib/ortak'
import { useOturum } from '../lib/oturum'
import { cagir, degistir, ekle, oku, sil, useVeri } from '../lib/veri'
import { GONDERILDI, OnayBekleyenler, Taleplerim } from './degisiklikler'
import { FormPencere, Onay, type FAlan } from '../ui/form'
import { Tablo } from '../ui/tablo'
import { Baslik, Bos, Dugme, Durumlu, Kart, SimgeDugme } from '../ui/temel'

const Plaka = ({ p }: { p: string }) => <span className="inline-block whitespace-nowrap rounded-md border border-cizgikoyu/60 bg-yuzey px-2.5 py-0.5 font-bold tabular-nums tracking-wide">{p}</span>

export function Araclar() { const { ben } = useOturum(); return ben.rol === 'sakin' ? <Benim /> : <Hepsi duzenler={ben.rol !== 'guvenlik'} onayli={ben.rol === 'danisma'} /> }

function Pencereler({ p, daireler, kapat, sonra, onayli }: { onayli?: boolean; p: Satir; daireler: { deger: string; etiket: string }[]; kapat: () => void; sonra: () => void }) {
  if (p.sil) return <Onay baslik={`${p.sil.plaka} silinsin mi?`} dugme="Plakayı sil" is={() => (onayli ? cagir('degisiklik_iste', { p_tur: 'arac_sil', p_arac: p.sil.id }) : sil('araclar', p.sil.id))} kapat={kapat} sonra={sonra}>{onayli ? 'Silme isteğiniz yöneticiye gider. Plaka, yönetici onaylayınca listeden kalkar.' : 'Plaka listeden kalkar. İsterseniz sonra yeniden ekleyebilirsiniz.'}</Onay>
  const x = p.x as Satir | undefined
  return <FormPencere baslik={x ? 'Aracı düzenle' : 'Araç ekle'} anahtar={x ? undefined : 'arac'} alt={onayli ? 'Yönetici onayladıktan sonra kaydedilir.' : undefined} dugme={onayli ? 'Onaya gönder' : 'Kaydet'} basari={onayli ? GONDERILDI : 'Araç kaydedildi.'} ilk={x ?? { daire_id: daireler.length === 1 ? daireler[0].deger : null }} alanlar={[{ ad: 'plaka', etiket: 'Plaka', zorunlu: true, ipucu: 'Örnek: 34 ABC 123' }, ...(!x && daireler.length !== 1 ? [{ ad: 'daire_id', etiket: 'Daire', tur: 'secim', zorunlu: true, secenekler: daireler } as FAlan] : []), { ad: 'aciklama', etiket: 'Marka ve renk', ipucu: 'İsteğe bağlı. Örnek: Beyaz otomobil' }]}
    kaydet={d => (onayli ? cagir('degisiklik_iste', { p_tur: x ? 'arac_degistir' : 'arac_ekle', p_arac: x?.id ?? null, p_daire: x ? null : (d.daire_id ?? daireler[0].deger), p_plaka: d.plaka, p_aciklama: d.aciklama }) : x ? degistir('araclar', x.id, { plaka: d.plaka, aciklama: d.aciklama }) : ekle('araclar', { plaka: d.plaka, aciklama: d.aciklama, daire_id: d.daire_id ?? daireler[0].deger }))} kapat={kapat} sonra={sonra} />
}
function Benim() {
  const dr = useDaireler(), v = useVeri(() => oku('araclar', q => q.order('created_at'))); const [p, setP] = useState<Satir | null>(null), [n, setN] = useState(0)
  const eklenir = dr.liste.length > 0
  return <><Baslik alt="Plakanızı danışma ve güvenlik görür. Ekleme ve değişiklikler yönetici onayından sonra geçerli olur." eylem={eklenir && <Dugme tur="ana" simge={Plus} onClick={() => setP({})}>Araç ekle</Dugme>}>Araçlarım</Baslik><Durumlu v={v}>{a => !a.length ? <Kart><Bos baslik="Kayıtlı aracınız yok.">{eklenir ? 'Aracınız varsa plakasını ekleyin. Aracınız yoksa bir şey yapmanız gerekmez.' : 'Hesabınıza bağlı daire yok. Site yönetimine başvurun.'}</Bos></Kart>
    : <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">{a.map(x => <li key={x.id} className="flex items-center gap-3 rounded-kart border bg-yuzey p-4"><Car className="size-6 shrink-0 text-anametin" aria-hidden /><div className="min-w-0 flex-1"><Plaka p={x.plaka} /><p className="mt-1 truncate text-soluk">{[x.aciklama, dr.liste.length > 1 && dr.secenek.find(d => d.deger === x.daire_id)?.etiket].filter(Boolean).join(', ')}</p></div><SimgeDugme etiket={`${x.plaka} düzenle`} simge={Pencil} onClick={() => setP({ x })} /><SimgeDugme etiket={`${x.plaka} sil`} simge={Trash2} onClick={() => setP({ sil: x })} /></li>)}</ul>}</Durumlu><Taleplerim surum={n} />{p && dr.veri && <Pencereler onayli p={p} daireler={dr.secenek} kapat={() => setP(null)} sonra={() => setN(n + 1)} />}</>
}
function Hepsi({ duzenler, onayli }: { duzenler: boolean; onayli: boolean }) {
  const { ben } = useOturum(), r = useRehber(), v = useVeri(() => oku('araclar', q => q.order('plaka'))); const [p, setP] = useState<Satir | null>(null), [n, setN] = useState(0)
  const kisi = (x: Satir) => { const l: Satir[] = r.bul.get(x.daire_id)?.kisiler ?? []; return l.find(k => k.kisi_id === x.kisi_id) ?? l.find(k => k.iletisim) ?? l.at(-1) }
  return <div className="text-base"><Baslik alt="Plakanın bir bölümünü yazarak arayın. Sakinlerin eklediği araçlar da burada görünür." eylem={duzenler && <Dugme tur="ana" simge={Plus} onClick={() => setP({})}>Araç ekle</Dugme>}>Araç Plakaları</Baslik>{ben.rol === 'yonetici' && <OnayBekleyenler sonra={v.yenile} />}<Kart dolgu={false}><Durumlu v={v}>{a => <Tablo satirlar={a} bos="Henüz kayıtlı araç yok." bulunamadi={q => /\d/.test(q) && <Link to={'/misafir-girisi?plaka=' + encodeURIComponent(q.toLocaleUpperCase('tr-TR'))} className="inline-flex min-h-11 items-center rounded-kontrol bg-ana px-4 font-semibold text-anaustu">Kayıtlı değil, ziyaretçi olarak ekle</Link>} disaAd={ben.rol === 'yonetici' ? 'Araç plakaları' : undefined} kolonlar={[{ baslik: 'Plaka', deger: x => x.plaka, hucre: x => <Plaka p={x.plaka} /> }, { baslik: 'Daire', deger: x => { const d = r.bul.get(x.daire_id); return d && daireKisa(d) } }, { baslik: 'Oturan', deger: x => kisi(x)?.ad }, { baslik: 'Telefon', deger: x => kisi(x)?.telefon, hucre: x => kisi(x)?.telefon ? <a className="inline-flex min-h-11 items-center font-medium text-anametin underline underline-offset-4" href={'tel:' + kisi(x)!.telefon.replace(/\s/g, '')}>{kisi(x)!.telefon}</a> : '–' }, { baslik: 'Marka ve renk', deger: x => x.aciklama }]}
    islem={duzenler ? x => <><Dugme boy="kucuk" onClick={() => setP({ x })}>Düzenle</Dugme><Dugme boy="kucuk" onClick={() => setP({ sil: x })}>Sil</Dugme></> : undefined} />}</Durumlu></Kart>{onayli && <Taleplerim surum={n} />}{p && r.veri && <Pencereler onayli={onayli} p={p} daireler={r.secenek} kapat={() => setP(null)} sonra={() => { setN(n + 1); void v.yenile() }} />}</div>
}
