import { test } from 'node:test'
import { dolu, olarak, assert, hata } from './ortak.mjs'
const { db, k } = await dolu(); const q = (r, s, p) => olarak(db, k[r], tx => tx.query(s, p)).then(x => x.rows), EKIP = ['yonetici', 'danisma', 'guvenlik', 'kapici'], SAKIN = ['sakin', 'kiraci']
const ozet = r => q(r, 'select grup_ozet() o').then(x => x[0].o)
test('görevliler grubu: yönetici ve bütün görevliler yazar, okur; sakin hiçbir şey göremez', async () => {
  await q('yonetici', "select grup_gonder('Yarın su kesintisi var')"); await q('kapici', "select grup_gonder('Tamam')")
  for (const r of EKIP) assert.equal((await q(r, 'select 1 from grup_mesajlari')).length, 2, r)
  for (const r of SAKIN) { assert.equal((await q(r, 'select 1 from grup_mesajlari')).length, 0); for (const s of ["select grup_gonder('x')", 'select grup_ozet()', 'select grup_okundu()']) await hata(q(r, s), /Yetkiniz/) }
  await hata(olarak(db, null, t => t.query('select grup_ozet()')), /permission denied/); await hata(q('danisma', "insert into grup_mesajlari(site_id,gonderen_ad,metin) select site_id,'Yönetici','x' from grup_mesajlari"), /permission denied/); await hata(q('danisma', "select grup_gonder('  ')"), /karakter/)
  let o = await ozet('danisma'); assert.deepEqual([o.okunmamis, o.son.metin, o.son.benim], [2, 'Tamam', false]); assert.ok(o.uyeler.length >= 4); assert.equal(o.uyeler[0], 'Yönetici'); assert.equal((await ozet('kapici')).okunmamis, 0)
  assert.deepEqual((await q('danisma', "select baslik from bildirimler where baglanti='/mesajlar?kisi=grup' order by baslik")).length, 2); await q('danisma', 'select grup_okundu()'); assert.equal((await ozet('danisma')).okunmamis, 0); assert.equal((await q('danisma', "select 1 from bildirimler where baglanti='/mesajlar?kisi=grup' and not okundu")).length, 0)
  for (const r of SAKIN) assert.equal((await q(r, "select 1 from bildirimler where baglanti='/mesajlar?kisi=grup'")).length, 0)
})
test('grup mesajını yazan veya yönetici siler, 180 günden eskisi kendiliğinden silinir', async () => {
  const id = async m => (await db.query('select id from grup_mesajlari where metin=$1', [m])).rows[0]?.id
  await hata(q('danisma', 'select grup_sil($1)', [await id('Tamam')]), /kendi mesaj/); await hata(q('kapici', 'select grup_sil($1)', [await id('Yarın su kesintisi var')]), /kendi mesaj/); await q('kapici', 'select grup_sil($1)', [await id('Tamam')]); assert.equal(await id('Tamam'), undefined)
  await q('danisma', "select grup_gonder('Not')"); await q('yonetici', 'select grup_sil($1)', [await id('Not')]); assert.equal(await id('Not'), undefined)
  await db.query("update grup_mesajlari set created_at=now()-interval '181 days'"); await db.query('select app.mesaj_temizle()'); assert.equal((await db.query('select 1 from grup_mesajlari')).rows.length, 0)
})
test('aidat hatırlatması son ödeme gününden bir gün önce yalnızca sakin hesaplarına, bir kez gider', async () => {
  const say = async () => (await db.query("select p.rol, b.metin from bildirimler b join profiller p on p.id=b.kullanici_id where b.baslik='Aidat hatırlatması'")).rows, calis = () => db.query('select app.aidat_hatirlat()'), sakin = (await db.query("select count(*)::int n from profiller where rol='sakin' and aktif")).rows[0].n
  const gun = n => db.query("update app.ayar_varsayilan set deger=deger||jsonb_build_object('son_odeme_gunu', extract(day from app.bugun()+$1::int)::int) where anahtar='aidat'", [n]); await db.query("delete from ayarlar where anahtar in ('aidat','hatirlatma')"); await db.query("update tahakkuklar set durum='iptal' where kalem='aidat'").catch(() => db.exec("alter table tahakkuklar disable trigger user; update tahakkuklar set durum='iptal' where kalem='aidat'; alter table tahakkuklar enable trigger user"))
  await gun(2); await calis(); assert.equal((await say()).length, 0); await gun(1); await calis(); await calis(); const l = await say(); assert.equal(l.length, sakin); assert.ok(l.every(x => x.rol === 'sakin')); assert.equal(l[0].metin, 'Sayın Hanedar Sekizevler sakini, aidat ödememizi lütfen geciktirmeyelim. Teşekkürler, Yönetim')
  await hata(q('yonetici', 'select app.aidat_hatirlat()'), /permission denied/)
  await db.query("delete from bildirimler where baslik='Aidat hatırlatması'"); await db.query("update app.ayar_varsayilan set deger=deger||'{\"uygulama_acik\":false}' where anahtar='hatirlatma'"); await calis(); assert.equal((await say()).length, 0)
})
test('borçlandırılmış aidatta o borcun son ödeme günü esas alınır', async () => {
  const say = async () => (await db.query("select 1 from bildirimler where baslik='Aidat hatırlatması'")).rows.length; await db.query("update app.ayar_varsayilan set deger=deger||'{\"uygulama_acik\":true}' where anahtar='hatirlatma'")
  const ekle = g => db.exec(`alter table tahakkuklar disable trigger user; delete from tahakkuklar where aciklama='deneme'; insert into tahakkuklar(site_id,daire_id,donem,kalem,tutar,vade,aciklama) select site_id,id,date_trunc('month',app.bugun()+1)::date,'aidat',100,app.bugun()+${g},'deneme' from daireler limit 1; alter table tahakkuklar enable trigger user`)
  await ekle(3); await db.query('select app.aidat_hatirlat()'); assert.equal(await say(), 0); await ekle(1); await db.query('select app.aidat_hatirlat()'); assert.ok(await say() > 0)
})
test('kira ve sözleşmeyi yalnızca kiracı ekler, TEBAŞ herkese açık', async () => {
  const d = async r => (await db.query('select d.daire_id i from profiller p join daire_kisileri d on d.kisi_id=p.kisi_id where p.id=$1 and d.bitis is null', [k[r]])).rows[0].i, ekle = async (r, t) => q(r, "insert into daire_giderleri(daire_id,tur,donem) values($1,$2,'2027-01-01')", [await d(r), t])
  for (const t of ['kira', 'sozlesme']) { await hata(ekle('sakin', t), /row-level/); await ekle('kiraci', t) } for (const r of SAKIN) await ekle(r, 'tebas')
})
