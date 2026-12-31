import { test } from 'node:test'
import { bos, assert, hata, gun } from './ortak.mjs'
const { db, yon, daireler: [a, b, c], kasa } = await bos(3)
const bakiye = async d => (await yon('select * from daire_bakiye where daire_id=$1', [d]))[0]
const ay = gun().slice(0, 7) + '-01'
test('6.4: 3.000 TL, 45 gün gecikme = 225,00 TL', async () => {
  await yon("select tahakkuk_ekle($1,'aidat','2026-01-01',300000,$2,'t')", [a, gun(-45)])
  const x = await bakiye(a); assert.equal(Number(x.gecikme), 22500); assert.equal(Number(x.bakiye), 322500); assert.equal(x.odeme_durumu, 'gecikti')
})
test('kısmi ödemede tazminat kalan anaparadan işler ve iptalde geri döner', async () => {
  // 15 gün 3000 + 30 gün 1000 = 75 + 50 = 125
  const id = (await yon("select tahsilat_ekle($1,200000,$2,'nakit',$3) id", [a, gun(-30), kasa]))[0].id
  let x = await bakiye(a); assert.equal(Number(x.anapara), 100000 + 7500); assert.equal(Number(x.gecikme), 5000)
  await yon("select tahsilat_iptal($1,'yanlış')", [id])
  x = await bakiye(a); assert.equal(Number(x.anapara), 300000); assert.equal(Number(x.gecikme), 22500); assert.equal(Number(x.alacak), 0)
})
test('tam ödeme borcu ve tazminatı kapatır; tazminata tazminat işlemez', async () => {
  await yon("select tahsilat_ekle($1,300000,$2,'nakit',$3)", [a, gun(-15), kasa]) // 30 gün → 150 TL tazminat kaldı
  let x = await bakiye(a); assert.equal(Number(x.anapara), 15000); assert.equal(Number(x.gecikme), 0)
  await yon("select tahsilat_ekle($1,15000,$2,'nakit',$3)", [a, gun(), kasa]); x = await bakiye(a); assert.equal(Number(x.bakiye), 0); assert.equal(x.odeme_durumu, 'odendi')
})
test('fazla ödeme alacak kalır, sonraki borçtan düşer', async () => {
  await yon("select tahsilat_ekle($1,50000,$2,'nakit',$3)", [b, gun(), kasa]); assert.equal(Number((await bakiye(b)).bakiye), -50000)
  await yon("select toplu_tahakkuk('aidat',$1,$2,'x','esit',120000,'daire_basi')", [ay, gun(5)])
  const x = await bakiye(b); assert.equal(Number(x.anapara), 70000); assert.equal(Number(x.alacak), 0); assert.equal(x.odeme_durumu, 'kismi')
})
test('aynı ay ikinci kez borçlandırılamaz; işlev atlansa bile veritabanı engeller', async () => {
  await hata(yon("select toplu_tahakkuk('aidat',$1,$2,'x','esit',120000,'daire_basi')", [ay, gun(5)]), /zaten borçlandırılmış/)
  await hata(db.query("insert into tahakkuklar(site_id,daire_id,donem,kalem,tutar,vade,otomatik) select site_id,id,$2,'aidat',1,$2,true from daireler where id=$1", [c, ay]), /tek_otomatik/)
})
test('iptal edilen dönem yeniden borçlandırılabilir, ödenen para alacağa döner', async () => {
  for (const t of await yon("select id from tahakkuklar where kalem='aidat' and otomatik and durum='aktif'")) await yon("select tahakkuk_iptal($1,'yanlış tutar')", [t.id])
  assert.equal(Number((await bakiye(b)).bakiye), -50000)
  assert.equal((await yon("select toplu_tahakkuk('aidat',$1,$2,'x','arsa_payi',100000,'toplam') n", [ay, gun(5)]))[0].n, 3)
  assert.equal(Number((await yon("select sum(tutar) t from tahakkuklar where kalem='aidat' and otomatik and durum='aktif'"))[0].t), 100000)
})
test('kasa bakiyesi hareket toplamına eşit; aktarım gelir gider sayılmaz; iptal ters kayıt açar', async () => {
  const banka = (await db.query("select id from hesaplar where tur='banka'")).rows[0].id, kat = (await db.query('select id from gider_kategorileri limit 1')).rows[0].id
  await yon("select aktarim_ekle($1,$2,30000,$3,'x')", [kasa, banka, gun()])
  const g = (await yon("select gider_ekle($1,20000,$2,'x',null,null,null,$3) id", [kat, gun(), kasa]))[0].id
  await yon("select gider_iptal($1,'yanlış')", [g])
  const h = await yon('select b.id,b.bakiye,(select coalesce(sum(tutar),0) from hesap_hareketleri x where x.hesap_id=b.id) t from hesap_bakiye b'); for (const r of h) assert.equal(Number(r.bakiye), Number(r.t))
  assert.equal((await yon('select count(*)::int n from hesap_hareketleri where kaynak_id=$1', [g]))[0].n, 2)
  assert.equal((await yon("select * from gelir_gider($1,$1)", [gun()])).filter(r => r.yon === 'gider').length, 0)
  const top = await yon('select coalesce(sum(tutar),0) t from daire_hareketleri where daire_id=$1', [b]); assert.equal(Number(top[0].t), Number((await bakiye(b)).bakiye))
})
test('elle dağıtım borcu aşamaz, çift istek tek kayıt olur, finans kaydı silinemez', async () => {
  const t = (await yon('select id,kalan from tahakkuk_durum where daire_id=$1 and kalan>0', [c]))[0]
  await hata(yon("select tahsilat_ekle($1,900000,$2,'nakit',$3,null,null,$4)", [c, gun(), kasa, JSON.stringify({ [t.id]: 900000 })]), /borç tutarını aşamaz/)
  const i = crypto.randomUUID(), q = "select tahsilat_ekle($1,100,$2,'nakit',$3,null,null,null,$4) id"
  assert.equal((await yon(q, [c, gun(), kasa, i]))[0].id, (await yon(q, [c, gun(), kasa, i]))[0].id)
  await hata(yon('delete from tahsilatlar'), /permission denied/); await hata(db.query('delete from tahsilatlar'), /silinemez/); await hata(db.query('delete from islem_gecmisi'), /silinemez/)
})
test('banka satırı öneri verir, onaysız tahsilat oluşturmaz, ikinci yüklemede çoğalmaz', async () => {
  const banka = (await db.query("select id from hesaplar where tur='banka'")).rows[0].id, s = JSON.stringify([{ tarih: gun(), aciklama: 'FAST DEMO KİŞİ 3 DAİRE 3 AİDAT', tutar: 40000 }, { tarih: gun(), aciklama: 'KESİNTİ', tutar: -500 }])
  const n = (await yon('select count(*)::int n from tahsilatlar'))[0].n
  assert.deepEqual((await yon('select banka_yukle($1,$2) r', [banka, s]))[0].r, { yeni: 2, tekrar: 0 }); assert.deepEqual((await yon('select banka_yukle($1,$2) r', [banka, s]))[0].r, { yeni: 0, tekrar: 2 })
  const r = (await yon('select * from banka_satirlari where tutar>0'))[0]; assert.equal(r.oneri_daire_id, c); assert.equal((await yon('select count(*)::int n from tahsilatlar'))[0].n, n)
  await yon('select banka_onayla($1,$2)', [r.id, c]); await hata(yon('select banka_onayla($1,$2)', [r.id, c]), /onaylanamaz/)
})
test('işletme projesi: oranı aşan geçici proje engellenir, sınırda geçer', async () => {
  const kat = (await db.query('select id from gider_kategorileri limit 1')).rows[0].id
  const p = async t => { const id = (await yon("insert into isletme_projeleri(ad,baslangic,bitis,onceki_toplam) values('p','2027-01-01','2027-12-31',10000000) returning id"))[0].id; await yon('insert into butce_kalemleri(proje_id,kategori_id,tutar) values($1,$2,$3)', [id, kat, t]); return id }
  await hata(yon("select proje_durum($1,'gecici','2027-01-01')", [await p(12783001)]), /kurulunun onayı gerekir/)
  const ok = await p(12783000); await yon("select proje_durum($1,'gecici','2027-01-01')", [ok])
  assert.equal((await yon('select gecici_bitis::text g from isletme_projeleri where id=$1', [ok]))[0].g, '2027-04-01')
  await hata(yon('update butce_kalemleri set tutar=99999999 where proje_id=$1', [ok]), /taslak/)
})
test('açılış bakiyesi: ikinci giriş farkı yazar, bakiye girilen tutar olur', async () => {
  const h = (await db.query("select id from hesaplar where tur='banka'")).rows[0].id, top = async () => Number((await yon("select sum(tutar) t from hesap_hareketleri where hesap_id=$1 and tur='acilis'", [h]))[0].t)
  await yon('select hesap_acilis($1,500000,current_date)', [h]); assert.equal(await top(), 500000)
  await yon('select hesap_acilis($1,420000,current_date)', [h]); assert.equal(await top(), 420000)
  await hata(yon("select hesap_acilis($1,1,current_date+5)", [h]), /ileri olmayan/)
})
