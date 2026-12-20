import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { ChannelCallLogs } from '..'

const rows = Array.from({ length: 12 }, (_, i) => ({
  request_id: `mock-${100 + i}`,
  created_at: 1700000000 - i,
  channel: i === 11 ? 'West' : 'East',
  model: 'demo',
  status: i === 11 ? 429 : 200,
  latency_ms: 112,
}))
function show(role = 100) {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'tester', role })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChannelCallLogs />
    </QueryClientProvider>
  )
}
afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

it('paginates and searches across all pages, including empty results', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: rows },
  })
  show()
  expect(await screen.findByText('mock-100')).toBeVisible()
  expect(screen.queryByText('Simulated data')).toBeNull()
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled()
  expect(screen.queryByText('mock-111')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Go to next page' }))
  expect(await screen.findByText('mock-111')).toBeVisible()
  const input = screen.getByPlaceholderText(
    'Search channel, model or request ID'
  )
  await user.type(input, 'East')
  expect(await screen.findByText('mock-100')).toBeVisible()
  await user.type(input, 'zzz')
  expect(await screen.findByText('No records')).toBeVisible()
})
it('recovers from an unavailable mock on retry', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ data: { success: true, data: rows } })
  show()
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('mock-100')).toBeVisible()
})
it('loads personal calls for ordinary users without channel administration', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: rows },
  })
  show(1)
  expect(await screen.findByText('mock-100')).toBeVisible()
})
