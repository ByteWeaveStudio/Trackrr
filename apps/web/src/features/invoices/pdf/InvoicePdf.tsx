import { Document, Font, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer'
import { formatIsoDate, formatMoney } from '@trackrr/core'
import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff?url'
import inter600 from '@fontsource/inter/files/inter-latin-600-normal.woff?url'
import type { InvoiceDocData } from '../InvoiceDocument'

Font.register({
  family: 'Inter',
  fonts: [
    { src: inter400, fontWeight: 400 },
    { src: inter600, fontWeight: 600 },
  ],
})
Font.registerHyphenationCallback((word) => [word])

const BLUE = '#2563eb'
const MUTED = '#5b6474'
const BORDER = '#e0e4ea'

const s = StyleSheet.create({
  page: { fontFamily: 'Inter', fontSize: 9.5, color: '#141a24', padding: 44, lineHeight: 1.4 },
  row: { flexDirection: 'row' },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  muted: { color: MUTED },
  label: { fontSize: 7.5, fontWeight: 600, color: MUTED, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 3 },
  h1: { fontSize: 22, fontWeight: 600, color: BLUE },
  orgName: { fontSize: 13, fontWeight: 600, marginBottom: 3 },
  th: { fontSize: 8, fontWeight: 600, color: MUTED, paddingVertical: 6 },
  td: { paddingVertical: 6 },
  totals: { width: 220, marginLeft: 'auto', marginTop: 10 },
  watermark: {
    position: 'absolute', top: 300, left: 140, fontSize: 80, fontWeight: 600, color: '#e7eaf0', transform: 'rotate(-30deg)',
  },
})

// Codes instead of symbols: the embedded font has no ₹/¥-style glyph coverage
// guarantees, and codes are unambiguous on international invoices.
const money = (n: number, c: string) => formatMoney(n, c, { display: 'code' })

function InvoicePdfDoc({ invoice, org, client, project }: InvoiceDocData) {
  const c = invoice.currency
  const balance = invoice.status === 'void' ? 0 : invoice.total - invoice.amountPaid
  const col = { desc: '52%', qty: '10%', price: '19%', amount: '19%' }
  return (
    <Document title={invoice.number ?? 'Draft invoice'} author={org.name}>
      <Page size="A4" style={s.page}>
        {invoice.status !== 'issued' ? <Text style={s.watermark}>{invoice.status.toUpperCase()}</Text> : null}

        <View style={s.between}>
          <View style={{ maxWidth: 260 }}>
            <Text style={s.orgName}>{org.name}</Text>
            {[org.billingAddress, org.billingEmail, org.billingPhone, org.taxId ? `Tax ID: ${org.taxId}` : '']
              .filter(Boolean)
              .map((line, i) => (
                <Text key={i} style={s.muted}>
                  {line}
                </Text>
              ))}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.h1}>INVOICE</Text>
            <Text style={{ fontWeight: 600, marginTop: 2 }}>{invoice.number ?? 'Draft'}</Text>
            <Text style={[s.muted, { marginTop: 6 }]}>Issued {formatIsoDate(invoice.issueDate, 'en-GB')}</Text>
            <Text style={s.muted}>Due {formatIsoDate(invoice.dueDate, 'en-GB')}</Text>
          </View>
        </View>

        <View style={[s.row, { marginTop: 28 }]}>
          <View style={{ width: '50%', paddingRight: 12 }}>
            <Text style={s.label}>Bill to</Text>
            <Text style={{ fontWeight: 600 }}>{client?.name ?? ''}</Text>
            {[client?.contactName, client?.address, client?.email, client?.taxId ? `Tax ID: ${client.taxId}` : '']
              .filter(Boolean)
              .map((line, i) => (
                <Text key={i} style={s.muted}>
                  {line}
                </Text>
              ))}
          </View>
          {project ? (
            <View style={{ width: '50%' }}>
              <Text style={s.label}>Project</Text>
              <Text>{project.name}</Text>
            </View>
          ) : null}
        </View>

        <View style={{ marginTop: 24 }}>
          <View style={[s.row, { borderBottomWidth: 1, borderColor: BORDER }]}>
            <Text style={[s.th, { width: col.desc }]}>Description</Text>
            <Text style={[s.th, { width: col.qty, textAlign: 'right' }]}>Qty</Text>
            <Text style={[s.th, { width: col.price, textAlign: 'right' }]}>Unit price</Text>
            <Text style={[s.th, { width: col.amount, textAlign: 'right' }]}>Amount</Text>
          </View>
          {invoice.lineItems.map((l, i) => (
            <View key={i} style={[s.row, { borderBottomWidth: 0.5, borderColor: BORDER }]} wrap={false}>
              <Text style={[s.td, { width: col.desc, paddingRight: 8 }]}>{l.description}</Text>
              <Text style={[s.td, { width: col.qty, textAlign: 'right' }]}>{l.quantity}</Text>
              <Text style={[s.td, { width: col.price, textAlign: 'right' }]}>{money(l.unitPrice, c)}</Text>
              <Text style={[s.td, { width: col.amount, textAlign: 'right' }]}>{money(l.amount, c)}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          <TotalRow label="Subtotal" value={money(invoice.subtotal, c)} />
          {invoice.discount ? <TotalRow label="Discount" value={`-${money(invoice.discount, c)}`} /> : null}
          {invoice.taxRate ? <TotalRow label={`Tax (${invoice.taxRate}%)`} value={money(invoice.taxAmount, c)} /> : null}
          <TotalRow label="Total" value={money(invoice.total, c)} bold />
          {invoice.amountPaid ? <TotalRow label="Paid" value={`-${money(invoice.amountPaid, c)}`} /> : null}
          {invoice.status !== 'draft' ? (
            <View style={{ borderTopWidth: 1, borderColor: BORDER, marginTop: 4, paddingTop: 4 }}>
              <TotalRow label="Balance due" value={money(balance, c)} bold color={BLUE} />
            </View>
          ) : null}
        </View>

        {invoice.notes || org.paymentInstructions ? (
          <View style={[s.row, { marginTop: 28, borderTopWidth: 1, borderColor: BORDER, paddingTop: 14 }]} wrap={false}>
            {invoice.notes ? (
              <View style={{ width: '50%', paddingRight: 12 }}>
                <Text style={s.label}>Notes</Text>
                <Text>{invoice.notes}</Text>
              </View>
            ) : null}
            {org.paymentInstructions ? (
              <View style={{ width: '50%' }}>
                <Text style={s.label}>How to pay</Text>
                <Text>{org.paymentInstructions}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <Text
          style={{ position: 'absolute', bottom: 24, left: 44, right: 44, fontSize: 7.5, color: MUTED, textAlign: 'center' }}
          render={({ pageNumber, totalPages }) => (totalPages > 1 ? `Page ${pageNumber} of ${totalPages}` : '')}
          fixed
        />
      </Page>
    </Document>
  )
}

function TotalRow({ label, value, bold, color }: { label: string; value: string; bold?: boolean; color?: string }) {
  return (
    <View style={[s.between, { paddingVertical: 2 }]}>
      <Text style={bold ? { fontWeight: 600, color } : s.muted}>{label}</Text>
      <Text style={bold ? { fontWeight: 600, color } : undefined}>{value}</Text>
    </View>
  )
}

export async function renderInvoicePdf(data: InvoiceDocData): Promise<Blob> {
  return pdf(<InvoicePdfDoc {...data} />).toBlob()
}
