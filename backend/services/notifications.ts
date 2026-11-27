import { randomUUID } from 'node:crypto';
import { dbBool, dbExecute, dbQueryAll } from '../db/database.ts';
import { wsHub } from '../realtime/wsHub.ts';

export async function createNotification(params: {
  userId: string;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  category: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}): Promise<string> {
  const id = randomUUID();
  await dbExecute(
    `INSERT INTO notifications (
      id, user_id, title_en, title_am, body_en, body_am,
      category, related_entity_type, related_entity_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.titleEn,
      params.titleAm,
      params.bodyEn,
      params.bodyAm,
      params.category,
      params.relatedEntityType ?? '',
      params.relatedEntityId ?? '',
    ]
  );

  wsHub.sendToUsers([params.userId], {
    type: 'notification:new',
    payload: {
      id,
      userId: params.userId,
      titleEn: params.titleEn,
      titleAm: params.titleAm,
      bodyEn: params.bodyEn,
      bodyAm: params.bodyAm,
      category: params.category,
      relatedEntityType: params.relatedEntityType ?? '',
      relatedEntityId: params.relatedEntityId ?? '',
    },
  });

  return id;
}

export async function notifyAdmins(params: {
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  category: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}): Promise<void> {
  const admins = await dbQueryAll<{ id: string }>(
    'SELECT id FROM users WHERE role = ? AND is_active = ?',
    ['admin', dbBool(true)]
  );

  for (const admin of admins) {
    await createNotification({
      ...params,
      userId: admin.id,
    });
  }
}
