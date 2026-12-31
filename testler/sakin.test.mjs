import { test } from 'node:test'
import { bos, dolu, assert, hata, olarak } from './ortak.mjs'
const { db, yon, daireler } = await bos(2)
const kaydet = async p => (await yon('select sakin_kaydet($1) id', [JSON.stringify(p)]))[0].id
const plakalar = async () => (await yon('select plaka from araclar order by plaka')).map(r => r.plaka)
const A = { daire_id: daireler[0], ad: 'Ayşe Nur', soyad: 'DEMO', telefon: '+90 532 111 22 33', iliski: 'kiraci', notlar: 'gizli not', plakalar: ['34 abc 123', '34XYZ45'] }
let bag
test('sakin ad, soyad, daire, cep ve birden fazla plakayla kaydedilir', async () => {
  bag = await kaydet(A); const k = (await yon("select k.* from kisiler k join daire_kisileri d on d.kisi_id=k.id where d.id=$1", [bag]))[0]
  assert.equal(k.ad, 'Ayşe Nur DEMO'); assert.equal(k.soyad, 'DEMO'); assert.equal(k.telefon, '0532 111 22 33'); assert.deepEqual(await plakalar(), ['34 ABC 123', '34 XYZ 45'])
  const r = (await yon('select kisi_id from araclar'))[0]; assert.equal(r.kisi_id, k.id, 'araç doğru kişiye bağlı')
})
test('34 abc 123 ile 34ABC123 aynı araç sayılır; hata olursa hiçbir şey kaydedilmez', async () => {
  const n = async () => (await yon('select count(*)::int n from kisiler'))[0].n, once = await n()
  await hata(kaydet({ ...A, daire_id: daireler[1], ad: 'Başka', plakalar: ['34ABC123'] }), /34 ABC 123 plakası zaten kayıtlı/); assert.equal(await n(), once)
  await hata(kaydet({ ...A, ad: 'Tel', telefon: '123', plakalar: [] }), /Telefon/); await hata(kaydet({ ...A, soyad: ' ', plakalar: [] }), /soyad/); assert.equal(await n(), once)
})
test('düzenleme plakaları eşitler, notu değiştirir', async () => {
  await kaydet({ ...A, bag_id: bag, soyad: 'YENİ', notlar: '', plakalar: ['34 abc 123', '06 AA 1234'] }); assert.deepEqual(await plakalar(), ['06 AA 1234', '34 ABC 123']); assert.equal((await yon('select 1 from kisi_notlari')).length, 0)
})
test('dairede tek iletişim kişisi olur; aile bireyi borçtan sorumlu olmaz', async () => {
  await kaydet({ ...A, bag_id: bag, iletisim: true, plakalar: [] }); const b2 = await kaydet({ daire_id: daireler[0], ad: 'Aile', soyad: 'DEMO', telefon: '05330000000', iliski: 'aile', iletisim: true, baslangic: '2000-01-01' })
  assert.deepEqual((await yon('select id from daire_kisileri where iletisim')).map(r => r.id), [b2])
  const aile = (await yon('select kisi_id from daire_kisileri where id=$1', [b2]))[0].kisi_id; for (const k of ['aidat', 'demirbas']) assert.notEqual((await db.query('select app.sorumlu($1,$2) s', [daireler[0], k])).rows[0].s, aile)
})
test('eksik daireler oluşturulur, var olana dokunulmaz', async () => {
  const m2 = (await yon('select m2 from daireler where id=$1', [daireler[0]]))[0].m2
  assert.equal((await yon('select daire_olustur(1,81,9) n'))[0].n, 79); assert.equal((await yon('select daire_olustur(1,81) n'))[0].n, 0)
  assert.equal((await yon('select m2 from daireler where id=$1', [daireler[0]]))[0].m2, m2); assert.equal((await yon("select kat from daireler where kapi_no='81'"))[0].kat, 9); assert.equal((await yon('select 1 from bloklar')).length, 1)
})
test('Excel listesi: 81 daire yüklenir, yeniden yükleme çift kayıt açmaz, hatalı satır numarasıyla döner', async () => {
  const t = await bos(0), y = s => t.yon('select sakin_yukle($1) s', [JSON.stringify(s)]).then(r => r[0].s)
  const l = Array.from({ length: 81 }, (_, i) => ({ satir: i + 2, kapi_no: String(i + 1), ad: 'DEMO', soyad: 'Kişi' + (i + 1), telefon: '5' + String(300000000 + i), iliski: 'malik', plakalar: i % 2 ? [] : [`34 DM ${1000 + i}`] }))
  assert.deepEqual(await y(l), { eklenen: 81, guncellenen: 0, yeni_daire: 81 }); assert.deepEqual(await y(l), { eklenen: 0, guncellenen: 81, yeni_daire: 0 })
  assert.equal((await t.yon('select 1 from araclar')).length, 41); assert.equal((await t.yon("select telefon from kisiler where soyad='Kişi1'"))[0].telefon, '0530 000 00 00')
  await hata(y([{ satir: 7, kapi_no: '90', ad: 'X', soyad: 'Y', telefon: '05320000000', plakalar: ['34DM1000'] }]), /Satır 7: 34 DM 1000/); assert.equal((await t.yon("select 1 from daireler where kapi_no='90'")).length, 0)
})
test('yetki: yalnızca yönetici yazar; güvenlik plakayla sahibi bulur, not ve borç görmez; sakin kendi notunu göremez', async () => {
  const d = await dolu(), q = (rol, s, p) => olarak(d.db, d.k[rol], tx => tx.query(s, p)).then(r => r.rows)
  const sd = (await d.db.query("select dk.id bag, dk.daire_id, dk.kisi_id from daire_kisileri dk join profiller p on p.kisi_id=dk.kisi_id where p.rol='sakin'")).rows[0]
  await q('yonetici', 'select sakin_kaydet($1)', [JSON.stringify({ bag_id: sd.bag, ad: 'DEMO', soyad: 'Sakin', telefon: '05320000001', notlar: 'yalnız yönetici', plakalar: ['34 GZL 77'] })])
  for (const rol of ['guvenlik', 'danisma', 'kapici', 'sakin']) { for (const s of ["sakin_kaydet('{}')", "sakin_yukle('[]')", 'daire_olustur(1,2)']) await hata(q(rol, `select ${s}`), /yönetici/); assert.equal((await q(rol, 'select 1 from kisi_notlari')).length, 0, rol) }
  assert.ok(!JSON.stringify(await q('sakin', 'select * from kisiler')).includes('yalnız yönetici'))
  const a = (await q('guvenlik', "select * from araclar where plaka='34 GZL 77'"))[0], r = (await q('guvenlik', 'select * from daire_rehberi()')).find(x => x.daire_id === a.daire_id); assert.equal(r.kisiler.find(k => k.kisi_id === a.kisi_id).ad, 'DEMO Sakin')
  assert.equal((await q('guvenlik', 'select 1 from daire_bakiye')).length, 0); assert.equal((await q('kapici', 'select 1 from araclar')).length, 0)
})
