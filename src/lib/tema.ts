export type Tema = 'sistem' | 'acik' | 'koyu'
const oku = () => { try { return (localStorage.getItem('tema') as Tema) ?? 'sistem' } catch { return 'sistem' } }
const m = matchMedia('(prefers-color-scheme: dark)')
export function temaUygula(t: Tema = oku()) { try { localStorage.setItem('tema', t) } catch { /* özel gezinme */ } document.documentElement.classList.toggle('koyu', t === 'koyu' || (t === 'sistem' && m.matches)) }
export const tema = oku
m.addEventListener('change', () => temaUygula())
