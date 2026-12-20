import { useQuery } from '@tanstack/react-query'
import type { ColumnDef, ColumnFiltersState } from '@tanstack/react-table'
import { RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatTimestamp, formatNumber } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'

type CallLog = {
  request_id: string
  created_at: number
  channel: string
  model: string
  status: number
  latency_ms: number
}
const empty: CallLog[] = []

export function ChannelCallLogs() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const allowed = !!user?.id
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<ColumnFiltersState>([])
  const query = useQuery({
    queryKey: ['channel-call-logs', user?.id],
    enabled: allowed,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<{ success: boolean; data: CallLog[] }>(
        '/api/channel/call-logs',
        { signal, disableDuplicate: true }
      )
      if (!data.success || !Array.isArray(data.data)) {
        throw new Error('Invalid channel call logs')
      }
      return data.data
    },
  })
  const columns = useMemo<ColumnDef<CallLog>[]>(
    () => [
      {
        accessorKey: 'created_at',
        header: t('Time'),
        size: 180,
        cell: ({ row }) => (
          <div className='flex flex-col gap-1 tabular-nums'>
            {formatTimestamp(row.original.created_at)}
            <code
              className='text-muted-foreground text-xs'
              title={t('Request ID')}
            >
              {row.original.request_id}
            </code>
          </div>
        ),
      },
      {
        accessorKey: 'channel',
        header: t('Channel'),
        size: 140,
        cell: ({ row }) => (
          <span className='font-medium'>{row.original.channel}</span>
        ),
      },
      { accessorKey: 'model', header: t('Model') },
      {
        accessorKey: 'status',
        header: t('Status'),
        size: 118,
        filterFn: (row, id, selected: string[]) =>
          selected.includes(String(row.getValue(id))),
        cell: ({ row }) => {
          const status = row.original.status
          const ok = status >= 200 && status < 300
          return (
            <Badge
              variant={ok ? 'outline' : 'destructive'}
              className={
                ok ? 'bg-success/10 text-success border-success/20' : ''
              }
            >
              {status} · {ok ? t('Success') : t('Failed')}
            </Badge>
          )
        },
      },
      {
        accessorKey: 'latency_ms',
        header: t('Latency'),
        size: 106,
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {formatNumber(row.original.latency_ms)} ms
          </span>
        ),
      },
    ],
    [t]
  )
  const rows = allowed && !query.isError ? (query.data ?? empty) : empty
  const { table } = useDataTable({
    data: rows,
    columns,
    getRowId: (row) => row.request_id,
    globalFilter: search,
    globalFilterFn: (row, id, value: string) => {
      const term = value.trim().toLowerCase()
      if (id === 'created_at') {
        return row.original.request_id.toLowerCase().includes(term)
      }
      if (id !== 'channel' && id !== 'model') return false
      return row.original[id].toLowerCase().includes(term)
    },
    onGlobalFilterChange: setSearch,
    columnFilters: filters,
    onColumnFiltersChange: setFilters,
    enableRowSelection: false,
    initialPagination: { pageIndex: 0, pageSize: 10 },
  })
  const statuses = useMemo(
    () =>
      [...new Set(rows.map((r) => r.status))]
        .sort((a, b) => a - b)
        .map((code) => ({ label: String(code), value: String(code) })),
    [rows]
  )
  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>
        {t('Channel call logs')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          size='sm'
          variant='outline'
          disabled={!allowed || query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw className={query.isFetching ? 'animate-spin' : ''} />
          {t('Refresh')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        {!allowed || query.isError ? (
          <ErrorState
            title={t('Failed to load channel call logs')}
            onRetry={allowed ? () => void query.refetch() : undefined}
          />
        ) : (
          <DataTablePage
            table={table}
            columns={columns}
            isLoading={query.isPending}
            isFetching={query.isFetching}
            emptyTitle={t('No records')}
            paginationInFooter
            toolbarProps={{
              searchPlaceholder: t('Search channel, model or request ID'),
              filters: [
                { columnId: 'status', title: t('Status'), options: statuses },
              ],
            }}
          />
        )}
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
