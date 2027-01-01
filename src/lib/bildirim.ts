import { cagir, db } from './veri'
/** Telefon bildirimi: cihaz başına izin, kişi başına abonelik. */
export type Destek = 'var' | 'ios' | 'yok' | 'engelli'
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const yuklu = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const destek = (): Destek => !('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) ? (ios() && !yuklu() ? 'ios' : 'yok') : Notification.permission === 'denied' ? 'engelli' : 'var'
const ad = (id: string) => 'bildirim-' + id
export const secim = (id: string) => { try { return localStorage.getItem(ad(id)) } catch { return null } }
export const secimYaz = (id: string, v: string) => { try { localStorage.setItem(ad(id), v) } catch { /* depolama kapalı */ } }
const kayit = () => Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, r) => setTimeout(() => r(new Error('Bildirim şu anda açılamadı. Sayfayı yenileyip tekrar deneyin.')), 8000))])
const bagla = async (a: PushSubscription, ilk: boolean) => { const j = a.toJSON(); await cagir('push_abone', { p_uc: a.endpoint, p_p256dh: j.keys!.p256dh, p_auth: j.keys!.auth, p_ilk: ilk }) }
const baytlar = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const abonelik = async () => (destek() === 'var' ? (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null : null)

export async function bildirimAc(id: string) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Bildirim izni verilmedi. Tarayıcı ayarlarından bu siteye bildirim izni verebilirsiniz.')
  const k = await kayit(), { data, error } = await db.functions.invoke('bildirim-gonder', { body: { islem: 'anahtar' } }); if (error) throw error
  const ac = () => k.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: baytlar(data.acik) })
  let a: PushSubscription; try { a = await ac() } catch { await (await k.pushManager.getSubscription())?.unsubscribe(); try { a = await ac() } catch { throw new Error('Bu tarayıcı bildirim hizmetine bağlanamadı. Başka bir tarayıcıyla deneyin.') } }
  await bagla(a, true); secimYaz(id, 'acik')
}
export async function bildirimKapat(id: string) { const a = await abonelik(); if (a) { await cagir('push_birak', { p_uc: a.endpoint }); await a.unsubscribe() } secimYaz(id, 'kapali') }
export const bildirimAcikMi = async (id: string) => secim(id) === 'acik' && destek() === 'var' && Notification.permission === 'granted' && !!(await abonelik())
/** Aynı cihazda yeniden giren kişinin aboneliğini geri bağlar */
export async function bildirimEsitle(id: string) { try { if (secim(id) !== 'acik' || destek() !== 'var' || Notification.permission !== 'granted') return; const a = await abonelik(); if (a) await bagla(a, false); else secimYaz(id, '') } catch { /* sonraki girişte yeniden denenir */ } }
/** Çıkış yapılan cihaza artık bu kişinin bildirimi gitmez */
export async function bildirimAyir() { try { await Promise.race([abonelik().then(a => a && cagir('push_birak', { p_uc: a.endpoint })), new Promise(r => setTimeout(r, 2500))]) } catch { /* çıkışı engellemez */ } }
