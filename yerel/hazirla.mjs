import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { olarak } from './veritabani.mjs'
export const ozet = s => { const t = randomBytes(16).toString('hex'); return t + ':' + scryptSync(s, t, 32).toString('hex') }
export const dogru = (s, k) => { const [t, h] = k.split(':'); return timingSafeEqual(Buffer.from(h, 'hex'), scryptSync(s, t, 32)) }
/** Yerel deneme hesapları. Yalnızca bu bilgisayardaki geçici veritabanında geçerlidir. */
export const hesaplar = JSON.parse(readFileSync(new URL('./demo-hesaplar.json', import.meta.url), 'utf8'))
export async function ornekVeri(db) {
  const kimlik = {}
  for (const [rol, h] of Object.entries(hesaplar)) kimlik[rol] = (await db.query('insert into auth.users(email,encrypted_password) values ($1,$2) returning id', [h.eposta, ozet(h.sifre)])).rows[0].id
  await db.query('select app.ilk_yonetici($1,$2,$3)', [hesaplar.yonetici.eposta, 'DEMO Yönetici', 'DEMO Sitesi'])
  await db.exec(readFileSync(new URL('../supabase/ornek_veri.sql', import.meta.url), 'utf8'))
  const bir = async (q, p) => (await db.query(q, p)).rows[0].id
  const bag = {
    guvenlik: [await bir("select id from personel where ad='DEMO Güvenlik 1'"), null], danisma: [await bir("select id from personel where gorev='danisma' order by sira"), null], kapici: [await bir("select id from personel where gorev='kapici'"), null],
    sakin: [null, await bir("select k.kisi_id id from daire_kisileri k join daireler d on d.id=k.daire_id join bloklar b on b.id=d.blok_id where b.ad='A' and d.kapi_no='11' and k.iliski='malik'")],
    kiraci: [null, await bir("select kisi_id id from daire_kisileri where iliski='kiraci' and bitis is null order by created_at, id limit 1")],
  }
  for (const [rol, [p, k]] of Object.entries(bag)) await olarak(db, kimlik.yonetici, tx => tx.query('select profil_kaydet($1,$2,$3,$4,$5,$6)', [kimlik[rol], `DEMO ${{ guvenlik: 'Güvenlik 1', danisma: 'Danışma 1', kapici: 'Kapıcı', sakin: 'Sakin A-11', kiraci: 'Kiracı' }[rol]}`, hesaplar[rol].eposta, rol === 'kiraci' ? 'sakin' : rol, p, k]))
  return kimlik
}
