import type { Db } from '../../lib/db.js'

export async function createNotification(
  db: Db,
  { userId, type, title, body, linkUrl }: { userId: string; type: string; title: string; body: string; linkUrl?: string | null },
) {
  return db.notification.create({
    data: { userId, type, title, body, linkUrl: linkUrl ?? null },
  })
}

export async function listUserNotifications(db: Db, userId: string) {
  const [items, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }],
      take: 40,
    }),
    db.notification.count({ where: { userId, readAt: null } }),
  ])
  return { items, unreadCount }
}

export async function markNotificationRead(db: Db, userId: string, id: string) {
  const res = await db.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  })
  return res.count > 0
}

export async function markAllNotificationsRead(db: Db, userId: string) {
  const res = await db.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  })
  return { markedCount: res.count }
}

export async function broadcastNotifications(
  db: Db,
  {
    audience,
    seriesId,
    userId,
    type,
    title,
    body,
    linkUrl,
  }: {
    audience: 'ALL_STUDENTS' | 'SERIES_ENROLLED' | 'USER'
    seriesId?: string
    userId?: string
    type: string
    title: string
    body: string
    linkUrl?: string
  },
) {
  let targetUserIds: string[] = []
  const now = new Date()

  if (audience === 'USER' && userId) {
    targetUserIds = [userId]
  } else if (audience === 'SERIES_ENROLLED' && seriesId) {
    const enrs = await db.enrollment.findMany({
      where: { seriesId, revokedAt: null, expiresAt: { gt: now } },
      select: { userId: true },
      distinct: ['userId'],
    })
    targetUserIds = enrs.map((e) => e.userId)
  } else {
    const users = await db.user.findMany({ where: { role: 'STUDENT', isActive: true }, select: { id: true }, take: 5000 })
    targetUserIds = users.map((u) => u.id)
  }

  if (targetUserIds.length === 0) return { sentCount: 0 }

  await db.notification.createMany({
    data: targetUserIds.map((uid) => ({
      userId: uid,
      type,
      title,
      body,
      linkUrl: linkUrl ?? null,
    })),
  })
  return { sentCount: targetUserIds.length }
}
