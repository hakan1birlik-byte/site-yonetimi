// Web Push: gövde şifreleme (RFC 8291, aes128gcm) ve gönderen kimliği (RFC 8292, VAPID). Yalnızca tarayıcı standardı WebCrypto kullanır.
const yaz = (s: string) => new TextEncoder().encode(s)
export const b64 = (b: ArrayBuffer | Uint8Array) => { let s = ''; for (const x of new Uint8Array(b as ArrayBuffer)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
export const coz = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const birlestir = (...p: Uint8Array[]) => { const r = new Uint8Array(p.reduce((t, x) => t + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length } return r }
const hkdf = async (tuz: Uint8Array, girdi: Uint8Array, bilgi: Uint8Array, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: tuz as BufferSource, info: bilgi as BufferSource }, await crypto.subtle.importKey('raw', girdi as BufferSource, 'HKDF', false, ['deriveBits']), n * 8))
const ECDH = { name: 'ECDH', namedCurve: 'P-256' }, ECDSA = { name: 'ECDSA', namedCurve: 'P-256' }

export async function sifrele(metin: string, p256dh: string, auth: string) {
  const alici = coz(p256dh), cift = await crypto.subtle.generateKey(ECDH, true, ['deriveBits']) as CryptoKeyPair, acik = new Uint8Array(await crypto.subtle.exportKey('raw', cift.publicKey))
  const ortak = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', alici as BufferSource, ECDH, false, []) }, cift.privateKey, 256))
  const ikm = await hkdf(coz(auth), ortak, birlestir(yaz('WebPush: info\0'), alici, acik), 32), tuz = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(tuz, ikm, yaz('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(tuz, ikm, yaz('Content-Encoding: nonce\0'), 12)
  const govde = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, await crypto.subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['encrypt']), birlestir(yaz(metin), new Uint8Array([2])) as BufferSource))
  return birlestir(tuz, new Uint8Array([0, 0, 16, 0, acik.length]), acik, govde)
}
export async function anahtarUret() {
  const c = await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify']) as CryptoKeyPair
  return { acik: b64(await crypto.subtle.exportKey('raw', c.publicKey)), gizli: await crypto.subtle.exportKey('jwk', c.privateKey) }
}
export async function vapid(uc: string, k: { acik: string; gizli: JsonWebKey }, ileti: string) {
  const g = b64(yaz('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(yaz(JSON.stringify({ aud: new URL(uc).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: ileti })))
  const imza = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('jwk', k.gizli, ECDSA, false, ['sign']), yaz(g))
  return `vapid t=${g}.${b64(imza)}, k=${k.acik}`
}
