import { bugun, para, sayi, tarih, zaman, type Satir } from './bicim'

export type Kolon<T = Satir> = { baslik: string; deger: (s: T) => any; tur?: 'para' | 'sayi' | 'tarih' | 'zaman'; hucre?: (s: T) => any; toplam?: boolean; genislik?: number; excelYok?: boolean; /** yalnızca arama, Excel ve PDF'te */ ekranYok?: boolean }
export const goster = (k: Kolon<any>, s: any) => { const v = k.deger(s); return v === null || v === undefined || v === '' ? '–' : k.tur === 'para' ? para(v) : k.tur === 'sayi' ? sayi(v) : k.tur === 'tarih' ? tarih(v) : k.tur === 'zaman' ? zaman(v) : String(v) }
export const toplamlar = (kol: Kolon<any>[], sat: any[]) => kol.map(k => (k.toplam ? sat.reduce((t, s) => t + Number(k.deger(s) ?? 0), 0) : null))
const dosyaAdi = (b: string) => b.replace(/[\\/:*?"<>|]/g, '-') + ' ' + tarih(bugun())

/** Ekrandaki aynı satırlar ve aynı toplamlar */
export function excelVerisi(kolonlar: Kolon<any>[], satirlar: any[]) {
  const kol = kolonlar.filter(k => !k.excelYok), top = toplamlar(kol, satirlar)
  const hucre = (k: Kolon<any>, v: any): any => {
    if (v === null || v === undefined || v === '') return null
    if (k.tur === 'para') return { value: Math.round(Number(v)) / 100, type: Number, format: '#,##0.00 "TL"' }
    if (k.tur === 'sayi') return { value: Number(v), type: Number }
    if (k.tur === 'tarih') return { value: new Date(String(v).slice(0, 10) + 'T00:00:00Z'), type: Date, format: 'dd.mm.yyyy' }
    if (k.tur === 'zaman') return { value: zaman(v), type: String }
    return { value: String(v), type: String }
  }
  return [kol.map(k => ({ value: k.baslik, fontWeight: 'bold' as const, backgroundColor: '#E0ECEB' })), ...satirlar.map(s => kol.map(k => hucre(k, k.deger(s)))),
    ...(top.some(t => t !== null) && satirlar.length ? [kol.map((k, i) => (top[i] !== null ? { ...hucre(k, top[i]), fontWeight: 'bold' as const } : i === 0 ? { value: 'Toplam', type: String, fontWeight: 'bold' as const } : null))] : [])]
}
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const dosyaIndir = (f: File) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) }
export const excelIndir = async (baslik: string, kolonlar: Kolon<any>[], satirlar: any[]) => dosyaIndir(await excelDosya(baslik, kolonlar, satirlar))
export async function excelDosya(baslik: string, kolonlar: Kolon<any>[], satirlar: any[]) {
  const { default: yaz } = await import('write-excel-file/browser')
  const b = await yaz(excelVerisi(kolonlar, satirlar) as any, { sheet: baslik.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '), columns: kolonlar.filter(k => !k.excelYok).map(k => ({ width: k.genislik ?? Math.max(14, k.baslik.length + 4) })), stickyRowsCount: 1 } as any).toBlob(); return new File([b], dosyaAdi(baslik) + '.xlsx', { type: XLSX })
}
/** İlk sayfayı başlık → değer nesnelerine çevirir. CSV de okur. */
export async function tabloOku(f: File): Promise<{ basliklar: string[]; satirlar: Satir[] }> {
  let ham: any[][]
  if (/\.csv$/i.test(f.name)) {
    const b = await f.arrayBuffer(); let t = new TextDecoder('utf-8').decode(b); if (t.includes('�')) t = new TextDecoder('windows-1254').decode(b)
    const ilk = t.split('\n').slice(0, 5).join('\n'), ayrac = [';', '\t', ','].sort((a, c) => ilk.split(c).length - ilk.split(a).length)[0]
    ham = csvAyir(t.replace(/^\uFEFF/, ''), ayrac)
  } else if (/\.xlsx$/i.test(f.name)) { const { readSheet } = await import('read-excel-file/browser'); ham = (await readSheet(f)) as any[][] }
  else throw new Error('Bu dosya türü okunamıyor. Excel (.xlsx) veya CSV dosyası seçin.')
  const dolu = ham.filter(r => r.some(h => h !== null && h !== '')); if (dolu.length < 2) throw new Error('Dosyada satır bulunamadı.')
  // Başlık satırı: ilk 20 satırın en dolu olanı (banka dosyalarının üstünde bilgi satırları olur)
  const say = (r: any[]) => r.filter(h => typeof h === 'string' && h.trim() && !/^[\d.,\s-]+$/.test(h)).length; let bi = 0; dolu.slice(0, 20).forEach((r, i) => { if (say(r) > say(dolu[bi])) bi = i })
  const basliklar = dolu[bi].map((h, i) => String(h ?? '').trim() || `Sütun ${i + 1}`)
  return { basliklar, satirlar: dolu.slice(bi + 1).map(r => Object.fromEntries(basliklar.map((b, i) => [b, r[i] ?? null]))) }
}
function csvAyir(t: string, a: string) { const s: string[][] = [[]]; let h = '', tirnak = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (tirnak) { if (c === '"') { if (t[i + 1] === '"') { h += '"'; i++ } else tirnak = false } else h += c } else if (c === '"') tirnak = true; else if (c === a) { s.at(-1)!.push(h); h = '' } else if (c === '\n') { s.at(-1)!.push(h.replace(/\r$/, '')); h = ''; s.push([]) } else h += c } s.at(-1)!.push(h); return s }
export const hucreTarih = (v: any): string | null => { if (v instanceof Date) return v.toISOString().slice(0, 10); const m = String(v ?? '').match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/) ; if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; const i = String(v ?? '').match(/^\d{4}-\d{2}-\d{2}/); return i ? i[0] : null }

async function pdf(tanim: any, ad: string) { dosyaIndir(await pdfUret(tanim, ad)) }
async function pdfUret(tanim: any, ad: string) {
  const [{ default: p }, { default: v }] = await Promise.all([import('pdfmake/build/pdfmake' as string) as any, import('pdfmake/build/vfs_fonts' as string) as any]).catch(() => { throw new Error('PDF hazırlanamadı. Bağlantınızı kontrol edip tekrar deneyin.') })
  p.addVirtualFileSystem(v); const b: Blob = await p.createPdf({ defaultStyle: { font: 'Roboto', fontSize: 9 }, pageMargins: [36, 36, 36, 42], footer: (n: number, t: number) => ({ text: `${tarih(bugun())}   ${n}/${t}`, alignment: 'right', margin: [0, 12, 36, 0], fontSize: 8, color: '#666' }), ...tanim }).getBlob(); return new File([b], ad + '.pdf', { type: 'application/pdf' })
}
const cizgi = { hLineWidth: () => 0.5, vLineWidth: () => 0, hLineColor: () => '#cccccc', fillColor: (i: number) => (i === 0 ? '#e0eceb' : null), paddingTop: () => 4, paddingBottom: () => 4 }
export const pdfIndir = async (baslik: string, site: string, kolonlar: Kolon<any>[], satirlar: any[]) => dosyaIndir(await pdfDosya(baslik, site, kolonlar, satirlar))
export function pdfDosya(baslik: string, site: string, kolonlar: Kolon<any>[], satirlar: any[]) {
  const kol = kolonlar.filter(k => !k.excelYok), top = toplamlar(kol, satirlar), sag = (k: Kolon) => (k.tur === 'para' || k.tur === 'sayi' ? 'right' : 'left')
  return pdfUret({ pageOrientation: kol.length > 6 ? 'landscape' : 'portrait', content: [{ text: site, color: '#666' }, { text: baslik, fontSize: 15, bold: true, margin: [0, 2, 0, 10] },
    { layout: cizgi, table: { headerRows: 1, widths: kol.map((k, i) => (i === 0 || !k.tur ? '*' : 'auto')), body: [kol.map(k => ({ text: k.baslik, bold: true, alignment: sag(k) })), ...satirlar.map(s => kol.map(k => ({ text: goster(k, s), alignment: sag(k), noWrap: !!k.tur }))), ...(top.some(t => t !== null) ? [kol.map((k, i) => ({ text: top[i] !== null ? (k.tur === 'para' ? para(top[i]) : sayi(top[i])) : i === 0 ? 'Toplam' : '', bold: true, alignment: sag(k), noWrap: true }))] : [])] } }] }, dosyaAdi(baslik))
}
export function makbuzPdf(m: { site: string; no: number; tarih: string; daire: string; kisi: string; tutar: number; yontem: string; aciklama?: string | null; iptal?: boolean; kalemler: { ad: string; tutar: number }[] }) {
  return pdf({ pageSize: 'A5', pageOrientation: 'landscape', footer: undefined, ...(m.iptal && { watermark: { text: 'İPTAL', color: '#a62f25', opacity: 0.25 } }), content: [
    { columns: [[{ text: m.site, fontSize: 14, bold: true }, { text: 'Tahsilat makbuzu', color: '#666' }], [{ text: 'No ' + String(m.no).padStart(6, '0'), alignment: 'right', fontSize: 14, bold: true }, { text: tarih(m.tarih), alignment: 'right' }]] },
    { margin: [0, 18, 0, 14], layout: 'noBorders', table: { widths: [90, '*'], body: [['Daire', { text: m.daire, bold: true }], ['Ödeyen', m.kisi], ['Ödeme şekli', m.yontem], ...(m.aciklama ? [['Açıklama', m.aciklama]] : [])] } },
    { layout: cizgi, table: { widths: ['*', 'auto'], body: [[{ text: 'Kapanan borç', bold: true }, { text: 'Tutar', bold: true, alignment: 'right' }], ...m.kalemler.map(k => [k.ad, { text: para(k.tutar), alignment: 'right' }]), [{ text: 'Toplam', bold: true, fontSize: 12 }, { text: para(m.tutar), bold: true, fontSize: 12, alignment: 'right' }]] } }] }, `Makbuz ${m.no}`)
}
export function cizelgePdf(site: string, baslik: string, gunler: string[], kisiler: { ad: string; hucreler: { kod: string; renk?: string }[]; toplam: string }[], aciklama: string) {
  return pdf({ pageOrientation: 'landscape', pageSize: 'A4', pageMargins: [20, 24, 20, 30], content: [{ text: site, color: '#666' }, { text: baslik, fontSize: 15, bold: true, margin: [0, 2, 0, 8] },
    { fontSize: 7, table: { headerRows: 1, widths: ['*', ...gunler.map(() => 14), 32], body: [['Personel', ...gunler.map(g => ({ text: g, alignment: 'center' })), 'Saat'], ...kisiler.map(k => [k.ad, ...k.hucreler.map(h => ({ text: h.kod, alignment: 'center', bold: true, ...(h.renk && { color: '#fff', fillColor: h.renk }) })), { text: k.toplam, alignment: 'right' }])] } }, { text: aciklama, margin: [0, 10, 0, 0], color: '#444' }] }, baslik)
}
export const jsonIndir = (ad: string, v: unknown) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(v)], { type: 'application/json' })); a.download = ad; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
