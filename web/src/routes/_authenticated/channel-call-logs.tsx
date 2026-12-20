import { createFileRoute } from '@tanstack/react-router'

import { ChannelCallLogs } from '@/features/channel-call-logs'

export const Route = createFileRoute('/_authenticated/channel-call-logs')({
  component: ChannelCallLogs,
})
