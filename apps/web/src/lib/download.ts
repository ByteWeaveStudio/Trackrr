import { toCsv } from '@trackrr/core'

/** Saves rows as a UTF-8 CSV (with BOM so Excel reads ₹, € etc. correctly). */
export function downloadCsv(filename: string, rows: Parameters<typeof toCsv>[0]): void {
  const blob = new Blob(['﻿', toCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** File-name-safe slug: "Acme Studio" → "acme-studio". */
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'export'
