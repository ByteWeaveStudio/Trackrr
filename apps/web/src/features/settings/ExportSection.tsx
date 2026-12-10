import { type Member, type WithId } from '@trackrr/core'
import { collection, getDocs } from 'firebase/firestore'
import { Download, FileJson } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/input'
import { downloadCsv, slug } from '@/lib/download'
import { EXPORTS, EXPORT_LABELS, backupJson, exportRows, type ExportKind } from '@/lib/exportData'
import { db } from '@/lib/firebase'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

export function ExportSection() {
  const org = useOrg()
  const data = useOrgData()
  const today = useToday()
  const [kind, setKind] = useState<ExportKind>('invoices')
  const [busy, setBusy] = useState(false)
  const prefix = slug(org.name)

  const downloadBackup = async () => {
    setBusy(true)
    try {
      const snap = await getDocs(collection(db, 'orgs', org.id, 'members'))
      const members = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Member) })) as WithId<Member>[]
      const blob = new Blob([backupJson(org, data, members)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = Object.assign(document.createElement('a'), { href: url, download: `${prefix}-backup-${today}.json` })
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (err) {
      toast.error(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="divide-y divide-border">
      <div className="flex flex-wrap items-end gap-3 p-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Spreadsheet (CSV)</p>
          <p className="mt-0.5 text-xs text-muted-foreground">One list at a time, with names filled in and amounts as decimals.</p>
        </div>
        <NativeSelect aria-label="What to export" className="w-40" value={kind} onChange={(e) => setKind(e.target.value as ExportKind)}>
          {EXPORTS.map((k) => (
            <option key={k} value={k}>
              {EXPORT_LABELS[k]} ({data[k].length})
            </option>
          ))}
        </NativeSelect>
        <Button variant="secondary" disabled={data.loading} onClick={() => downloadCsv(`${prefix}-${kind}-${today}.csv`, exportRows(kind, org, data, today))}>
          <Download className="size-4" />
          Download CSV
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-3 p-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Full backup (JSON)</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Every record exactly as stored, plus settings and members. Keep it somewhere safe; it contains all your financial data.
          </p>
        </div>
        <Button variant="secondary" loading={busy} disabled={data.loading} onClick={() => void downloadBackup()}>
          <FileJson className="size-4" />
          Download backup
        </Button>
      </div>
    </Card>
  )
}
