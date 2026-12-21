import type { ColumnDef } from '@tanstack/react-table'
import { Download, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { DatePicker } from '@/components/date-picker'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ComboboxInput } from '@/components/ui/combobox-input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { downloadCsv, toCsvLine } from '@/features/usage-logs/lib/export'
import { toIntlLocale } from '@/i18n/languages'
import { formatStatementUSD } from '@/lib/currency'
import dayjs from '@/lib/dayjs'
import { formatNumber } from '@/lib/format'

import { usePersonalRecords } from './query'

type Bill = {
  created_at: number
  channel: string
  model: string
  amount_cents: number
}
type Row = {
  time: string
  channel: string
  model: string
  requests: number
  cents: number
}

function statementTime(ms: number) {
  return `${new Date(ms + 8 * 3600000)
    .toISOString()
    .slice(0, 13)
    .replace('T', ' ')}:00`
}

function StatementSelect(props: {
  label: string
  value: string
  change: (value: string) => void
  options: Record<string, string>
}) {
  return (
    <Select
      items={props.options}
      value={props.value}
      onValueChange={(v) => {
        if (v !== null) props.change(v)
      }}
    >
      <SelectTrigger aria-label={props.label} className='max-w-64'>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(props.options).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function BillingStatements() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const query = usePersonalRecords<Bill>('billing-statements')
  const [openedAt] = useState(() => Date.now())
  const now = statementTime(query.dataUpdatedAt || openedAt)
  const today = now.slice(0, 10)
  const [from, setFrom] = useState(() => `${today.slice(0, 8)}01`)
  const [to, setTo] = useState(today)
  const [period, setPeriod] = useState('day')
  const [group, setGroup] = useState('both')
  const [model, setModel] = useState('')
  const [channel, setChannel] = useState('')
  const invalid = from > to
  const end = to < today ? `${to} 24:00` : now
  const hours = to >= today ? 24 - Number(now.slice(11, 13)) : 0
  const range = t('Entire period')
  const rows = useMemo(() => {
    const groups = new Map<string, Row>()
    for (const bill of query.data ?? []) {
      const date = statementTime(bill.created_at * 1000)
      if (
        date.slice(0, 10) < from ||
        date >= end ||
        (channel && channel !== bill.channel) ||
        (model && model !== bill.model)
      ) {
        continue
      }
      let time = date
      if (period === 'day') time = date.slice(0, 10)
      if (period === 'month') time = date.slice(0, 7)
      if (period === 'range') time = range
      const ch = group === 'model' ? '' : bill.channel
      const name = group === 'channel' ? '' : bill.model
      const key = JSON.stringify([time, ch, name])
      const row = groups.get(key) ?? {
        time,
        channel: ch,
        model: name,
        requests: 0,
        cents: 0,
      }
      row.requests++
      row.cents += bill.amount_cents
      groups.set(key, row)
    }
    return [...groups.values()].sort((a, b) => b.time.localeCompare(a.time))
  }, [query.data, from, end, channel, model, period, range, group])
  const total = rows.reduce((sum, r) => sum + r.cents, 0)
  const count = rows.reduce((sum, r) => sum + r.requests, 0)
  const payable = t('Amount due (USD)')
  const tokens = [
    t('Uncached input tokens'),
    t('Cache read tokens'),
    t('Cache write tokens'),
    t('Output tokens'),
  ]
  const metrics = [
    [payable, formatStatementUSD(total)],
    [t('Billed amount (USD)'), formatStatementUSD(total)],
    [t('Refunded amount (USD)'), count ? '—' : formatStatementUSD(0)],
    [t('Requests'), formatNumber(count, locale)],
    ...tokens.map((label) => [label, count ? '—' : '0']),
  ]
  const fields = [
    { header: `${t('Time')} (UTC+8)`, value: (r: Row) => r.time },
    ...(group === 'model'
      ? []
      : [{ header: t('Channel'), value: (r: Row) => r.channel }]),
    ...(group === 'channel'
      ? []
      : [{ header: t('Model'), value: (r: Row) => r.model }]),
    {
      header: t('Requests'),
      value: (r: Row) => formatNumber(r.requests, locale),
    },
    ...tokens.map((header) => ({ header, value: () => '—' })),
    { header: payable, value: (r: Row) => formatStatementUSD(r.cents) },
  ]
  const columns: ColumnDef<Row>[] = fields.map(({ header, value }) => ({
    header,
    accessorFn: value,
  }))
  const { table } = useDataTable({
    columns,
    data: rows,
    initialPagination: { pageSize: 20, pageIndex: 0 },
    enableRowSelection: false,
  })
  const channels = [...new Set(query.data?.map((r) => r.channel))]
  const models = [...new Set(query.data?.map((r) => r.model))]
  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>
        {t('Billing statements')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          size='sm'
          variant='outline'
          disabled={!query.isSuccess || invalid}
          onClick={() =>
            downloadCsv('billing-statements.csv', [
              toCsvLine(fields.map((f) => f.header)),
              ...rows.map((row) => toCsvLine(fields.map((f) => f.value(row)))),
            ])
          }
        >
          <Download />
          {t('Export CSV')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='flex h-full min-h-0 flex-col gap-4 overflow-y-auto'>
          <div className='flex flex-wrap items-end gap-3'>
            {(
              [
                [t('Start date'), from, setFrom],
                [t('End date'), to, setTo],
              ] as const
            ).map(([label, date, setDate]) => (
              <label
                key={label}
                className='text-muted-foreground flex flex-col gap-1.5 text-xs'
              >
                {label}
                <DatePicker
                  selected={dayjs(date).toDate()}
                  onSelect={(d) => {
                    if (d) setDate(dayjs(d).format('YYYY-MM-DD'))
                  }}
                />
              </label>
            ))}
            <StatementSelect
              label={t('Time granularity')}
              value={period}
              change={setPeriod}
              options={{
                hour: t('By hour'),
                day: t('By day'),
                month: t('By month'),
                range,
              }}
            />
            <StatementSelect
              label={t('Group by')}
              value={group}
              change={setGroup}
              options={{
                both: t('By channel and model'),
                channel: t('By channel'),
                model: t('By model'),
              }}
            />
            <ComboboxInput
              className='w-64'
              aria-label={t('All billing channels')}
              placeholder={t('All billing channels')}
              emptyText={t('No results found')}
              value={channel}
              onValueChange={setChannel}
              allowCustomValue={false}
              options={channels.map((value) => ({ label: value, value }))}
            />
            <StatementSelect
              label={t('Model')}
              value={model}
              change={setModel}
              options={{
                '': t('All billing models'),
                ...Object.fromEntries(models.map((m) => [m, m])),
              }}
            />
          </div>
          {invalid && (
            <p role='alert'>{t('End time must be after start time')}</p>
          )}
          {query.isSuccess && !invalid && (
            <>
              {hours > 0 && (
                <Alert className='border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-50'>
                  <TriangleAlert />
                  <AlertTitle>
                    {t('Statement data through {{time}} (UTC+8).', {
                      time: now,
                    })}
                  </AlertTitle>
                  <AlertDescription>
                    <ul className='list-disc ps-4'>
                      <li>
                        {t('Unfinished hours: {{hours}}', {
                          hours: formatNumber(hours, locale),
                        })}
                      </li>
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
              <Card className='shrink-0'>
                <CardContent>
                  <dl className='grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4'>
                    {metrics.map(([label, value], i) => (
                      <div className='min-w-0' key={label}>
                        <dt
                          className='text-muted-foreground truncate text-xs'
                          title={label}
                        >
                          {label}
                        </dt>
                        <dd
                          className={
                            i === 0
                              ? 'truncate text-lg font-semibold tabular-nums'
                              : 'truncate text-sm font-medium tabular-nums'
                          }
                        >
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            </>
          )}
          {query.isError ? (
            <ErrorState onRetry={() => void query.refetch()} />
          ) : (
            <div className='min-h-[26rem] flex-1'>
              <DataTablePage
                table={table}
                columns={columns}
                toolbarProps={null}
                emptyTitle={t('No billable usage in this period')}
                emptyDescription={t(
                  'No records found. Try adjusting your filters.'
                )}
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
