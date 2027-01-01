import { test } from 'node:test'
import { dolu, olarak, assert, hata } from './ortak.mjs'
const { db, k } = await dolu(); const q = (r, s, p) => olarak(db, k[r], tx => tx.query(s, p)).then(x => x.rows), yaz = (r, m) => q(r, 'select devir_yaz($1)', [m]), bul = m => q('yonetici', 'select * from devir_notlari where metin=$1', [m]).then(r => r[0])
test('devir notu: danışma, güvenlik ve yönetici yazar; sonraki görevli bir kez okudum der; not değişmez', async () => {
  await yaz('danisma', ' Kapı kolu arızalı '); await yaz('yonetici', 'Yarın bakım var'); for (const r of ['kapici', 'sakin']) await hata(yaz(r, 'deneme'), /Yetkiniz/); await hata(yaz('danisma', ' '), /karakter/)
  const a = await bul('Kapı kolu arızalı'), b = await bul('Yarın bakım var'); assert.ok(a.yazan && a.personel_id); assert.equal(b.yazan, 'DEMO Yönetici'); assert.equal(b.personel_id, null)
  await hata(q('danisma', 'select devir_okudum($1)', [a.id]), /sizin notunuz/); await hata(q('yonetici', 'select devir_okudum($1)', [a.id]), /Yetkiniz/); await q('guvenlik', 'select devir_okudum($1)', [a.id]); await hata(q('guvenlik', 'select devir_okudum($1)', [a.id]), /zaten/); assert.ok((await bul('Kapı kolu arızalı')).onay_zamani)
  for (const s of ["update devir_notlari set metin='x'", 'delete from devir_notlari', "insert into devir_notlari(metin) values('x')"]) await hata(q('danisma', s), /permission denied/); assert.equal((await q('sakin', 'select 1 from devir_notlari')).length, 0)
  await db.query('delete from mesai_kayitlari where cikis is null'); await hata(q('guvenlik', 'select mesai_basla()'), /devir notunu/); await q('guvenlik', 'select mesai_basla(null,true)'); assert.ok((await bul('Yarın bakım var')).onay_zamani, 'güvenlik yöneticinin notunu da okur')
})
