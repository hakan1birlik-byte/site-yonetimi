import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { cagir, db, hataMetni, oku } from './veri'
import { bildirimAyir } from './bildirim'
import { blokSayisi, type Satir } from './bicim'

export type Ben = { id: string; site_id: string; site_ad: string; ad: string; eposta: string | null; telefon: string | null; rol: 'yonetici' | 'guvenlik' | 'danisma' | 'kapici' | 'sakin'; personel_id: string | null; kisi_id: string | null; giderlerim: boolean; yasal_eksik: boolean }
type Durum = 'bekle' | 'giris' | 'kod' | 'kapali' | 'hata' | 'hazir'
type O = { durum: Durum; hata?: string; ben: Ben; ayar: Record<string, any>; tazele: () => Promise<void>; cik: () => Promise<void> }
const Baglam = createContext<O>(null as any)
export const useOturum = () => useContext(Baglam)

export function OturumSaglayici({ children }: { children: ReactNode }) {
  const [s, setS] = useState<{ durum: Durum; hata?: string; ben?: Ben; ayar: Satir }>({ durum: 'bekle', ayar: {} })
  const tazele = useCallback(async () => {
    try {
      const { data } = await db.auth.getSession(); if (!data.session) return setS({ durum: 'giris', ayar: {} })
      const { data: g } = await db.auth.mfa.getAuthenticatorAssuranceLevel(); if (g && g.nextLevel === 'aal2' && g.currentLevel !== 'aal2') return setS({ durum: 'kod', ayar: {} })
      const ben = await cagir<Ben | null>('ben'); if (!ben) return setS({ durum: 'kapali', ayar: {} })
      const [ayar, b] = await Promise.all([cagir('ayarlar_getir'), oku('bloklar')]); blokSayisi(b.length)
      setS({ durum: 'hazir', ben, ayar: ayar ?? {} })
    } catch (e) { setS(x => (x.durum === 'hazir' ? x : { durum: 'hata', hata: hataMetni(e), ayar: {} })) }
  }, [])
  useEffect(() => {
    void tazele()
    const { data } = db.auth.onAuthStateChange(o => { if (o === 'SIGNED_OUT') setS({ durum: 'giris', ayar: {} }) })
    return () => data.subscription.unsubscribe()
  }, [tazele])
  const cik = useCallback(async () => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('taslak:')) sessionStorage.removeItem(k); await bildirimAyir(); await db.auth.signOut({ scope: 'local' }); setS({ durum: 'giris', ayar: {} }) }, [])
  const d = useMemo(() => ({ ...s, ben: s.ben as Ben, tazele, cik }), [s, tazele, cik])
  return <Baglam.Provider value={d}>{children}</Baglam.Provider>
}
