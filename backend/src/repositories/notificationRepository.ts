import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import type { UserRole } from '../types/auth';

export interface NotificationRow extends RowDataPacket {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: number | boolean;
  createdAt: string;
}

export interface NotificationRecipient {
  userId: number;
  role?: UserRole;
  doctorId?: number | null;
}

export interface NotificationInput {
  userId: number;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  resourceType?: string | null;
  resourceId?: number | null;
  /** Original patient context captured when the notification was created. */
  patientId?: number | null;
}

export interface NotifyActiveUsersInput {
  type: string;
  title: string;
  message: string;
  link?: string | null;
  excludeUserId?: number | null;
  /** Hospital-wide/targeted roles. Doctors are never included here implicitly. */
  roles?: ('admin' | 'staff')[];
  /** Optional assigned doctor account to include for clinical events. */
  doctorId?: number | null;
  resourceType?: string | null;
  resourceId?: number | null;
  /** Original patient context captured when the notification was created. */
  patientId?: number | null;
}

export async function insertNotification(input: NotificationInput, db: DbConnection = pool): Promise<void> {
  await executeStatement(
    db,
    `INSERT INTO notifications (user_id, type, title, message, link, resource_type, resource_id, patient_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.userId,
      input.type,
      input.title.slice(0, 150),
      input.message.slice(0, 300),
      input.link ?? null,
      input.resourceType ? input.resourceType.slice(0, 32) : null,
      input.resourceId ?? null,
      input.patientId ?? null,
    ],
  );
}

/**
 * Fan out a notification to active administrators/staff (or the explicit roles
 * supplied), optionally plus ONE linked doctor account assigned to the related
 * clinical record. Doctors never join hospital-wide notifications implicitly.
 */
export async function notifyActiveUsers(
  input: NotifyActiveUsersInput,
  db: DbConnection = pool,
): Promise<void> {
  const roles = Array.from(new Set(input.roles?.length ? input.roles : (['admin', 'staff'] as const)));
  const recipientClauses: string[] = [`u.role IN (${roles.map(() => '?').join(', ')})`];
  const whereParams: unknown[] = [...roles];
  if (input.doctorId) {
    recipientClauses.push(`(u.role = 'doctor' AND u.doctor_id = ?)`);
    whereParams.push(input.doctorId);
  }
  const where = [`(${recipientClauses.join(' OR ')})`];
  if (input.excludeUserId) {
    where.push('u.id <> ?');
    whereParams.push(input.excludeUserId);
  }
  const params: unknown[] = [
    input.type,
    input.title.slice(0, 150),
    input.message.slice(0, 300),
    input.link ?? null,
    input.resourceType ? input.resourceType.slice(0, 32) : null,
    input.resourceId ?? null,
    input.patientId ?? null,
    ...whereParams,
  ];
  const sql = `INSERT INTO notifications (user_id, type, title, message, link, resource_type, resource_id, patient_id)
               SELECT u.id, ?, ?, ?, ?, ?, ?, ? FROM users u
               WHERE u.status = 'active' AND ${where.join(' AND ')}`;
  await executeStatement(db, sql, params);
}

/**
 * Visibility predicate for notifications retrieval. Administrators and staff
 * keep their addressed notifications. Doctors may retrieve only personal
 * account notifications or clinical assignment notifications whose metadata
 * still resolves to a record assigned to their linked doctor. Legacy
 * notifications without verifiable metadata are hidden from doctors.
 */
function buildVisibility(recipient: NotificationRecipient, alias = 'n'): { sql: string; params: unknown[] } {
  const base = [`${alias}.user_id = ?`];
  const params: unknown[] = [recipient.userId];
  if (recipient.role !== 'doctor') {
    return { sql: base.join(' AND '), params };
  }
  if (!recipient.doctorId) {
    return { sql: `${base.join(' AND ')} AND 1 = 0`, params };
  }
  const doctorId = recipient.doctorId;
  base.push(`(
    ${alias}.type IN ('account', 'account_review')
    OR (
      ${alias}.resource_type IS NOT NULL
      AND ${alias}.resource_id IS NOT NULL
      AND ${alias}.patient_id IS NOT NULL
      AND (
        EXISTS (SELECT 1 FROM appointments ca WHERE ca.doctor_id = ? AND ca.patient_id = ${alias}.patient_id AND ca.status <> 'cancelled')
        OR EXISTS (SELECT 1 FROM admissions cadm WHERE cadm.doctor_id = ? AND cadm.patient_id = ${alias}.patient_id)
        OR EXISTS (SELECT 1 FROM operations cop WHERE cop.doctor_id = ? AND cop.patient_id = ${alias}.patient_id AND cop.status <> 'cancelled')
        OR EXISTS (SELECT 1 FROM consultations cc WHERE cc.doctor_id = ? AND cc.patient_id = ${alias}.patient_id)
      )
      AND (
        (${alias}.resource_type = 'appointment'
          AND ${alias}.type IN ('appointment_booked', 'appointment_cancelled', 'appointment_updated', 'appointment_completed')
          AND EXISTS (SELECT 1 FROM appointments a WHERE a.id = ${alias}.resource_id AND a.doctor_id = ?))
        OR (${alias}.resource_type = 'admission'
          AND ${alias}.type IN ('patient_admitted', 'patient_discharged')
          AND EXISTS (SELECT 1 FROM admissions adm WHERE adm.id = ${alias}.resource_id AND adm.doctor_id = ?))
        OR (${alias}.resource_type = 'operation'
          AND ${alias}.type IN ('operation_scheduled', 'operation_completed', 'operation_cancelled')
          AND EXISTS (SELECT 1 FROM operations o WHERE o.id = ${alias}.resource_id AND o.doctor_id = ?))
        OR (${alias}.resource_type = 'consultation'
          AND ${alias}.type IN ('consultation_created', 'consultation_updated', 'consultation_finalized', 'consultation_amended')
          AND EXISTS (SELECT 1 FROM consultations c WHERE c.id = ${alias}.resource_id AND c.doctor_id = ?))
      )
    )
  )`);
  params.push(doctorId, doctorId, doctorId, doctorId, doctorId, doctorId, doctorId, doctorId);
  return { sql: base.join(' AND '), params };
}

export async function listNotifications(
  recipient: NotificationRecipient,
  limit: number,
  db: DbConnection = pool,
): Promise<{ rows: NotificationRow[]; unreadCount: number }> {
  const visibility = buildVisibility(recipient, 'n');
  const rows = await queryRows<NotificationRow>(
    db,
    `SELECT n.id, n.user_id AS userId, n.type, n.title, n.message, n.link, n.is_read AS isRead, n.created_at AS createdAt
     FROM notifications n WHERE ${visibility.sql} ORDER BY n.created_at DESC, n.id DESC LIMIT ?`,
    [...visibility.params, limit],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM notifications n WHERE ${visibility.sql} AND n.is_read = 0`,
    visibility.params,
  );
  return { rows, unreadCount: Number(countRows[0]?.total ?? 0) };
}

export async function findNotificationById(
  id: number,
  recipient: NotificationRecipient,
  db: DbConnection = pool,
): Promise<NotificationRow | null> {
  const visibility = buildVisibility(recipient, 'n');
  const rows = await queryRows<NotificationRow>(
    db,
    `SELECT n.id, n.user_id AS userId, n.type, n.title, n.message, n.link, n.is_read AS isRead, n.created_at AS createdAt
     FROM notifications n WHERE n.id = ? AND ${visibility.sql} LIMIT 1`,
    [id, ...visibility.params],
  );
  return rows[0] ?? null;
}

export async function markNotificationRead(
  id: number,
  recipient: NotificationRecipient,
  db: DbConnection = pool,
): Promise<boolean> {
  const visibility = buildVisibility(recipient, 'n');
  const result = await executeStatement(
    db,
    `UPDATE notifications AS n SET n.is_read = 1 WHERE n.id = ? AND ${visibility.sql}`,
    [id, ...visibility.params],
  );
  return result.affectedRows > 0;
}

export async function markAllNotificationsRead(
  recipient: NotificationRecipient,
  db: DbConnection = pool,
): Promise<number> {
  const visibility = buildVisibility(recipient, 'n');
  const result = await executeStatement(
    db,
    `UPDATE notifications AS n SET n.is_read = 1 WHERE ${visibility.sql} AND n.is_read = 0`,
    visibility.params,
  );
  return result.affectedRows;
}
