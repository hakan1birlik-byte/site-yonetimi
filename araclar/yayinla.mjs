// npm run yayinla: testleri çalıştırır, uygulamayı derler ve hazır halini gh-pages dalına yükler
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const calistir = (k, a, cwd) => execFileSync(k, a, { cwd, stdio: 'inherit' })
const oku = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
calistir('npm', ['test']); calistir('npm', ['run', 'build'])
const klasor = mkdtempSync(join(tmpdir(), 'yayin-'))
try {
  cpSync('dist', klasor, { recursive: true }); writeFileSync(join(klasor, '.nojekyll'), '')
  const git = (...a) => calistir('git', a, klasor)
  git('init', '-q', '-b', 'gh-pages')
  git('config', 'user.name', oku('config', 'user.name')); git('config', 'user.email', oku('config', 'user.email'))
  git('add', '-A'); git('commit', '-q', '-m', 'Yayın ' + new Date().toISOString().slice(0, 16))
  // gh-pages yalnızca derlenmiş çıktıyı tutar, bu yüzden her seferinde baştan yazılır
  git('-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', 'push', '-q', '-f', oku('remote', 'get-url', 'origin'), 'gh-pages')
} finally { rmSync(klasor, { recursive: true, force: true }) }
