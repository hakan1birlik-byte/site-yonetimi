import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { kur } from '../yerel/veritabani.mjs'
import { sqlUret } from '../araclar/geri-yukle.mjs'
import { dolu, olarak, assert } from './ortak.mjs'
test('yedek boş veritabanına geri yüklenir, kayıt ve toplamlar aynı kalır', async () => {
  const { db, k } = await dolu()
  const tablolar = readFileSync(new URL('../src/ekran/ayarlar.tsx', import.meta.url), 'utf8').match(/YEDEK_TABLOLAR = \[(.*?)\]/s)[1].match(/[a-z_]+/g)
  const hepsi = (await db.query("select tablename t from pg_tables where schemaname='public'")).rows.map(r => r.t)
  assert.deepEqual(hepsi.filter(t => !tablolar.includes(t)).sort(), ['anket_oylari', 'bildirimler', 'daire_giderleri', 'giris_denemeleri', 'grup_mesajlari', 'grup_okuma', 'kayit_basvurulari', 'mesaj_arsivi', 'mesajlar', 'push_abonelikleri'], 'yedeğe girmeyen tablo var')
  const y = { surum: 1, tablolar: {} }
  await olarak(db, k.yonetici, async tx => { for (const t of tablolar) y.tablolar[t] = (await tx.query(`select to_jsonb(x) j from (select ${t === 'siteler' ? 'id,ad,adres,daire_sayisi,created_at' : '*'} from ${t}) x`)).rows.map(r => r.j) })
  const yeni = await kur()
  await yeni.exec(sqlUret(JSON.parse(JSON.stringify(y)))); await yeni.exec(sqlUret(y)) // ikinci kez çalışması bozmaz
  // JSON sayıların sondaki sıfırlarını taşımaz (120,000 = 120); bu yüzden değerler karşılaştırılır
  const al = async (d, t) => (await d.query(`select to_jsonb(x) j from (select ${t === 'siteler' ? 'id,ad' : '*'} from ${t}) x`)).rows.map(r => r.j).sort((a, b) => String(a.id).localeCompare(String(b.id)))
  for (const t of tablolar) assert.deepEqual(await al(yeni, t), await al(db, t), t)
  // yepyeni proje: eski hesaplar gelmez, açılan ilk hesap yönetici olur ve verileri görür
  const bosProje = await kur(); const u = (await bosProje.query("insert into auth.users(email,encrypted_password) values('yeni@demo.test','-') returning id")).rows[0].id
  await bosProje.exec(sqlUret(y, { yeni: true }))
  assert.equal((await olarak(bosProje, u, tx => tx.query('select count(*)::int n from daireler'))).rows[0].n, 81)
  assert.ok(y.tablolar.tahakkuklar.length > 81)
})
