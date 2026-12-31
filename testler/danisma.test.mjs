import { test } from 'node:test'
import { dolu, olarak, assert, hata, gun } from './ortak.mjs'
const { db, k } = await dolu(); const q = (r, s, p) => olarak(db, k[r], tx => tx.query(s, p)).then(x => x.rows)
test('danışma çizelgesi: dört kişi, saatler, izin günü; iznin nedeni görünmez; sakin göremez', async () => {
  const c = await q('danisma', 'select *, gun::text g from danisma_cizelgesi($1,8)', [gun()])
  assert.equal(new Set(c.map(x => x.personel_id)).size, 4); assert.equal(c.length, 32)
  const g = c.filter(x => x.g === c[0].g); assert.equal(g.filter(x => x.durum === 'gorev').length, 3); assert.equal(g.filter(x => x.durum === 'hafta').length, 1)
  const kisi = c.find(x => x.durum === 'gorev' && x.g === gun(2)); assert.equal(kisi.saatler.length, 1)
  await db.query("insert into izinler(site_id,personel_id,tur,baslangic,bitis,aciklama,durum) select site_id,id,'rapor',$2,$2,'gizli neden','onayli' from personel where id=$1", [kisi.personel_id, gun(2)])
  const y = (await q('danisma', 'select *, gun::text g from danisma_cizelgesi($1,1)', [gun(2)])).find(x => x.personel_id === kisi.personel_id)
  assert.equal(y.durum, 'izin'); assert.ok(!/rapor|gizli/.test(JSON.stringify(y)))
  await hata(q('sakin', 'select * from danisma_cizelgesi($1,1)', [gun()]), /Yetkiniz yok/)
})
test('taslak çizelgeyi yönetici görür, danışma görmez', async () => {
  const ay = '2031-03-01', kisi = (await db.query("select id from personel where gorev='danisma' order by sira limit 1")).rows[0].id, t = (await db.query("select id from vardiya_turleri where kod='S'")).rows[0].id
  await q('yonetici', 'select vardiya_ata($1,$2,$3)', [kisi, ay, t]); const al = async (r, g = ay) => (await q(r, 'select * from danisma_cizelgesi($1,1)', [g])).find(x => x.personel_id === kisi)
  assert.equal((await al('yonetici')).durum, 'gorev'); assert.equal((await al('yonetici', '2031-03-02')).durum, 'plansiz'); assert.equal((await q('yonetici', 'select * from danisma_cizelgesi($1,1)', [ay])).filter(x => x.durum === 'hafta').length, 3); const d = await al('danisma'); assert.equal(d.durum, 'plansiz'); assert.deepEqual(d.saatler, [])
})
test('araç: sakin yalnızca kendi dairesine ekler, başkasını göremez ve değiştiremez; plaka düzeltilir ve tekildir', async () => {
  const benim = (await q('sakin', 'select id from daireler'))[0].id, baska = (await db.query('select daire_id d from araclar where daire_id<>$1', [benim])).rows[0].d
  await q('sakin', 'insert into araclar(daire_id,plaka,aciklama) values($1,$2,$3)', [benim, '06abç 77', 'DEMO'])
  const a = await q('sakin', 'select * from araclar'); assert.ok(a.every(x => x.daire_id === benim)); assert.ok(a.some(x => x.plaka === '06 ABC 77'))
  await hata(q('sakin', "insert into araclar(daire_id,plaka) values($1,'34 ZZZ 99')", [baska]), /row-level security/); await hata(q('sakin', "insert into araclar(daire_id,plaka) values($1,'06ABC77')", [benim]), /zaten kayıtlı/); await hata(q('sakin', "insert into araclar(daire_id,plaka) values($1,'ab')", [benim]), /Plakayı kontrol/)
  assert.equal((await q('sakin', "update araclar set aciklama='x' where daire_id=$1 returning id", [baska])).length, 0); assert.equal((await q('sakin', 'delete from araclar where daire_id=$1 returning id', [baska])).length, 0); await hata(q('sakin', 'update araclar set daire_id=$1', [baska]), /permission denied/)
  assert.ok((await q('danisma', 'select 1 from araclar')).length >= 3); assert.equal((await q('kapici', 'select 1 from araclar')).length, 0)
  assert.equal((await q('sakin', "delete from araclar where plaka='06 ABC 77' returning id")).length, 1)
})
test('misafir girişi: saat ve kaydeden sunucudan gelir, sakin giriş yapmış gibi kayıt açamaz', async () => {
  const d = (await q('sakin', 'select id from daireler'))[0].id
  const m = (await q('danisma', "insert into ziyaretciler(ad,daire_id,kisi_sayisi,plaka,durum,kaydeden,giris) values('DEMO M',$1,3,'34 A 1','iceride','sahte','2020-01-01') returning *", [d]))[0]
  assert.equal(m.kaydeden, 'DEMO Danışma 1'); assert.ok(Date.now() - new Date(m.giris) < 60000); assert.equal((await q('danisma', "update ziyaretciler set durum='cikti' where id=$1 returning cikis", [m.id]))[0].cikis !== null, true)
  await hata(q('sakin', "insert into ziyaretciler(ad,daire_id,durum) values('x',$1,'iceride')", [d]), /row-level security/); await hata(q('danisma', "insert into ziyaretciler(ad,kisi_sayisi) values('x',0)"), /check constraint/)
})
test('daireden ayrılanın plakası silinir', async () => {
  const x = (await db.query('select * from araclar where kisi_id is not null limit 1')).rows[0], once = (await db.query('select 1 from araclar')).rows.length; assert.ok(x)
  await db.query('select app.arac_temizle()'); assert.equal((await db.query('select 1 from araclar')).rows.length, once)
  await db.query('update daire_kisileri set baslangic=$3, bitis=$4 where daire_id=$1 and kisi_id=$2', [x.daire_id, x.kisi_id, gun(-90), gun(-1)]); await db.query('select app.arac_temizle()'); assert.equal((await db.query('select 1 from araclar where id=$1', [x.id])).rows.length, 0)
})
