import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
/** Göç dosyalarını sırayla boş bir PostgreSQL'e uygular. Cron dosyası yerelde atlanır. */
export async function kur(veriYolu) {
  const db = new PGlite(veriYolu)
  await db.waitReady
  const var_ = await db.query("select 1 from pg_namespace where nspname='app'")
  if (var_.rows.length) return db
  await db.exec(readFileSync(path.join(kok, 'yerel/taban.sql'), 'utf8'))
  const dizin = path.join(kok, 'supabase/migrations')
  for (const f of readdirSync(dizin).sort()) {
    if (f.includes('zamanlama')) continue
    try { await db.exec(readFileSync(path.join(dizin, f), 'utf8')) } catch (e) { e.message = `${f}: ${e.message} (konum ${e.position ?? '-'})`; throw e }
  }
  return db
}
/** Verilen kullanıcı olarak, RLS açıkken sorgu çalıştırır. */
export const olarak = (db, uid, is, ek = {}) => db.transaction(async tx => {
  await tx.query('select set_config($1,$2,true)', ['request.jwt.claims', uid ? JSON.stringify({ sub: uid, role: 'authenticated', aal: 'aal1', ...ek }) : ''])
  await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
  return is(tx)
})
