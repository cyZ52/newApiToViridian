import { createFileRoute } from '@tanstack/react-router'

import { UploadedKeys } from '@/features/middle-platform/keys'

export const Route = createFileRoute('/_authenticated/uploaded-keys')({
  component: UploadedKeys,
})
