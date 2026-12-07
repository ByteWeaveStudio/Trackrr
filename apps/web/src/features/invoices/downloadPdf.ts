import type { InvoiceDocData } from './InvoiceDocument'

/** Lazy-loads the PDF renderer (large) only when a PDF is actually requested. */
export async function downloadInvoicePdf(data: InvoiceDocData): Promise<void> {
  const { renderInvoicePdf } = await import('./pdf/InvoicePdf')
  const blob = await renderInvoicePdf(data)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${data.invoice.number ?? 'draft-invoice'}${data.client ? ` - ${data.client.name}` : ''}.pdf`.replace(/[\\/:*?"<>|]/g, '-')
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
