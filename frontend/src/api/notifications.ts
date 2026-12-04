import { api } from './client'
import type { Department } from './projects'

export interface AppNotification {
  id: string
  message: string
  isRead: boolean
  readAt: string | null
  createdAt: string
  change: {
    id: string
    fieldName: string
    affectedDepartment: Department
    project: { id: string; name: string }
  }
}

export interface NotificationList {
  items: AppNotification[]
  unreadCount: number
}

export async function listNotifications(params: { unread?: boolean; limit?: number } = {}): Promise<NotificationList> {
  const query = { ...(params.unread && { unread: 'true' }), ...(params.limit && { limit: params.limit }) }
  return (await api.get('/notifications', { params: query })).data.data
}

export async function markNotificationRead(id: string): Promise<AppNotification> {
  return (await api.patch(`/notifications/${id}/read`)).data.data
}

export async function markAllNotificationsRead(): Promise<{ updated: number }> {
  return (await api.patch('/notifications/read-all')).data.data
}
