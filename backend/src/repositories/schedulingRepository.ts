import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, queryRows } from '../config/db';

/**
 * Advisory locks serialise slot changes for a doctor+date and patient+date
 * across concurrent API requests. Locks are released after commit/rollback.
 */
export async function acquireNamedLock(name: string, timeoutSeconds = 5, db: DbConnection): Promise<boolean> {
  const rows = await queryRows<RowDataPacket & { acquired: number | null }>(db, 'SELECT GET_LOCK(?, ?) AS acquired', [name, timeoutSeconds]);
  return Number(rows[0]?.acquired) === 1;
}

export async function releaseNamedLock(name: string, db: DbConnection): Promise<void> {
  try {
    await queryRows<RowDataPacket>(db, 'SELECT RELEASE_LOCK(?) AS released', [name]);
  } catch {
    // Connection close also releases named locks; ignore release failures.
  }
}

export interface OverlapQuery {
  date: string;
  startTime: string;
  endTime: string;
  excludeId?: number;
}

export interface SlotConflict {
  kind: 'appointment' | 'operation';
  id: number;
  reference: string;
  startTime: string;
  endTime: string;
  date: string;
  label: string;
}

export async function findOverlappingAppointments(
  scope: { doctorId?: number; patientId?: number },
  slot: OverlapQuery,
  db: DbConnection,
): Promise<SlotConflict | null> {
  const params: unknown[] = [slot.date, slot.endTime, slot.startTime];
  let scopeSql = '';
  if (scope.doctorId) {
    scopeSql = 'AND a.doctor_id = ?';
    params.push(scope.doctorId);
  } else if (scope.patientId) {
    scopeSql = 'AND a.patient_id = ?';
    params.push(scope.patientId);
  } else {
    return null;
  }
  if (slot.excludeId) {
    scopeSql += ' AND a.id <> ?';
    params.push(slot.excludeId);
  }
  const rows = await queryRows<
    RowDataPacket & { id: number; appointmentCode: string; appointmentDate: string; startTime: string; endTime: string; patientName: string }
  >(
    db,
    `SELECT a.id, a.appointment_code AS appointmentCode, a.appointment_date AS appointmentDate,
            a.start_time AS startTime, a.end_time AS endTime, p.full_name AS patientName
     FROM appointments a INNER JOIN patients p ON p.id = a.patient_id
     WHERE a.status = 'scheduled' AND a.appointment_date = ?
       AND a.start_time < ? AND a.end_time > ? ${scopeSql}
     ORDER BY a.start_time ASC LIMIT 1`,
    params,
  );
  const row = rows[0];
  if (!row) return null;
  return {
    kind: 'appointment',
    id: row.id,
    reference: row.appointmentCode,
    startTime: row.startTime,
    endTime: row.endTime,
    date: row.appointmentDate,
    label: `${row.appointmentCode} (${row.patientName})`,
  };
}

export async function findOverlappingOperations(
  scope: { doctorId?: number; patientId?: number },
  slot: OverlapQuery,
  db: DbConnection,
): Promise<SlotConflict | null> {
  const params: unknown[] = [slot.date, slot.endTime, slot.startTime];
  let scopeSql = '';
  if (scope.doctorId) {
    scopeSql = 'AND o.doctor_id = ?';
    params.push(scope.doctorId);
  } else if (scope.patientId) {
    scopeSql = 'AND o.patient_id = ?';
    params.push(scope.patientId);
  } else {
    return null;
  }
  if (slot.excludeId) {
    scopeSql += ' AND o.id <> ?';
    params.push(slot.excludeId);
  }
  const rows = await queryRows<
    RowDataPacket & { id: number; operationCode: string; operationDate: string; startTime: string; endTime: string; operationName: string; patientName: string }
  >(
    db,
    `SELECT o.id, o.operation_code AS operationCode, o.operation_date AS operationDate,
            o.start_time AS startTime, o.end_time AS endTime, o.operation_name AS operationName, p.full_name AS patientName
     FROM operations o INNER JOIN patients p ON p.id = o.patient_id
     WHERE o.status = 'scheduled' AND o.operation_date = ?
       AND o.start_time < ? AND o.end_time > ? ${scopeSql}
     ORDER BY o.start_time ASC LIMIT 1`,
    params,
  );
  const row = rows[0];
  if (!row) return null;
  return {
    kind: 'operation',
    id: row.id,
    reference: row.operationCode,
    startTime: row.startTime,
    endTime: row.endTime,
    date: row.operationDate,
    label: `${row.operationName} for ${row.patientName} (${row.operationCode})`,
  };
}
