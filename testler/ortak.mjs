import { kur, olarak } from '../yerel/veritabani.mjs'
import { ornekVeri } from '../yerel/hazirla.mjs'
import assert from 'node:assert/strict'
export { olarak, assert }
export async function bos(daire = 3) {
  const db = await kur()
  const y = (await db.query("insert into auth.users(email,encrypted_password) values('y@demo.test','-') returning id")).rows[0].id
  await db.query("select app.ilk_yonetici('y@demo.test','Y','DEMO')")
  const yon = (q, p) => olarak(db, y, tx => tx.query(q, p)).then(r => r.rows)
  if (daire) await yon('select daire_yukle($1)', [JSON.stringify(Array.from({ length: daire }, (_, i) => ({ blok: 'A', kat: 1, kapi_no: String(i + 1), tip: '3+1', m2: 120, arsa_payi: 10 + i, malik: 'DEMO Kişi ' + (i + 1), baslangic: '2020-01-01' })))])
  const daireler = (await db.query('select id from daireler order by length(kapi_no), kapi_no')).rows.map(r => r.id)
  const kasa = (await db.query("select id from hesaplar where tur='kasa'")).rows[0].id
  return { db, y, yon, daireler, kasa }
}
export async function dolu() { const db = await kur(); return { db, k: await ornekVeri(db) } }
export const hata = (p, re) => assert.rejects(p, e => { assert.match(e.message, re); return true })
export const gun = (n = 0) => new Date(Date.now() + 3 * 36e5 + n * 864e5).toISOString().slice(0, 10)
