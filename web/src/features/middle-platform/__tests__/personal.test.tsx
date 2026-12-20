import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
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
it('filters the statement and total to the selected local calendar date', async () => {
  const data = [1, 2].map((i) => ({
    request_id: `mock-7-${i}`,
    created_at: new Date(2026, 11, i, 12).getTime() / 1000,
    model: 'demo',
    channel: 'demo',
    amount_cents: 10 * i,
  }))
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data } })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BillingStatements />
    </QueryClientProvider>
  )
  expect(await screen.findByText('mock-7-1')).toBeVisible()
  expect(screen.getByText(/\$0\.3/)).toBeVisible()
  fireEvent.input(screen.getByLabelText('Start date'), {
    target: { value: '2026-12-02' },
  })
  expect(screen.queryByText('mock-7-1')).toBeNull()
  expect(screen.getByText('mock-7-2')).toBeVisible()
  expect(screen.getAllByText(/\$0\.2/)).toHaveLength(2)
})
