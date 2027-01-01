import { test } from 'node:test'
import { dolu, assert, hata, olarak } from './ortak.mjs'
const { db, k } = await dolu()
const q = (rol, s, p) => olarak(db, k[rol], tx => tx.query(s, p)).then(r => r.rows)
const PARA = ['tahakkuklar', 'tahsilatlar', 'tahsilat_dagitimlari', 'tahakkuk_durum', 'daire_bakiye', 'daire_hareketleri', 'odeme_bildirimleri', 'hesaplar', 'hesap_hareketleri', 'hesap_bakiye', 'giderler', 'banka_satirlari', 'isitma_paylari', 'hatirlatmalar', 'islem_gecmisi', 'isletme_projeleri']
test('81 daire yüklü ve yönetici görüyor', async () => assert.equal((await q('yonetici', 'select 1 from daire_bakiye')).length, 81))
for (const rol of ['guvenlik', 'danisma', 'kapici']) test(`${rol}: borç ve para tablolarından veri dönmez`, async () => {
  for (const t of PARA) assert.equal((await q(rol, `select * from ${t}`)).length, 0, t)
  for (const f of ['yonetici_ozet()', "gelir_gider('2020-01-01','2030-01-01')", 'rapor_aylik(2026)']) await hata(q(rol, `select * from ${f}`), /yetki/i)
  assert.equal((await q(rol, 'select * from kisiler')).length, 0); const r = await q(rol, 'select * from daire_rehberi()'); assert.equal(r.length, 81); assert.deepEqual(Object.keys(r[0].kisiler[0]).sort(), ['ad', 'iletisim', 'iliski', 'kisi_id', 'telefon'])
})
test('sakin yalnızca kendi dairesini okur', async () => {
  const d = (await q('sakin', 'select * from daireler')); assert.equal(d.length, 1); assert.equal(d[0].kapi_no, '11')
  for (const t of ['tahakkuklar', 'tahsilatlar', 'daire_bakiye', 'isitma_paylari', 'sayac_okumalari', 'kargolar', 'daire_hareketleri']) assert.ok((await q('sakin', `select daire_id from ${t}`)).every(r => r.daire_id === d[0].id), t)
  assert.ok((await q('sakin', 'select 1 from tahakkuklar')).length >= 5); assert.equal((await q('sakin', 'select 1 from kisiler')).length, 1)
  for (const t of ['hesaplar', 'giderler', 'personel', 'vardiyalar', 'mesai_kayitlari', 'olaylar', 'kazan_kayitlari', 'gorevler', 'profiller where id<>auth.uid()', 'islem_gecmisi']) assert.equal((await q('sakin', `select 1 from ${t}`)).length, 0, t)
  await hata(q('sakin', 'select * from daire_rehberi()'), /Yetkiniz/); const baska = (await db.query('select id from daireler where id<>$1 limit 1', [d[0].id])).rows[0].id
  await hata(q('sakin', "select odeme_bildir($1,100,'2026-01-01',null,null)", [baska]), /kendi daireniz/); await hata(q('sakin', "select talep_ac('x','ariza',null,null,'normal',null,$1)", [baska]), /Kendi daire/)
  await hata(q('sakin', "insert into ziyaretciler(ad,daire_id,durum,beklenen_tarih) values('x',$1,'bekleniyor','2027-01-01')", [baska]), /row-level/)
})
test('yönetici dışında kimse para, rol, ayar veya vardiya yazamaz', async () => {
  const d = (await db.query('select id from daireler limit 1')).rows[0].id, h = (await db.query('select id from hesaplar limit 1')).rows[0].id
  for (const rol of ['guvenlik', 'danisma', 'kapici', 'sakin']) {
    await hata(q(rol, "select tahsilat_ekle($1,100,'2026-01-01','nakit',$2)", [d, h]), /yönetici/); await hata(q(rol, "select toplu_tahakkuk('aidat','2030-01-01','2030-01-10','x','esit',1,'daire_basi')"), /yönetici/)
    await hata(q(rol, "update profiller set rol='yonetici'"), /permission denied/); await hata(q(rol, "select profil_kaydet(auth.uid(),'x','x','yonetici',null,null)"), /yönetici/); await hata(q(rol, "select ayar_kaydet('gecikme','{}')"), /yönetici/)
    await hata(q(rol, "select vardiya_yayinla('2030-01-01',true)"), /yönetici/); await hata(q(rol, "insert into ayarlar(anahtar,deger) values('gecikme','{}')"), /permission denied/)
    await hata(q(rol, 'select app.gunluk_isler()'), /permission denied/); await hata(q(rol, "select app.tahsilat_yaz($1,100,'2026-01-01','nakit',$2,null,null,null,null)", [d, h]), /permission denied/); await hata(q(rol, 'select gizli_anahtar from siteler'), /permission denied/)
  }
  await hata(q('yonetici', "insert into tahsilatlar(makbuz_no,daire_id,tarih,tutar,yontem,hesap_id) values(999,$1,'2026-01-01',1,'nakit',$2)", [d, h]), /permission denied/)
})
test('oturumsuz istek ve kapatılan hesap hiçbir şey okuyamaz', async () => {
  for (const t of ['daireler', 'siteler', 'tahakkuklar']) await hata(olarak(db, null, tx => tx.query(`select * from ${t}`)), /permission denied/)
  await db.query('update profiller set aktif=false where id=$1', [k.danisma]); assert.equal((await q('danisma', 'select 1 from daireler')).length, 0); await db.query('update profiller set aktif=true where id=$1', [k.danisma])
  await db.query("insert into auth.mfa_factors(user_id,status) values($1,'verified')", [k.yonetici]); assert.equal((await q('yonetici', 'select 1 from daireler')).length, 0, 'kod girilmeden yetki yok')
  assert.equal((await olarak(db, k.yonetici, tx => tx.query('select 1 from daireler'), { aal: 'aal2' })).rows.length, 81); await db.exec('delete from auth.mfa_factors')
})
test('ikinci sitenin yöneticisi ilk siteyi göremez', async () => {
  const u = (await db.query("insert into auth.users(email,encrypted_password) values('b@demo.test','-') returning id")).rows[0].id; await db.query("with s as (insert into siteler(ad) values('B') returning id) insert into profiller(id,site_id,ad,rol) select $1,id,'B','yonetici' from s", [u])
  const b = s => olarak(db, u, tx => tx.query(s)).then(r => r.rows); for (const t of ['daireler', 'tahakkuklar', 'personel', 'kisiler', 'islem_gecmisi where tablo=\'tahsilatlar\'']) assert.equal((await b(`select 1 from ${t}`)).length, 0, t)
  assert.equal((await b('select 1 from siteler')).length, 0 + 1); const t = (await db.query('select id from tahsilatlar limit 1')).rows[0].id; await hata(b(`select tahsilat_iptal('${t}','x')`), /bulunamadı/)
})
test('sakinin talebi kapıcıya atanır, kapanır, sakin sonucu görür', async () => {
  const d = (await q('sakin', 'select id from daireler'))[0].id, kp = (await db.query("select id from personel where gorev='kapici'")).rows[0].id
  const t = (await q('sakin', "select talep_ac('Petek ısınmıyor','ariza','Salon','x','normal',null,$1) id", [d]))[0].id
  assert.equal((await q('kapici', 'select 1 from talepler where id=$1', [t])).length, 0); await q('danisma', "select talep_guncelle($1,'yeni',null,$2)", [t, kp]); assert.equal((await q('kapici', 'select 1 from talepler where id=$1', [t])).length, 1)
  await hata(q('guvenlik', "select talep_guncelle($1,'tamam')", [t]), /bulunamadı/); await q('kapici', "select talep_guncelle($1,'devam')", [t]); await q('kapici', "select talep_guncelle($1,'tamam','Havası alındı')", [t])
  assert.equal((await q('sakin', 'select durum from talepler where id=$1', [t]))[0].durum, 'tamam'); assert.ok((await q('sakin', 'select notlar from talep_hareketleri where talep_id=$1', [t])).some(r => r.notlar === 'Havası alındı'))
})
test('ödeme bildirimi onaylanana kadar borç kapanmaz', async () => {
  const d = (await q('sakin', 'select daire_id, bakiye from daire_bakiye'))[0]; assert.ok(Number(d.bakiye) > 0); await q('sakin', "select odeme_bildir($1,$2,current_date-1,null,null)", [d.daire_id, d.bakiye]); assert.equal((await q('sakin', 'select bakiye from daire_bakiye'))[0].bakiye, d.bakiye)
  const o = (await q('yonetici', "select id from odeme_bildirimleri where durum='bekliyor'"))[0].id; await q('yonetici', "select odeme_bildirimi_karar($1,true,(select id from hesaplar where tur='banka'))", [o]); assert.ok(Number((await q('sakin', 'select bakiye from daire_bakiye'))[0].bakiye) < Number(d.bakiye) / 10)
})
test('günlük işler iki kez çalışsa da çift görev, aidat, gider oluşmaz; eski ziyaretçi silinir', async () => {
  await q('yonetici', `select ayar_kaydet('aidat','{"otomatik":true,"tutar":100000,"tutar_tipi":"daire_basi","yontem":"esit","tahakkuk_gunu":1,"son_odeme_gunu":10}')`)
  await db.exec("update gider_kategorileri set ad=ad; insert into giderler(site_id,kategori_id,tutar,tarih,tekrar_gunu) select site_id,id,5000,current_date-62,1 from gider_kategorileri limit 1; insert into ziyaretciler(site_id,ad,durum) select id,'ESKİ','cikti' from siteler limit 1; alter table ziyaretciler disable trigger user; update ziyaretciler set cikis=now()-interval '91 days' where ad='ESKİ'; alter table ziyaretciler enable trigger user")
  const say = async () => (await db.query("select (select count(*) from gorevler)::int g,(select count(*) from tahakkuklar)::int t,(select count(*) from giderler)::int d,(select count(*) from ziyaretciler where ad='ESKİ')::int z,(select count(*) from bildirimler where tekil like 'hata%')::int h")).rows[0]
  await db.query('select app.gunluk_isler()'); const a = await say(); await db.query('select app.gunluk_isler()'); assert.deepEqual(await say(), a); assert.equal(a.z, 0); assert.equal(a.h, 0); assert.ok((await db.query('select 1 from giderler where kaynak_id is not null')).rows.length >= 1)
  await db.query('select app.gec_kalan_kontrol()')
})
test('işlem geçmişi eski ve yeni değeri tutar', async () => { await q('yonetici', "update personel set telefon='1' where gorev='kapici'"); const r = (await q('yonetici', "select * from islem_gecmisi where tablo='personel' and islem='değişiklik' order by id desc limit 1"))[0]; assert.equal(r.yeni.telefon, '1'); assert.notEqual(r.eski.telefon, '1'); assert.equal(r.kullanici_ad, 'DEMO Yönetici') })
test('işlevlerin tamamı arama yolunu sabitler ve anonim kullanıcıya kapalıdır', async () => {
  assert.deepEqual((await db.query("select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','app') and prosecdef and not coalesce(array_to_string(proconfig,','),'') like '%search_path%'")).rows, [])
  assert.deepEqual((await db.query("select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','app') and has_function_privilege('anon',p.oid,'execute')")).rows, [{ proname: 'yasal_metinler' }])
  assert.deepEqual((await db.query("select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' and not relrowsecurity")).rows, [])
})
test('dışarıdan üyelik: yönetici varken kendi üye olan reddedilir, işlevin açtığı hesap kabul edilir', async () => {
  await hata(db.query("insert into auth.users(email,encrypted_password,raw_app_meta_data) values('disaridan@demo.test','-','{\"provider\":\"email\"}')"), /üyelik kapalı/)
  await db.query("insert into auth.users(email,encrypted_password,raw_app_meta_data) values('iceriden@demo.test','-','{\"acan\":\"yonetim\"}')")
  assert.equal((await db.query("select count(*)::int n from auth.users where email in ('disaridan@demo.test','iceriden@demo.test')")).rows[0].n, 1)
})
