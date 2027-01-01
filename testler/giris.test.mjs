import { test } from 'node:test'
import { dolu, olarak, assert, hata } from './ortak.mjs'
const { db, k } = await dolu(); const q = (r, s, p) => olarak(db, k[r], tx => tx.query(s, p)).then(x => x.rows)
const servis = (s, p) => db.transaction(async t => { await t.exec('set local role service_role'); return (await t.query(s, p)).rows })
const metin = async r => (await olarak(db, null, t => t.query('select yasal_metinler($1) m', [r]))).rows[0].m
const kullanici = async n => (await db.query("insert into auth.users(email,encrypted_password) values($1,'-') returning id", [n + '@h.test'])).rows[0].id
const veri = async (rol, ek = {}) => { const m = await metin(rol); return { rol, ad: 'Yeni', soyad: 'Kişi', telefon: '5421112233', daire_no: '55', iliski: 'kiraci', kira: { sahip_ad: 'Ev Sahibi', sahip_telefon: '5321234567', bitis: '2027-08-31' }, aydinlatma: m.aydinlatma_surum, kosullar: m.kosullar_surum, ...ek } }
await db.query("update daireler d set kapi_no=((select sira from bloklar b where b.id=d.blok_id)*27+kapi_no::int)::text, blok_id=(select id from bloklar where ad='A')")
test('yasal metinler girişten önce okunur; sakin ve çalışan metni farklıdır, yer tutucu kalmaz, kabul veya rıza ifadesi yoktur', async () => {
  const s = await metin('sakin'), c = await metin('kapici'); assert.notEqual(s.aydinlatma, c.aydinlatma); assert.equal(s.kosullar_surum, c.kosullar_surum)
  for (const x of [s.aydinlatma, c.aydinlatma, s.kosullar]) { assert.ok(x.length > 800); assert.ok(!/[{}]/.test(x)) }
  for (const x of [s.aydinlatma, c.aydinlatma]) assert.ok(!/kabul ed|onaylıyorum|rıza veri/i.test(x))
})
test('metin onayı: iki belge ayrı kaydedilir, eski sürüm kabul edilmez, metin değişince yeniden istenir', async () => {
  const ben = async () => (await q('sakin', 'select ben() b'))[0].b; assert.equal((await ben()).yasal_eksik, true)
  await hata(q('sakin', "select yasal_onayla('x','y')"), /güncellenmiş/); const m = await metin('sakin'); await q('sakin', 'select yasal_onayla($1,$2)', [m.aydinlatma_surum, m.kosullar_surum]); assert.equal((await ben()).yasal_eksik, false)
  assert.deepEqual((await q('sakin', 'select belge from yasal_onaylar order by belge')).map(x => x.belge), ['aydinlatma', 'kosullar']); await hata(q('sakin', 'delete from yasal_onaylar'), /permission denied/); assert.equal((await q('kapici', 'select 1 from yasal_onaylar')).length, 0)
  const a = (await q('yonetici', "select ayarlar_getir()->'kvkk' a"))[0].a; await q('yonetici', "select ayar_kaydet('kvkk',$1)", [JSON.stringify({ ...a, kosullar: a.kosullar + ' Ek.' })]); assert.equal((await ben()).yasal_eksik, true)
})
test('telefonla giriş: her ekran yalnızca kendi rolünü bulur, istemci çağıramaz', async () => {
  const ara = (t, e) => servis('select * from giris_adaylari($1,$2)', [t, e]).then(r => r.map(x => x.eposta))
  assert.deepEqual(await ara('05000020006', 'kapici'), ['kapici@demo.test']); assert.deepEqual(await ara('+90 500 002 00 06', 'sakin'), []); assert.deepEqual(await ara('5000020011', 'danisma'), ['danisma@demo.test']); assert.deepEqual(await ara('5000020001', 'danisma'), ['guvenlik@demo.test']); assert.deepEqual(await ara('05000020006', 'yonetici'), [])
  for (const s of ["giris_adaylari('05000020006','kapici')", "deneme_yaz('a','b','giris')", "deneme_temizle('a')", "basvuru_denetle('{}')", "basvuru_ekle(gen_random_uuid(),'{}')"]) for (const r of ['yonetici', 'sakin']) await hata(q(r, 'select ' + s), /permission denied/)
  for (const t of ['kayit_basvurulari', 'giris_denemeleri']) await hata(q('yonetici', 'select * from ' + t), /permission denied/)
})
test('şifre denemesi sınırlanır', async () => {
  const d = () => servis("select deneme_yaz('t1','ip1','giris') v").then(r => r[0].v); for (let i = 0; i < 10; i++) assert.equal(await d(), true); assert.equal(await d(), false); await servis("select deneme_temizle('t1')"); assert.equal(await d(), true)
})
test('kayıt: eksik veya eski onayla, olmayan daireyle başvuru alınmaz', async () => {
  const d = async p => (await servis('select basvuru_denetle($1) d', [JSON.stringify(p)]))[0].d
  await hata(d(await veri('sakin', { aydinlatma: 'eski' })), /güncellenmiş/); await hata(d(await veri('sakin', { daire_no: '999' })), /bulunamadı/); await hata(d(await veri('yonetici')), /geçersiz/); await hata(d(await veri('sakin', { telefon: '123' })), /Telefon/); await hata(d(await veri('sakin', { iliski: 'x' })), /Malik/)
  assert.equal(await d(await veri('sakin')), 'tamam'); assert.equal(await d(await veri('kapici', { telefon: '05000020006' })), 'tamam', 'hesabı olanın başvurusu da yöneticiye düşer')
})
test('sakin başvurusu: onaysız hesap çalışmaz, onayla sakin eklenir ve onay kaydı taşınır', async () => {
  const u = await kullanici('b1'); await servis('select basvuru_ekle($1,$2)', [u, JSON.stringify(await veri('sakin'))]); const ben = () => olarak(db, u, t => t.query('select ben() b')).then(r => r.rows[0].b); assert.equal(await ben(), null)
  assert.ok(JSON.stringify((await q('yonetici', 'select yonetici_ozet() o'))[0].o.dikkat).includes('kayıt başvurusu')); for (const r of ['danisma', 'sakin']) { await hata(q(r, 'select * from basvurular()'), /yönetici/); await hata(q(r, 'select basvuru_karar(gen_random_uuid(),true)'), /yönetici/) }
  const b = (await q('yonetici', 'select * from basvurular()'))[0]; assert.equal(b.eslesen, null); assert.ok(b.dairedekiler); await q('yonetici', 'select basvuru_karar($1,true)', [b.id])
  assert.equal((await db.query("select 1 from kisiler where ad='Yeni Kişi'")).rows.length, 1, 'kişi bir kez eklenir'); const x = await ben(); assert.equal(x.rol, 'sakin'); assert.equal(x.telefon, '0542 111 22 33'); assert.equal(x.yasal_eksik, false); assert.equal((await olarak(db, u, t => t.query('select kapi_no from daireler'))).rows[0].kapi_no, '55'); assert.equal((await q('yonetici', 'select * from basvurular()')).length, 0)
})
test('personel başvurusu telefon kartla eşleşirse onaylanır; ret hesabı ve bilgileri siler', async () => {
  const ek = async (n, p) => { const u = await kullanici(n); await servis('select basvuru_ekle($1,$2)', [u, JSON.stringify(p)]); return u }, liste = () => q('yonetici', 'select * from basvurular()')
  const u = await ek('b2', await veri('danisma', { telefon: '05000020012' })); const b = (await liste())[0]; assert.equal(b.eslesen, 'DEMO Danışma 2'); await q('yonetici', 'select basvuru_karar($1,true)', [b.id]); assert.equal((await db.query('select p.ad from personel p join profiller x on x.personel_id=p.id where x.id=$1', [u])).rows[0].ad, 'DEMO Danışma 2')
  const u2 = await ek('b3', await veri('kapici', { telefon: '05420000001' })); const c = (await liste())[0]; await q('yonetici', 'select basvuru_karar($1,false)', [c.id]); assert.equal((await db.query('select 1 from auth.users where id=$1', [u2])).rows.length, 0); assert.equal((await liste()).length, 0)
})
test('e-postayla giriş: başvurudaki, karttaki ve hesaptaki adres bulunur; başka ekranda bulunmaz', async () => {
  const ara = (t, e) => servis('select * from giris_adaylari($1,$2)', [t, e]).then(r => r.length)
  assert.equal(await ara('Danisma@Demo.test', 'danisma'), 1); assert.equal(await ara('danisma@demo.test', 'sakin'), 0); assert.equal(await ara('yok@demo.test', 'danisma'), 0); assert.equal(await ara('yonetici@demo.test', 'yonetici'), 1); assert.equal(await ara('yonetici@demo.test', 'danisma'), 0)
  await hata(servis('select basvuru_denetle($1)', [JSON.stringify(await veri('sakin', { telefon: '05430000009', eposta: 'bozuk' }))]), /E-posta/)
  const u = await kullanici('b9'); await servis('select basvuru_ekle($1,$2)', [u, JSON.stringify(await veri('sakin', { telefon: '05430000009', eposta: 'Zeynep@Ornek.com' }))]); assert.equal(await ara('zeynep@ornek.com', 'sakin'), 0, 'onaydan önce')
  await q('yonetici', 'select basvuru_karar((select id from basvurular()),true)'); assert.equal(await ara('zeynep@ornek.com', 'sakin'), 1); assert.equal(await ara('05430000009', 'sakin'), 1)
  await db.query("update profiller set telefon='0532 000 11 22' where rol='yonetici'"); assert.equal(await ara('5320001122', 'yonetici'), 1); assert.equal((await q('yonetici', 'select ben() b'))[0].b.telefon, '0532 000 11 22')
})
test('kartı olmayan personel onaylanır: yeni kart açılır veya seçilen karta bağlanır', async () => {
  const ek = async (n, p) => { const u = await kullanici(n); await servis('select basvuru_ekle($1,$2)', [u, JSON.stringify(p)]); return [u, (await q('yonetici', 'select id from basvurular()'))[0].id] }, kart = u => db.query('select p.* from personel p join profiller x on x.personel_id=p.id where x.id=$1', [u]).then(r => r.rows[0]), ara = t => servis('select * from giris_adaylari($1,$2)', [t, 'danisma']).then(r => r.length)
  const [u, b] = await ek('p1', await veri('danisma', { ad: 'Hakan', soyad: 'Yeni', telefon: '05440000001' })); await q('yonetici', 'select basvuru_karar($1,true)', [b]); const k1 = await kart(u); assert.equal(k1.ad, 'Hakan Yeni'); assert.equal(k1.gorev, 'danisma'); assert.equal(await ara('05440000001'), 1)
  const d4 = (await db.query("select id from personel where ad='DEMO Danışma 4'")).rows[0].id, kp = (await db.query("select id from personel where gorev='kapici'")).rows[0].id
  const [u2, b2] = await ek('p2', await veri('danisma', { telefon: '05440000002' })); await hata(q('yonetici', 'select basvuru_karar($1,true,$2)', [b2, kp]), /uygun değil/);
  await q('yonetici', 'select basvuru_karar($1,true,$2)', [b2, d4]); const k2 = await kart(u2); assert.equal(k2.id, d4); assert.equal(k2.telefon, '0544 000 00 02'); assert.equal(await ara('05440000002'), 1)
})
test('hesabı olanın başvurusu sessizce düşmez: yönetici görür, onaylayınca yalnızca şifresi değişir', async () => {
  const basvur = async (n, rol, p) => { const u = (await db.query("insert into auth.users(email,encrypted_password) values($1,$2) returning id", [n + '@h.test', 'yeni-' + n])).rows[0].id; await servis('select basvuru_ekle($1,$2)', [u, JSON.stringify(await veri(rol, p))]); return [u, (await q('yonetici', 'select * from basvurular()'))[0]] }
  const sifre = id => db.query('select encrypted_password s from auth.users where id=$1', [id]).then(r => r.rows[0]?.s), sayi = t => db.query('select count(*)::int n from ' + t).then(r => r.rows[0].n)
  const once = [await sayi('profiller'), await sayi('personel'), await sayi('kisiler')], eski = await sifre(k.danisma); await db.query('insert into auth.sessions(user_id) values($1),($2)', [k.danisma, k.kapici])
  const [u, b] = await basvur('h1', 'danisma', { telefon: '05000020011' }); assert.ok(b.hesap); assert.equal(b.hesap_acik, true); assert.ok((await q('yonetici', "select 1 from bildirimler where baslik='Yeni kayıt başvurusu' and metin like 'Yeni Kişi%'")).length)
  assert.equal(await sifre(k.danisma), eski, 'onaydan önce değişmez'); await q('yonetici', 'select basvuru_karar($1,false)', [b.id]); assert.equal(await sifre(k.danisma), eski); assert.equal(await sifre(u), undefined)
  const [u2, b2] = await basvur('h2', 'danisma', { telefon: '05000020011' }); await q('yonetici', 'select basvuru_karar($1,true)', [b2.id]); assert.equal(await sifre(k.danisma), 'yeni-h2'); assert.equal(await sifre(u2), undefined); assert.deepEqual((await db.query('select user_id from auth.sessions')).rows.map(x => x.user_id), [k.kapici]); assert.equal((await q('yonetici', 'select 1 from basvurular()')).length, 0)
  // başka telefonla başvuran personel hesabı olan kartına bağlanır
  const kart = (await db.query('select personel_id p from profiller where id=$1', [k.danisma])).rows[0].p, [, b3] = await basvur('h3', 'danisma', { telefon: '05460000001' }); assert.equal(b3.hesap, null); await q('yonetici', 'select basvuru_karar($1,true,$2)', [b3.id, kart]); assert.equal(await sifre(k.danisma), 'yeni-h3'); assert.equal((await servis("select * from giris_adaylari('05460000001','danisma')")).length, 1)
  assert.deepEqual([await sayi('profiller'), await sayi('personel'), await sayi('kisiler')], once, 'yeni hesap, kart veya kişi açılmaz')
  // sakin başka dairesi için başvurursa aynı hesaba daire eklenir; kapalı hesap onayla açılmaz
  const s = (await db.query('select k.id, k.telefon from profiller p join kisiler k on k.id=p.kisi_id where p.id=$1', [k.sakin])).rows[0], [, b4] = await basvur('h4', 'sakin', { telefon: s.telefon, daire_no: '60' }); assert.ok(b4.hesap); await q('yonetici', 'select basvuru_karar($1,true)', [b4.id]); assert.equal((await db.query("select 1 from daire_kisileri dk join daireler d on d.id=dk.daire_id where dk.kisi_id=$1 and d.kapi_no='60' and dk.bitis is null", [s.id])).rows.length, 1)
  await db.query('update profiller set aktif=false where id=$1', [k.kapici]); const [, b5] = await basvur('h5', 'kapici', { telefon: '05000020006' }); assert.equal(b5.hesap_acik, false); await hata(q('yonetici', 'select basvuru_karar($1,true)', [b5.id]), /kapalı/); await db.query('update profiller set aktif=true where id=$1', [k.kapici])
})
