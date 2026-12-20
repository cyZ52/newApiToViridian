import type { ColumnDef } from '@tanstack/react-table'
import { RefreshCw } from 'lucide-react'
import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCurrencyFromUSD } from '@/lib/currency'
import { formatDateStr, formatTimestamp } from '@/lib/format'

import { usePersonalRecords } from './query'

type Bill = {
  request_id: string
  created_at: number
  channel: string
  model: string
  amount_cents: number
}
function amount(cents: number) {
  return formatCurrencyFromUSD(cents / 100, {
    digitsLarge: 2,
    digitsSmall: 2,
    abbreviate: false,
  })
}
export function BillingStatements() {
  const { t } = useTranslation()
  const query = usePersonalRecords<Bill>('billing-statements')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const invalid = !!from && !!to && from > to
  const rows = useMemo(
    () =>
      (query.data ?? []).filter((row) => {
        const date = formatDateStr(new Date(row.created_at * 1000))
        return (!from || date >= from) && (!to || date <= to)
      }),
    [query.data, from, to]
  )
  const columns = useMemo<ColumnDef<Bill>[]>(
    () => [
      {
        accessorKey: 'created_at',
        header: t('Time'),
        size: 185,
        cell: ({ row }) => (
          <div className='flex flex-col gap-1'>
            <span>{formatTimestamp(row.original.created_at)}</span>
            <code className='text-muted-foreground text-xs'>
              {row.original.request_id}
            </code>
          </div>
        ),
      },
      { accessorKey: 'channel', header: t('Channel') },
      { accessorKey: 'model', header: t('Model') },
      {
        accessorKey: 'amount_cents',
        header: t('Amount'),
        cell: ({ row }) => (
          <span className='font-medium tabular-nums'>
            {amount(row.original.amount_cents)}
          </span>
        ),
      },
    ],
    [t]
  )
  const { table } = useDataTable({
    columns,
    data: rows,
    getRowId: (r) => r.request_id,
    initialPagination: { pageSize: 10, pageIndex: 0 },
    enableRowSelection: false,
  })
  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>
        {t('Billing statements')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          size='sm'
          variant='outline'
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw />
          {t('Refresh')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='flex h-full min-h-0 flex-col gap-3'>
          <div className='bg-card flex flex-wrap items-end gap-3 rounded-xl border p-4'>
            <div className='grid gap-2'>
              <Label htmlFor='bill-from'>{t('Start date')}</Label>
              <Input
                id='bill-from'
                type='date'
                className='border-border dark:bg-background'
                value={from}
                max={to}
                onInput={(e) => setFrom(e.currentTarget.value)}
              />
            </div>
            <div className='grid gap-2'>
              <Label htmlFor='bill-to'>{t('End date')}</Label>
              <Input
                id='bill-to'
                type='date'
                className='border-border dark:bg-background'
                value={to}
                min={from}
                onInput={(e) => setTo(e.currentTarget.value)}
              />
            </div>
            <Button
              variant='outline'
              disabled={!from && !to}
              onClick={() => {
                setFrom('')
                setTo('')
              }}
            >
              {t('Reset')}
            </Button>
            {query.isSuccess && !invalid && (
              <div className='ms-auto grid gap-1 text-end'>
                <span className='text-muted-foreground text-xs'>
                  {t('Bill total')}
                </span>
                <strong className='text-xl tabular-nums'>
                  {amount(rows.reduce((sum, r) => sum + r.amount_cents, 0))}
                </strong>
              </div>
            )}
          </div>
          {invalid && (
            <p role='alert'>{t('End time must be after start time')}</p>
          )}
          {query.isError ? (
            <ErrorState onRetry={() => void query.refetch()} />
          ) : (
            <div className='min-h-0 flex-1'>
              <DataTablePage
                table={table}
                columns={columns}
                toolbarProps={null}
                emptyTitle={t('No records')}
                isLoading={query.isPending}
                isFetching={query.isFetching}
                paginationInFooter
              />
            </div>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
