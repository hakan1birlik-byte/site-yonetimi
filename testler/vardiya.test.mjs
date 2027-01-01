import { test } from 'node:test'
import { bos, assert, hata, olarak, gun } from './ortak.mjs'
const { db, yon } = await bos(0)
const g = []; for (let i = 1; i <= 4; i++) g.push((await yon("insert into personel(ad,gorev,sira) values($1,'guvenlik',$2) returning id", ['G' + i, i]))[0].id)
const kp = (await yon("insert into personel(ad,gorev) values('K','kapici') returning id"))[0].id
await yon("insert into vardiya_turleri(ad,kod,baslangic,bitis,ara_dk) values('Uzun','U','06:00','20:00',60),('Kısa','K1','14:00','16:00',0)")
const tur = Object.fromEntries((await db.query('select kod,id from vardiya_turleri')).rows.map(r => [r.kod, r.id]))
const denet = ay => yon('select * from vardiya_denetle($1)', [ay])
const yaz = (p, t, k) => db.query('insert into vardiyalar(site_id,personel_id,tarih,tur_id) select site_id,id,$2,$3 from personel where id=$1', [p, t, tur[k]])
const temiz = () => db.exec("delete from vardiyalar; delete from vardiya_planlari; update personel set gece_onay=false; delete from izinler")
const kural = async (ay, k) => (await denet(ay)).filter(r => r.kural === k)

test('Şablon A ayı boşluksuz ve ihlalsiz doldurur, tablo şartnameyle aynı, 23:00–07:00 net 7,5 saat', async () => {
  assert.equal((await yon("select vardiya_sablon_uygula('2027-01-01','A',$1) n", [g]))[0].n, 93)
  assert.deepEqual(await denet('2027-01-01'), [])
  for (const [i, d] of [[0, 'SSAAGG--'], [1, 'AAGG--SS'], [2, 'GG--SSAA'], [3, '--SSAAGG']]) {
    const r = (await db.query("select extract(day from tarih)::int g, t.kod from vardiyalar v join vardiya_turleri t on t.id=v.tur_id where personel_id=$1 and tarih<='2027-01-08'", [g[i]])).rows
    assert.equal(Array.from({ length: 8 }, (_, n) => r.find(x => x.g === n + 1)?.kod ?? '-').join(''), d)
  }
  assert.equal((await db.query("select distinct app.net_saat(v) n from vardiyalar v where tur_id=$1", [tur.G])).rows[0].n, '7.50')
  await yon("select vardiya_yayinla('2027-01-01',true)")
  await yon("select vardiya_sablon_uygula('2027-02-01','A',$1)", [g]); assert.deepEqual(await denet('2027-02-01'), [], 'döngü ay değişiminde bozulmaz')
  await hata(yon("select vardiya_sablon_uygula('2027-01-01','A',$1)", [g]), /yayında/)
})
test('boş nokta yakalanır, uygun kişi önerilir', async () => {
  await yon("select vardiya_ata($1,'2027-01-12',null)", [(await db.query("select personel_id p from vardiyalar where tarih='2027-01-12' and tur_id=$1", [tur.A])).rows[0].p])
  const b = await kural('2027-01-01', 'bos'); assert.equal(b.length, 1); assert.match(b[0].mesaj, /12\.01 15:00 – 12\.01 23:00/)
  assert.ok((await yon("select * from uygun_personel('2027-01-12',$1)", [tur.A])).length >= 1)
  assert.equal((await kural('2027-01-01', 'bos')).length, 1, 'öneri plana kayıt bırakmaz')
})
test('çakışan iki vardiya engellenir', async () => { await temiz(); await yaz(g[0], '2027-03-10', 'S'); await yaz(g[0], '2027-03-10', 'K1'); const r = await kural('2027-03-01', 'cakisma'); assert.equal(r.length, 1); assert.equal(r[0].seviye, 'engelle'); await hata(yon("select vardiya_yayinla('2027-03-01',true)"), /ihlali/) })
test('11 saatten az dinlenme engellenir', async () => { await temiz(); await yaz(g[0], '2027-03-10', 'A'); await yaz(g[0], '2027-03-11', 'S'); assert.equal((await kural('2027-03-01', 'dinlenme'))[0].seviye, 'engelle') })
test('7 günde 24 saat tatil yoksa engellenir', async () => { await temiz(); for (let i = 1; i <= 7; i++) await yaz(g[0], `2027-03-0${i}`, 'S'); assert.equal((await kural('2027-03-01', 'tatil'))[0].seviye, 'engelle'); await db.query("delete from vardiyalar where tarih='2027-03-04'"); assert.equal((await kural('2027-03-01', 'tatil')).length, 0) })
test('günlük 11 saat aşımı engellenir', async () => { await temiz(); await yaz(g[0], '2027-03-10', 'U'); assert.equal((await kural('2027-03-01', 'gunluk'))[0].seviye, 'engelle') })
test('gece 7,5 saat: onaysız engelle, onaylı güvenlikte uyar, kapıcıda her zaman engelle', async () => {
  await temiz(); await yaz(g[0], '2027-03-10', 'GC'); await yaz(kp, '2027-03-10', 'GC'); let r = await kural('2027-03-01', 'gece'); assert.deepEqual(r.map(x => x.seviye), ['engelle', 'engelle'])
  await db.exec('update personel set gece_onay=true'); r = await kural('2027-03-01', 'gece'); assert.equal(r.find(x => x.personel_id === g[0]).seviye, 'uyar'); assert.equal(r.find(x => x.personel_id === kp).seviye, 'engelle')
})
test('haftalık 45 saat aşımı uyarır', async () => { await temiz(); for (const d of ['08', '09', '10', '11', '12']) await yaz(g[0], '2027-03-' + d, 'GN'); const r = await kural('2027-03-01', 'haftalik'); assert.equal(r[0].seviye, 'uyar'); assert.match(r[0].mesaj, /55.00 saat/) })
test('izinli kişiye vardiya engellenir; izin etkisi 52,5 saat gösterir ve çözüm ister', async () => {
  await temiz(); await yaz(g[0], '2027-03-10', 'S'); const iz = (await yon("select izin_iste('yillik','2027-03-09','2027-03-12','x',$1) id", [g[0]]))[0].id
  const e = (await yon('select izin_etkisi($1) e', [iz]))[0].e; assert.equal(e.haftalik_ortalama, 52.5); assert.equal(e.asiyor, true)
  await hata(yon('select izin_karar($1,true)', [iz]), /Yedek personel veya fazla mesai/); await yon("select izin_karar($1,true,'yedek')", [iz])
  assert.equal((await db.query('select 1 from vardiyalar')).rows.length, 0); await yaz(g[0], '2027-03-10', 'S'); assert.equal((await kural('2027-03-01', 'izinli'))[0].seviye, 'engelle')
})
test('mesai: sunucu saati, tek açık kayıt, devir notu zorunlu, personel saatini değiştiremez', async () => {
  await temiz(); const uid = async (p, m) => { const id = (await db.query("insert into auth.users(email,encrypted_password) values($1,'-') returning id", [m])).rows[0].id; await yon("select profil_kaydet($1,'x',$2,'guvenlik',$3,null)", [id, m, p]); return id }
  const u1 = await uid(g[0], 'g1@demo.test'), u2 = await uid(g[1], 'g2@demo.test'), k = (u, q, p) => olarak(db, u, tx => tx.query(q, p)).then(r => r.rows)
  await k(u1, 'select mesai_basla()'); await hata(k(u1, 'select mesai_basla()'), /Zaten/); await hata(k(u1, 'select mesai_bitir()'), /devir notu/)
  await hata(k(u1, "update mesai_kayitlari set giris=now()-interval '2 hours'"), /permission denied/); await hata(k(u1, "insert into mesai_kayitlari(personel_id,gun,giris) values($1,$2,now())", [g[0], gun()]), /permission denied/)
  await hata(k(u1, "select mesai_duzelt(null,$1,now()-interval '3 hours',now(),'x')", [g[0]]), /yönetici/)
  await k(u1, "select mesai_bitir('Olay yok')"); await hata(k(u2, 'select mesai_basla()'), /devir notunu/); await k(u2, 'select mesai_basla(null,true)')
  assert.equal((await k(u2, 'select * from mesai_kayitlari')).length, 1, 'yalnızca kendi kaydını görür')
  const m = (await k(u2, 'select id from mesai_kayitlari'))[0].id; await hata(k(u2, "select mesai_duzeltme_iste($1,now()-interval '2 hours',now()+interval '1 hour','x')", [m]), /Gelecekteki/); await hata(k(u2, "select mesai_duzeltme_iste($1,now()-interval '2 hours',now()-interval '3 hours','x')", [m]), /sonra olmalı/)
  await k(u2, "select mesai_duzeltme_iste($1,now()-interval '2 hours',now(),'unuttum')", [m])
  const d = (await yon('select id from mesai_duzeltmeleri'))[0].id; await yon('select mesai_duzeltme_karar($1,true)', [d]); assert.ok((await yon('select eski_giris,durum from mesai_duzeltmeleri'))[0].eski_giris)
  assert.equal(Number((await yon('select * from puantaj($1)', [new Date(Date.now() + 36e5).toISOString().slice(0, 10)])).find(r => r.personel_id === g[1]).gercek_dk), 120)
  await yon(`select ayar_kaydet('mesai','{"qr_zorunlu":true,"gec_dk":15,"erken_giris_dk":60,"tolerans_dk":5}')`); await hata(k(u1, 'select mesai_basla(null,true)'), /QR/)
  await hata(k(u1, "select mesai_basla('YANLIS00',true)"), /süresi dolmuş/); const kod = (await yon('select qr_kodu() q'))[0].q.kod; await k(u1, 'select mesai_basla($1,true)', [kod]); await hata(k(u1, 'select qr_kodu()'), /Yetkiniz/)
})
