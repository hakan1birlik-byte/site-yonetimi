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
test('araç ve telefon: sakin ve danışma doğrudan yazamaz, yönetici onaylayınca uygulanır', async () => {
  const benim = (await q('sakin', 'select id from daireler'))[0].id, baska = (await db.query('select daire_id d from araclar where daire_id<>$1', [benim])).rows[0].d
  const iste = (r, p) => q(r, 'select degisiklik_iste(p_tur=>$1,p_daire=>$2,p_arac=>$3,p_plaka=>$4,p_telefon=>$5) id', [p.tur, p.daire ?? null, p.arac ?? null, p.plaka ?? null, p.tel ?? null]).then(x => x[0].id), karar = (id, o) => q('yonetici', "select degisiklik_karar($1,$2,'not')", [id, o])
  const var_ = async p => (await db.query('select * from araclar where plaka=$1', [p])).rows[0]
  for (const r of ['sakin', 'danisma', 'guvenlik', 'kapici']) {
    await hata(q(r, "insert into araclar(daire_id,plaka) values($1,'34 ZZZ 99')", [benim]), /row-level security/)
    assert.equal((await q(r, "update araclar set aciklama='x' returning id")).length, 0, r); assert.equal((await q(r, 'delete from araclar returning id')).length, 0, r)
    await hata(q(r, 'select degisiklik_karar(gen_random_uuid(),true)'), /yönetici/)
  }
  for (const r of ['guvenlik', 'kapici']) await hata(iste(r, { tur: 'arac_ekle', daire: benim, plaka: '34 ZZZ 99' }), /yetkiniz yok/)
  await hata(iste('sakin', { tur: 'arac_ekle', daire: baska, plaka: '34 ZZZ 99' }), /kendi daireniz/); await hata(iste('sakin', { tur: 'arac_ekle', daire: benim, plaka: 'ab' }), /Plakayı kontrol/)
  const t1 = await iste('sakin', { tur: 'arac_ekle', daire: benim, plaka: '06abç 77' }); assert.equal(await var_('06 ABC 77'), undefined, 'onaydan önce kayıt yok')
  await hata(iste('danisma', { tur: 'arac_ekle', daire: baska, plaka: '06ABC77' }), /onay bekleyen/); assert.equal((await q('danisma', 'select 1 from bilgi_degisiklik_talepleri')).length, 0, 'başkasının talebini görmez')
  assert.ok(JSON.stringify((await q('yonetici', 'select yonetici_ozet() o'))[0].o.dikkat).includes('değişikliği onay bekliyor'))
  await karar(t1, true); const a = await var_('06 ABC 77'); assert.equal(a.daire_id, benim); assert.ok(a.kisi_id); await hata(karar(t1, true), /sonuçlanmış/); assert.ok((await q('sakin', 'select 1 from araclar where id=$1', [a.id])).length)
  const t2 = await iste('sakin', { tur: 'arac_degistir', arac: a.id, plaka: '06 ABC 78' }); await karar(t2, false); assert.ok(await var_('06 ABC 77'), 'ret hiçbir şeyi değiştirmez'); assert.equal((await q('sakin', 'select durum,karar_notu n from bilgi_degisiklik_talepleri where id=$1', [t2]))[0].n, 'not')
  await hata(iste('sakin', { tur: 'arac_sil', arac: (await db.query('select id from araclar where daire_id=$1', [baska])).rows[0].id }), /bulunamadı/)
  await karar(await iste('danisma', { tur: 'arac_sil', arac: a.id }), true); assert.equal(await var_('06 ABC 77'), undefined)
  const tel = async () => (await q('sakin', 'select telefon from kisiler'))[0].telefon, once = await tel(), t3 = await iste('sakin', { tur: 'telefon', tel: '5329998877' }); assert.equal(await tel(), once); await hata(iste('danisma', { tur: 'telefon', tel: '5329998877' }), /yetkiniz yok/); await karar(t3, true); assert.equal(await tel(), '0532 999 88 77')
  const t4 = await iste('sakin', { tur: 'arac_ekle', daire: benim, plaka: '06 GRI 11' }); await hata(q('danisma', 'select degisiklik_geri_cek($1)', [t4]), /sonuçlanmış/); await q('sakin', 'select degisiklik_geri_cek($1)', [t4]); await hata(karar(t4, true), /sonuçlanmış/)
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
