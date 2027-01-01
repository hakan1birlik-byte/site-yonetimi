import { test } from 'node:test'
import { createECDH, createDecipheriv, hkdfSync, randomBytes, webcrypto } from 'node:crypto'
import { dolu, olarak, assert, hata } from './ortak.mjs'
import { anahtarUret, sifrele, vapid } from '../supabase/functions/bildirim-gonder/sifre.ts'
const { db, k } = await dolu(); const q = (r, s, p) => olarak(db, k[r], tx => tx.query(s, p)).then(x => x.rows)
const servis = (s, p) => db.transaction(async t => { await t.exec('set local role service_role'); return (await t.query(s, p)).rows })
const site = (await db.query('select id from siteler')).rows[0].id, daire = (await db.query("select d.daire_id from profiller p join daire_kisileri d on d.kisi_id=p.kisi_id where p.id=$1 and d.iliski='kiraci'", [k.kiraci])).rows[0].daire_id
const DIGER = ['yonetici', 'guvenlik', 'danisma', 'kapici', 'sakin'], gider = (r, d = daire, ek = {}) => q(r, 'insert into daire_giderleri(daire_id,tur,donem,tutar,dosya_yol) values($1,$2,$3,45000,$4) returning id', [d, 'elektrik', '2027-01-01', ek.yol ?? null])
test('Daire Giderlerim malik ve kiracıya açıktır, kaydı ekleyenden başka kimse göremez, değiştiremez, silemez', async () => {
  assert.equal((await q('kiraci', 'select ben() b'))[0].b.giderlerim, true); assert.equal((await q('sakin', 'select ben() b'))[0].b.giderlerim, true); assert.equal((await q('yonetici', 'select ben() b'))[0].b.giderlerim, false)
  const id = (await gider('kiraci'))[0].id; assert.equal((await q('kiraci', 'select 1 from daire_giderleri')).length, 1)
  for (const r of DIGER) { assert.equal((await q(r, 'select 1 from daire_giderleri')).length, 0, r); assert.equal((await q(r, 'update daire_giderleri set odendi=true returning id')).length, 0); assert.equal((await q(r, 'delete from daire_giderleri returning id')).length, 0); await hata(gider(r), /row-level/) }
  const sd = (await db.query('select d.daire_id i, d.kisi_id k from profiller p join daire_kisileri d on d.kisi_id=p.kisi_id where p.id=$1', [k.sakin])).rows[0]; await gider('sakin', sd.i); assert.equal((await q('sakin', 'select 1 from daire_giderleri')).length, 1, 'malik kendi kaydını görür'); for (const r of ['yonetici', 'danisma']) assert.equal((await q(r, 'select 1 from daire_giderleri')).length, 0); assert.equal((await q('kiraci', 'select 1 from daire_giderleri')).length, 1)
  await db.query("update daire_kisileri set iliski='aile' where kisi_id=$1", [sd.k]); assert.equal((await q('sakin', 'select ben() b'))[0].b.giderlerim, false); await hata(gider('sakin', sd.i), /row-level/); await db.query("update daire_kisileri set iliski='malik' where kisi_id=$1", [sd.k])
  const baska = (await db.query('select id from daireler where id<>$1 limit 1', [daire])).rows[0].id; await hata(gider('kiraci', baska), /row-level/); await hata(q('kiraci', 'insert into daire_giderleri(daire_id,tur,donem,kullanici_id) values($1,$2,$3,$4)', [daire, 'su', '2027-01-01', k.sakin]), /row-level/)
  await hata(q('kiraci', 'update daire_giderleri set kullanici_id=$1', [k.sakin]), /permission denied/); await q('kiraci', 'update daire_giderleri set odendi=true where id=$1', [id])
  assert.equal((await db.query("select 1 from islem_gecmisi where tablo='daire_giderleri'")).rows.length, 0, 'tutarlar yöneticinin gördüğü geçmişe yazılmaz'); await hata(olarak(db, null, t => t.query('select 1 from daire_giderleri')), /permission denied/)
})
test('kiracının belgesini yönetici dahil kimse açamaz; yalnızca kendi dosyasını bağlar ve siler', async () => {
  const yol = `${site}/daire-gider/${k.kiraci}/a.pdf`, koy = (r, y) => q(r, "insert into storage.objects(bucket_id,name) values('belgeler',$1)", [y]), gor = r => q(r, 'select name from storage.objects where name=$1', [yol]).then(x => x.length)
  await koy('kiraci', yol); assert.equal(await gor('kiraci'), 1); for (const r of DIGER) { assert.equal(await gor(r), 0, r); assert.equal((await q(r, 'delete from storage.objects where name=$1 returning name', [yol])).length, 0) }
  await hata(koy('yonetici', `${site}/daire-gider/${k.kiraci}/b.pdf`), /row-level/); await gider('kiraci', daire, { yol }); await hata(gider('kiraci', daire, { yol: `${site}/dekont/${k.sakin}/x.pdf` }), /check constraint/)
  const dek = `${site}/dekont/${k.kiraci}/d.pdf`; await koy('kiraci', dek); assert.equal((await q('kiraci', 'delete from storage.objects where name=$1 returning name', [dek])).length, 0, 'dekont silinemez'); assert.equal((await q('kiraci', 'delete from storage.objects where name=$1 returning name', [yol])).length, 1)
})
test('sitenin gelir ve gideri sakine kapalı, yöneticiye açıktır', async () => { await hata(q('sakin', "select * from gelir_gider('2020-01-01','2030-01-01')"), /Yetkiniz/); await q('yonetici', "select * from gelir_gider('2020-01-01','2030-01-01')") })
test('duyuru, anket ve genel kurul çağrısı uygulamayı kullanan herkese bildirilir', async () => {
  const alan = b => db.query('select kullanici_id i from bildirimler where baslik=$1', [b]).then(r => r.rows.map(x => x.i).sort()), herkes = [...DIGER.slice(1), 'kiraci'].map(r => k[r]).sort()
  await q('yonetici', "insert into duyurular(baslik,metin) values('Su kesintisi','Yarın')"); assert.deepEqual(await alan('Duyuru: Su kesintisi'), herkes)
  await q('yonetici', "insert into anketler(soru,secenekler) values('Boya rengi?','{Mavi,Yeşil}')"); assert.deepEqual(await alan('Yeni anket: Boya rengi?'), herkes)
  await q('yonetici', "insert into toplantilar(tarih,yer) values(now()+interval '9 days','Sığınak')"); assert.deepEqual(await alan('Genel kurul toplantısı'), herkes); await q('yonetici', "insert into toplantilar(tarih) values(now()-interval '9 days')"); assert.equal((await alan('Genel kurul toplantısı')).length, herkes.length, 'geçmiş toplantı bildirilmez')
  await q('yonetici', "insert into duyurular(baslik,metin,hedef,rol,onemli) values('Nöbet','x','rol','danisma',true)"); assert.deepEqual(await alan('Önemli duyuru: Nöbet'), [k.danisma])
  for (const r of ['danisma', 'kapici']) { const a = (await q(r, 'select id from anketler'))[0].id; await hata(q(r, 'select anket_oyla($1,1)', [a]), /sakinler/) }
})
test('telefon bildirimi: abonelik kişiye bağlanır, kuyruk bir kez gönderilir, kişisel ayrıntı kilit ekranına yazılmaz', async () => {
  const uc = 'https://fcm.googleapis.com/fcm/send/abc', p = 'B'.repeat(87), a = 'x'.repeat(22), al = () => servis('select * from push_al()'); await al()
  await hata(q('sakin', 'select push_abone($1,$2,$3)', ['https://kotu.example/fcm.googleapis.com/', p, a]), /check constraint/); await q('sakin', 'select push_abone($1,$2,$3,true)', [uc, p, a])
  for (const s of ['push_al()', 'push_anahtar()', "push_sil('{}')"]) for (const r of ['yonetici', 'sakin']) await hata(q(r, 'select ' + s), /permission denied/); await hata(q('yonetici', 'select * from push_abonelikleri'), /permission denied/)
  let l = await al(); assert.equal(l.length, 1); assert.equal(l[0].baslik, 'Bildirimler açıldı'); assert.equal((await al()).length, 0, 'ikinci kez gitmez')
  await db.query("select app.bildir($1,'Borç hatırlatması','1.500 TL borcunuz var','/borcum')", [k.sakin]); l = await al(); assert.equal(l[0].metin, null); await q('yonetici', "insert into duyurular(baslik,metin) values('Asansör','Bakımda')"); l = await al(); assert.deepEqual(l.map(x => [x.baslik, x.metin]), [['Duyuru: Asansör', 'Bakımda']])
  await q('danisma', 'select push_abone($1,$2,$3)', [uc, p, a]); await q('sakin', 'select push_birak($1)', [uc]); assert.deepEqual((await db.query('select kullanici_id i from push_abonelikleri')).rows.map(x => x.i), [k.danisma], 'cihazı sonra açan kişiye geçer'); await q('danisma', 'select push_birak($1)', [uc]); assert.equal((await db.query('select 1 from push_abonelikleri')).rows.length, 0)
})
test('bildirim şifresi cihazda çözülür (RFC 8291) ve gönderen imzası geçerlidir (RFC 8292)', async () => {
  const c = createECDH('prime256v1'); c.generateKeys(); const auth = randomBytes(16), m = 'Duyuru: Ğüşiöç €', b = Buffer.from(await sifrele(m, c.getPublicKey('base64url'), auth.toString('base64url')))
  const tuz = b.subarray(0, 16), as = b.subarray(21, 86), h = (s, i, info, n) => Buffer.from(hkdfSync('sha256', i, s, info, n)), ikm = h(auth, c.computeSecret(as), Buffer.concat([Buffer.from('WebPush: info\0'), c.getPublicKey(), as]), 32)
  const d = createDecipheriv('aes-128-gcm', h(tuz, ikm, 'Content-Encoding: aes128gcm\0', 16), h(tuz, ikm, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(b.subarray(-16)); const acik = Buffer.concat([d.update(b.subarray(86, -16)), d.final()]); assert.equal(acik.at(-1), 2); assert.equal(acik.subarray(0, -1).toString(), m)
  const key = await anahtarUret(), v = await vapid('https://web.push.apple.com/x', key, 'https://a.b'), [, t, kk] = v.match(/^vapid t=(.+), k=(.+)$/), [h1, y, s] = t.split('.'); assert.equal(kk, key.acik); assert.equal(JSON.parse(Buffer.from(y, 'base64url')).aud, 'https://web.push.apple.com')
  const pub = await webcrypto.subtle.importKey('raw', Buffer.from(kk, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); assert.ok(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(s, 'base64url'), Buffer.from(h1 + '.' + y)))
})
test('bittikten sonra girilen vardiya "gelmedi" sayılmaz; yasal metinler yeni verileri anlatır', async () => {
  const p = (await db.query("select id,site_id from personel where gorev='danisma' order by sira desc limit 1")).rows[0], t = (await db.query('select id from vardiya_turleri limit 1')).rows[0].id
  const ek = async c => (await db.query("insert into vardiyalar(site_id,personel_id,tur_id,tarih,baslangic,bitis,ara_dk,created_at) values($1,$2,$3,current_date-400,now()-interval '400 days',now()-interval '399 days 16 hours',0,now()-$4::interval) returning id", [p.site_id, p.id, t, c])).rows[0].id, s = id => db.query('select sonuc from mesai_karsilastirma where vardiya_id=$1', [id]).then(r => r.rows[0].sonuc)
  const a = await ek('0'); assert.equal(await s(a), 'kayit_yok'); await db.query('delete from vardiyalar where id=$1', [a]); assert.equal(await s(await ek('401 days')), 'gelmedi')
  const m = r => olarak(db, null, x => x.query('select yasal_metinler($1) m', [r])).then(x => x.rows[0].m.aydinlatma), sk = await m('sakin'), cl = await m('kapici'); for (const x of [sk, cl]) assert.match(x, /bildirim adresi/); assert.match(sk, /Daire Giderlerim[^.]+yalnızca siz/); assert.ok(!/Daire Giderlerim/.test(cl))
})
