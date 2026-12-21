import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { BillingStatements } from '../bills'
import { UploadedKeys } from '../keys'

beforeEach(() => {
  useAuthStore.getState().auth.setUser({ id: 7, username: 'tester', role: 1 })
})
afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})
it('submits only the name and key, clears input and displays a masked receipt', async () => {
  const user = userEvent.setup()
  vi.spyOn(api, 'get')
    .mockResolvedValueOnce({ data: { success: true, data: [] } })
    .mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            id: 'abcd',
            name: 'Test',
            masked_key: '****1234',
            enabled: true,
            created_at: 1700000000,
          },
        ],
      },
    })
  const save = vi
    .spyOn(api, 'post')
    .mockResolvedValue({ data: { success: true } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UploadedKeys />
    </QueryClientProvider>
  )
  await screen.findByText('No records')
  await user.type(screen.getByLabelText('Name'), 'Test')
  const input = screen.getByLabelText('API key')
  await user.type(input, 'fake-test-1234')
  await user.click(screen.getByRole('button', { name: 'Upload' }))
  expect(await screen.findByText('****1234')).toBeVisible()
  expect(input).toHaveValue('')
  expect(save).toHaveBeenCalledWith(
    '/api/uploaded-keys',
    { name: 'Test', key: 'fake-test-1234' },
    expect.anything()
  )
})
it('groups completed hours by UTC+8 date and excludes the current hour', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-02T04:15:00Z'))
  const data = [
    '2026-11-30T15:59Z',
    '2026-11-30T16:00Z',
    '2026-12-01T15:59Z',
    '2026-12-01T16:00Z',
    '2026-12-02T04:01Z',
  ].map((time, i) => ({
    created_at: Date.parse(time) / 1000,
    channel: 'demo',
    model: 'm',
    amount_cents: i * 10 + 1,
  }))
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BillingStatements />
    </QueryClientProvider>
  )
  expect(await screen.findByText('$0.320000')).toBeVisible()
  expect(screen.getAllByText('$0.630000')).toHaveLength(2)
  const user = userEvent.setup()
  await user.click(screen.getByRole('combobox', { name: 'Time granularity' }))
  await user.click(await screen.findByRole('option', { name: 'Entire period' }))
  expect(screen.getAllByText('$0.630000')).toHaveLength(3)
})
