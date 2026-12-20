import { isAxiosError } from 'axios'
import { Upload } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { StaticDataTable } from '@/components/data-table'
import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { PasswordInput } from '@/components/password-input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { formatTimestamp } from '@/lib/format'
import { useAuthStore } from '@/stores/auth-store'

import { usePersonalRecords } from './query'

type KeyInfo = {
  id: string
  name: string
  masked_key: string
  enabled: boolean
  created_at: number
}

export function UploadedKeys() {
  const uid = useAuthStore((s) => s.auth.user?.id)
  return uid ? <KeyManager key={uid} /> : null
}

function KeyManager() {
  const { t } = useTranslation()
  const query = usePersonalRecords<KeyInfo>('uploaded-keys')
  const [busy, setBusy] = useState(false)
  const [remove, setRemove] = useState<KeyInfo | null>(null)
  const [message, setMessage] = useState('')
  const secret = useRef<HTMLInputElement>(null)
  async function save(
    action: 'upload' | 'toggle' | 'delete',
    item?: KeyInfo,
    form?: HTMLFormElement
  ) {
    if (busy) {
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const config = { skipErrorHandler: true, singleUseAuthorization: true }
      const path = '/api/uploaded-keys'
      if (action === 'upload' && form) {
        const name = String(new FormData(form).get('label')).trim()
        const key = secret.current?.value.trim() ?? ''
        if (
          !name ||
          !/^[!-~]+$/.test(key) ||
          key.length < 12 ||
          key.length > 4096 ||
          name.includes(key)
        ) {
          setMessage(t('Invalid key or name'))
          return
        }
        const { data } = await api.post(path, { name, key }, config)
        if (!data.success) {
          throw new Error()
        }
        form.reset()
      } else if (item) {
        const url = `${path}/${encodeURIComponent(item.id)}`
        const response =
          action === 'delete'
            ? await api.delete(url, config)
            : await api.patch(url, { enabled: !item.enabled }, config)
        if (!response.data.success) {
          throw new Error()
        }
      }
      setMessage(t('Success'))
      await query.refetch()
    } catch (error) {
      setMessage(
        isAxiosError(error) && error.response?.status === 409
          ? t('Key already uploaded')
          : t('Operation failed')
      )
    } finally {
      if (secret.current && action === 'upload') {
        secret.current.value = ''
      }
      setRemove(null)
      setBusy(false)
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save('upload', undefined, event.currentTarget)
  }
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Upload key')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <form
          onSubmit={submit}
          autoComplete='off'
          className='bg-card flex flex-col gap-4 rounded-xl border p-5'
        >
          <p className='text-muted-foreground text-sm'>
            {t(
              'The local mock stores your key encrypted. Use a test key only.'
            )}
          </p>
          <div className='grid items-end gap-3 md:grid-cols-[1fr_2fr_auto]'>
            <div className='grid gap-2'>
              <Label htmlFor='key-name'>{t('Name')}</Label>
              <Input
                id='key-name'
                className='border-border dark:bg-background'
                name='label'
                required
                maxLength={40}
                disabled={busy}
              />
            </div>
            <div className='grid gap-2'>
              <Label htmlFor='key-secret'>{t('API key')}</Label>
              <PasswordInput
                ref={secret}
                className='[&_input]:border-border dark:[&_input]:bg-background'
                id='key-secret'
                autoComplete='new-password'
                required
                minLength={12}
                maxLength={4096}
                disabled={busy}
                spellCheck={false}
              />
            </div>
            <Button type='submit' disabled={busy}>
              <Upload />
              {t('Upload')}
            </Button>
          </div>
          {message && (
            <p role='status' className='text-sm'>
              {message}
            </p>
          )}
        </form>
        <h3 className='mt-6 mb-3 text-sm font-semibold'>
          {t('Uploaded keys')}
        </h3>
        {query.isPending && <LoadingState />}
        {query.isError && <ErrorState onRetry={() => void query.refetch()} />}
        {query.isSuccess && (
          <StaticDataTable
            data={query.data}
            getRowKey={(k) => k.id}
            emptyContent={t('No records')}
            columns={[
              { id: 'name', header: t('Name'), cell: (k) => k.name },
              {
                id: 'key',
                header: t('API key'),
                cell: (k) => <code>{k.masked_key}</code>,
              },
              {
                id: 'time',
                header: t('Time'),
                cell: (k) => formatTimestamp(k.created_at),
              },
              {
                id: 'status',
                header: t('Status'),
                cell: (k) => (
                  <Badge variant={k.enabled ? 'outline' : 'secondary'}>
                    {k.enabled ? t('Enabled') : t('Disabled')}
                  </Badge>
                ),
              },
              {
                id: 'actions',
                header: t('Actions'),
                cell: (k) => (
                  <div className='flex gap-2'>
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={busy}
                      onClick={() => void save('toggle', k)}
                    >
                      {k.enabled ? t('Disable') : t('Enable')}
                    </Button>
                    <Button
                      size='sm'
                      variant='ghost'
                      className='text-destructive'
                      disabled={busy}
                      onClick={() => setRemove(k)}
                    >
                      {t('Delete')}
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
        <ConfirmDialog
          open={!!remove}
          onOpenChange={(open) => {
            if (!open && !busy) {
              setRemove(null)
            }
          }}
          title={`${t('Delete')} · ${remove?.name ?? ''}`}
          desc={t('This action cannot be undone.')}
          confirmText={t('Delete')}
          destructive
          isLoading={busy}
          handleConfirm={() => {
            if (remove) {
              void save('delete', remove)
            }
          }}
        />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
