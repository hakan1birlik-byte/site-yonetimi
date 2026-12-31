import { test } from 'node:test'
import { bos, assert, hata } from './ortak.mjs'
const { db, yon, daireler } = await bos(81)
const donem = async (t, d = '2027-01-01') => (await yon("insert into isitma_donemleri(ad,donem,toplam_gider,vade) values('x',$1,$2,'2027-02-20') returning id", [d, t]))[0].id
const oku = (id, f) => yon('select okuma_kaydet($1,$2)', [id, JSON.stringify(daireler.map((d, i) => ({ daire_id: d, ilk: 100, son: f(i) })).filter(x => x.son !== null))])
test('7.2: 300.000 TL, 450/45.000 birim, 120/9.720 m² = 3.211,11 TL ve toplam kuruşu kuruşuna', async () => {
  const id = await donem(30000000); await hata(yon('select isitma_onayla($1)', [id]), /81 dairenin okuması eksik/)
  await oku(id, i => i === 80 ? null : 100 + (i === 40 ? 450 : i === 0 ? 44550 - 79 * 557 + 557 : 557))
  await hata(yon('select isitma_onayla($1)', [id]), /1 dairenin okuması eksik/)
  const kalan = 45000 - 450 - (44550 - 79 * 557 + 557) - 78 * 557; await oku(id, i => 100 + (i === 40 ? 450 : i === 0 ? 44550 - 79 * 557 + 557 : i === 80 ? kalan : 557))
  const o = await yon('select * from isitma_onizle($1)', [id]), r = o.find(x => x.daire_id === daireler[40])
  assert.equal(Number(r.toplam_tuketim), 45000); assert.equal(Number(r.toplam_m2), 9720); assert.equal(Number(r.tuketim_payi), 210000); assert.equal(Number(r.sabit_pay), 111111); assert.equal(Number(r.tutar), 321111)
  assert.equal(o.reduce((t, x) => t + Number(x.tutar), 0), 30000000)
  assert.equal((await yon('select isitma_onayla($1) n', [id]))[0].n, 81); assert.equal(Number((await yon("select sum(tutar) t from tahakkuklar where kalem='isinma'"))[0].t), 30000000)
  await yon("select isitma_iptal($1,'fatura düzeltildi')", [id]); assert.equal((await yon("select 1 from tahakkuklar where durum='aktif'")).length, 0)
})
test('zor bölünen tutarda da toplam faturaya eşit', async () => { const id = await donem(10000001, '2027-02-01'); await oku(id, i => 100 + (i * 7919) % 613); assert.equal((await yon('select * from isitma_onizle($1)', [id])).reduce((t, x) => t + Number(x.tutar), 0), 10000001) })
test('toplam tüketim sıfırsa dağıtım durur', async () => { const id = await donem(100000, '2027-03-01'); await oku(id, () => 100); await hata(yon('select isitma_onayla($1)', [id]), /sıfır/) })
test('kazan: sınır yokken uyarı yok, sınır aşımı ve düşük sayaç uyarır', async () => {
  const k = s => yon(`insert into kazan_kayitlari(durum,gidis,basinc,sayac) values('calisiyor',${s}) returning uyarilar`).then(r => r[0].uyarilar)
  assert.deepEqual(await k('95,1.5,1000'), []); await yon(`select ayar_kaydet('kazan_sinirlari','{"gidis":{"alt":null,"ust":80},"donus":{},"basinc":{"alt":1,"ust":2}}')`)
  const u = await k('95,0.5,900'); assert.equal(u.length, 3); assert.equal((await yon("select 1 from bildirimler where baslik='Kazan dairesi uyarısı'")).length, 1)
})
