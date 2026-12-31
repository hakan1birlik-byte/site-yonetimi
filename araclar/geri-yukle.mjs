// Yedek JSON dosyasından, Supabase SQL ekranında çalıştırılacak geri yükleme dosyası üretir.
// Aynı projeye:  npm run geri-yukle -- site-yedek-2027-01-04.json
// Yeni projeye:  npm run geri-yukle -- site-yedek-2027-01-04.json --yeni-proje   (önce Authentication > Users'tan yönetici hesabını açın)
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const ad = s => { if (!/^[a-z_0-9]+$/.test(s)) throw new Error('Yedekte beklenmeyen ad: ' + s); return `"${s}"` }
const metin = v => `'${JSON.stringify(v).replaceAll("'", "''")}'`
/** Var olan kayıtlar yedekteki hallerine döner, silinmişler geri gelir. Yedekten sonra eklenenler silinmez. */
export function sqlUret(y, { yeni = false } = {}) {
  if (y?.surum !== 1 || !y.tablolar?.siteler?.length) throw new Error('Bu dosya geçerli bir yedek değil.')
  const s = ['begin;', 'set local standard_conforming_strings = on;', "set local session_replication_role = 'replica'; -- otomatik işlemler geri yüklemede çalışmasın"]
  for (const [t, satirlar] of Object.entries(y.tablolar)) {
    if (!satirlar.length || (yeni && t === 'profiller')) continue // yeni projede eski hesaplar yoktur
    const kol = Object.keys(satirlar[0]), pk = kol.includes('id') ? ['id'] : ['site_id', 'anahtar'], diger = kol.filter(k => !pk.includes(k))
    for (let i = 0; i < satirlar.length; i += 500) s.push(`insert into public.${ad(t)} (${kol.map(ad)}) ${t === 'islem_gecmisi' ? 'overriding system value ' : ''}select ${kol.map(ad)} from jsonb_populate_recordset(null::public.${ad(t)}, ${metin(satirlar.slice(i, i + 500))}::jsonb) on conflict (${pk.map(ad)}) do ${t === 'islem_gecmisi' ? 'nothing' : `update set ${diger.map(k => `${ad(k)} = excluded.${ad(k)}`)}`};`)
  }
  if (y.tablolar.islem_gecmisi?.length) s.push("select setval(pg_get_serial_sequence('public.islem_gecmisi','id'), (select max(id) from public.islem_gecmisi));")
  if (yeni) s.push(`insert into public.profiller (id, site_id, ad, eposta, rol) select id, '${metin(y.tablolar.siteler[0].id).slice(2, -2)}', 'Yönetici', email, 'yonetici' from auth.users order by created_at limit 1;`)
  return [...s, 'commit;'].join('\n') + '\n'
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const f = process.argv[2]; if (!f) { console.error('Yedek dosyasının adını yazın: npm run geri-yukle -- site-yedek-....json'); process.exit(1) }
  const c = f.replace(/\.json$/i, '') + '.sql'; writeFileSync(c, sqlUret(JSON.parse(readFileSync(f, 'utf8')), { yeni: process.argv.includes('--yeni-proje') })); console.log('Hazır: ' + c)
}
