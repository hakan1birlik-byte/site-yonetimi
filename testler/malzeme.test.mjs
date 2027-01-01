import { test } from 'node:test'
import { bos, dolu, olarak, assert, hata } from './ortak.mjs'
const { db, k } = await dolu(); const q = (r, s, p) => olarak(db, k[r], tx => tx.query(s, p)).then(x => x.rows)
const L = [{ kategori: 'Temizlik ürünleri', ad: 'Arap sabunu', miktar: 2, birim: 'bidon' }, { ad: 'Özel fırça', miktar: 1, birim: 'adet' }], gonder = (r, l = L, n = 'acele') => q(r, 'select malzeme_gonder($1,$2) no', [JSON.stringify(l), n]).then(x => Number(x[0].no))
test('hazır liste her sitede dolu gelir, bina görevlisi okur ama yalnızca yönetici değiştirir', async () => {
  const s = await q('kapici', 'select * from malzeme_sablonu'); assert.ok(s.length >= 40); assert.ok(['Çamaşır suyu', 'Paspas takımı', 'Temizlik eldiveni'].every(a => s.some(x => x.ad === a))); assert.ok((await (await bos(0)).yon('select 1 from malzeme_sablonu')).length >= 40)
  await hata(q('kapici', "insert into malzeme_sablonu(kategori,ad) values('Diğer','Yeni')"), /row-level security/); assert.equal((await q('kapici', "update malzeme_sablonu set aktif=false returning id")).length, 0)
  await q('yonetici', "insert into malzeme_sablonu(kategori,ad) values('Diğer','Yeni ürün')"); assert.equal((await q('yonetici', "update malzeme_sablonu set aktif=false where ad='Yeni ürün' returning id")).length, 1)
})
test('gönderilen liste arşive girer, numara alır, yöneticiye bildirilir; kimse değiştiremez veya silemez', async () => {
  const a = await gonder('kapici'); assert.equal(await gonder('kapici'), a + 1)
  const l = (await q('kapici', 'select * from malzeme_listeleri where no=$1', [a]))[0]; assert.equal(l.durum, 'yeni'); assert.equal(l.notlar, 'acele'); assert.deepEqual((await q('yonetici', 'select ad, miktar::int m, kategori from malzeme_kalemleri where liste_id=$1 order by sira', [l.id])).map(x => [x.ad, x.m, x.kategori]), [['Arap sabunu', 2, 'Temizlik ürünleri'], ['Özel fırça', 1, 'Diğer']])
  assert.ok((await q('yonetici', "select 1 from bildirimler where baslik='Yeni malzeme listesi'")).length); assert.ok(JSON.stringify((await q('yonetici', 'select yonetici_ozet() o'))[0].o.dikkat).includes('malzeme listesi bekliyor'))
  for (const r of ['kapici', 'yonetici']) for (const s of ['delete from malzeme_listeleri', 'update malzeme_kalemleri set miktar=9', 'delete from malzeme_kalemleri', "insert into malzeme_listeleri(no,isteyen) values(99,'x')"]) await hata(q(r, s), /permission denied/)
})
test('boş veya hatalı liste gönderilemez, yarım kayıt kalmaz; diğer roller göremez', async () => {
  const n = async () => (await db.query('select count(*)::int n from malzeme_listeleri')).rows[0].n, once = await n()
  for (const l of [[], [{ ad: 'X', miktar: 1, birim: 'adet' }], [{ ad: 'Bez', miktar: 0, birim: 'adet' }], [{ ad: 'Bez', miktar: 1 }], [L[0], { ad: 'Bez', miktar: -1, birim: 'adet' }]]) await hata(gonder('kapici', l), /boş|kontrol/)
  for (const r of ['sakin', 'danisma', 'guvenlik']) { await hata(gonder(r), /Yetkiniz/); for (const t of ['malzeme_sablonu', 'malzeme_listeleri', 'malzeme_kalemleri']) assert.equal((await q(r, 'select 1 from ' + t)).length, 0) }
  assert.equal(await n(), once)
})
test('yönetici sonucu işaretler, görevliye bildirilir; kargo kayıtları bina görevlisine kapalıdır', async () => {
  const id = (await q('yonetici', 'select id from malzeme_listeleri order by no limit 1'))[0].id; await hata(q('kapici', "select malzeme_karar($1,'tamam')", [id]), /yönetici/); await q('yonetici', "select malzeme_karar($1,'tamam')", [id]); await hata(q('yonetici', "select malzeme_karar($1,'iptal')", [id]), /sonuçlanmış/)
  assert.ok((await q('kapici', "select 1 from bildirimler where baslik='Malzemeler alındı'")).length)
  await db.query('insert into kargolar(site_id,daire_id) select site_id,id from daireler limit 1'); assert.equal((await q('kapici', 'select 1 from kargolar')).length, 0); assert.ok((await q('danisma', 'select 1 from kargolar')).length)
})
