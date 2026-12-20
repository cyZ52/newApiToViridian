import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

export function usePersonalRecords<T>(
  resource: 'uploaded-keys' | 'billing-statements'
) {
  const uid = useAuthStore((s) => s.auth.user?.id)
  return useQuery({
    queryKey: [resource, uid],
    enabled: !!uid,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await api.get<{ success: boolean; data: T[] }>(
        `/api/${resource}`,
        { signal, disableDuplicate: true, skipErrorHandler: true }
      )
      if (!data.success || !Array.isArray(data.data)) {
        throw new Error('Invalid records')
      }
      return data.data
    },
  })
}
