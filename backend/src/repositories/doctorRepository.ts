import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type DoctorAvailability = 'available' | 'on_leave' | 'unavailable';

export interface DoctorRow extends RowDataPacket {
  id: number;
  doctorCode: string;
  fullName: string;
  licenseNumber: string;
  departmentId: number;
  departmentName: string;
  departmentCode: string;
  specialization: string;
  qualifications: string;
  photoPath: string | null;
  email: string | null;
  phone: string;
  availabilityStatus: DoctorAvailability;
  joinedDate: string;
  isArchived: number | boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  totalAppointments: number;
  totalOperations: number;
}

const DOCTOR_SELECT = `
  SELECT d.id, d.doctor_code AS doctorCode, d.full_name AS fullName, d.license_number AS licenseNumber,
         d.department_id AS departmentId, dep.name AS departmentName, dep.code AS departmentCode,
         d.specialization, d.qualifications, d.photo_path AS photoPath, d.email, d.phone,
         d.availability_status AS availabilityStatus, d.joined_date AS joinedDate,
         d.is_archived AS isArchived, d.archived_at AS archivedAt,
         d.created_at AS createdAt, d.updated_at AS updatedAt,
         (SELECT COUNT(*) FROM appointments a WHERE a.doctor_id = d.id) AS totalAppointments,
         (SELECT COUNT(*) FROM operations o WHERE o.doctor_id = d.id) AS totalOperations
  FROM doctors d
  INNER JOIN departments dep ON dep.id = d.department_id
`;

export interface ListDoctorsFilters {
  search?: string;
  departmentId?: number;
  availability?: DoctorAvailability;
  includeArchived?: boolean;
  onlyDoctorId?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const SORT_COLUMNS: Record<string, string> = {
  fullName: 'd.full_name',
  doctorCode: 'd.doctor_code',
  joinedDate: 'd.joined_date',
  createdAt: 'd.created_at',
  specialization: 'd.specialization',
  departmentName: 'dep.name',
  availabilityStatus: 'd.availability_status',
};

function buildWhere(filters: ListDoctorsFilters): { sql: string; params: unknown[] } {
  const where: string[] = [];
  const params: unknown[] = [];
  if (!filters.includeArchived) where.push('d.is_archived = 0');
  if (filters.onlyDoctorId) {
    where.push('d.id = ?');
    params.push(filters.onlyDoctorId);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(d.full_name LIKE ? OR d.license_number LIKE ? OR d.specialization LIKE ? OR d.doctor_code LIKE ?)');
    params.push(like, like, like, like);
  }
  if (filters.departmentId) {
    where.push('d.department_id = ?');
    params.push(filters.departmentId);
  }
  if (filters.availability) {
    where.push('d.availability_status = ?');
    params.push(filters.availability);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function listDoctors(
  filters: ListDoctorsFilters,
  db: DbConnection = pool,
): Promise<{ rows: DoctorRow[]; total: number; summary: { total: number; available: number; onLeave: number; archived: number } }> {
  const { sql: whereSql, params } = buildWhere(filters);
  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'createdAt'] ?? 'd.created_at';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<DoctorRow>(
    db,
    `${DOCTOR_SELECT} ${whereSql} ORDER BY ${sortColumn} ${direction}, d.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM doctors d INNER JOIN departments dep ON dep.id = d.department_id ${whereSql}`,
    params,
  );
  const summaryRows = filters.onlyDoctorId
    ? await queryRows<RowDataPacket & { total: number; available: number; onLeave: number; archived: number }>(
        db,
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(availability_status = 'available' AND is_archived = 0), 0) AS available,
                COALESCE(SUM(availability_status = 'on_leave' AND is_archived = 0), 0) AS onLeave,
                COALESCE(SUM(is_archived = 1), 0) AS archived
         FROM doctors WHERE id = ?`,
        [filters.onlyDoctorId],
      )
    : await queryRows<RowDataPacket & { total: number; available: number; onLeave: number; archived: number }>(
        db,
        `SELECT COUNT(*) AS total,
                SUM(availability_status = 'available' AND is_archived = 0) AS available,
                SUM(availability_status = 'on_leave' AND is_archived = 0) AS onLeave,
                SUM(is_archived = 1) AS archived
         FROM doctors`,
      );
  const summary = summaryRows[0];
  return {
    rows,
    total: Number(countRows[0]?.total ?? 0),
    summary: {
      total: Number(summary?.total ?? 0),
      available: Number(summary?.available ?? 0),
      onLeave: Number(summary?.onLeave ?? 0),
      archived: Number(summary?.archived ?? 0),
    },
  };
}

export async function updateDoctorPhotoPath(id: number, photoPath: string | null, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE doctors SET photo_path = ? WHERE id = ?', [photoPath, id]);
}

export async function updateDoctorIdentity(
  id: number,
  data: { fullName: string; email: string | null },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(db, 'UPDATE doctors SET full_name = ?, email = ? WHERE id = ?', [data.fullName, data.email, id]);
}

export async function findDoctorById(id: number, db: DbConnection = pool): Promise<DoctorRow | null> {
  const rows = await queryRows<DoctorRow>(db, `${DOCTOR_SELECT} WHERE d.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function findDoctorByLicense(licenseNumber: string, excludeId?: number, db: DbConnection = pool): Promise<DoctorRow | null> {
  const params: unknown[] = [licenseNumber];
  let sql = `${DOCTOR_SELECT} WHERE d.license_number = ?`;
  if (excludeId) {
    sql += ' AND d.id <> ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const rows = await queryRows<DoctorRow>(db, sql, params);
  return rows[0] ?? null;
}

export async function findDoctorByIdForUpdate(id: number, db: DbConnection): Promise<DoctorRow | null> {
  const rows = await queryRows<DoctorRow>(db, `${DOCTOR_SELECT} WHERE d.id = ? LIMIT 1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export async function insertDoctor(
  data: {
    doctorCode: string;
    fullName: string;
    licenseNumber: string;
    departmentId: number;
    specialization: string;
    qualifications: string;
    photoPath: string | null;
    email: string | null;
    phone: string;
    availabilityStatus: DoctorAvailability;
    joinedDate: string;
  },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO doctors (doctor_code, full_name, license_number, department_id, specialization, qualifications, photo_path, email, phone, availability_status, joined_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.doctorCode,
      data.fullName,
      data.licenseNumber,
      data.departmentId,
      data.specialization,
      data.qualifications,
      data.photoPath,
      data.email,
      data.phone,
      data.availabilityStatus,
      data.joinedDate,
    ],
  );
  return result.insertId;
}

export async function updateDoctorRow(
  id: number,
  data: {
    fullName: string;
    licenseNumber: string;
    departmentId: number;
    specialization: string;
    qualifications: string;
    photoPath: string | null;
    email: string | null;
    phone: string;
    joinedDate: string;
  },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `UPDATE doctors SET full_name = ?, license_number = ?, department_id = ?, specialization = ?, qualifications = ?, photo_path = ?, email = ?, phone = ?, joined_date = ?
     WHERE id = ?`,
    [data.fullName, data.licenseNumber, data.departmentId, data.specialization, data.qualifications, data.photoPath, data.email, data.phone, data.joinedDate, id],
  );
}

export async function updateDoctorAvailability(id: number, status: DoctorAvailability, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE doctors SET availability_status = ? WHERE id = ?', [status, id]);
}

export async function setDoctorArchived(id: number, archived: boolean, db: DbConnection = pool): Promise<void> {
  if (archived) {
    await executeStatement(
      db,
      "UPDATE doctors SET is_archived = 1, archived_at = NOW(), availability_status = 'unavailable' WHERE id = ?",
      [id],
    );
  } else {
    await executeStatement(
      db,
      "UPDATE doctors SET is_archived = 0, archived_at = NULL, availability_status = 'available' WHERE id = ?",
      [id],
    );
  }
}

export async function getDoctorStats(id: number, db: DbConnection = pool): Promise<{
  totalAppointments: number;
  completedAppointments: number;
  upcomingAppointments: number;
  totalOperations: number;
  scheduledOperations: number;
  activeAdmissions: number;
}> {
  const rows = await queryRows<
    RowDataPacket & {
      totalAppointments: number;
      completedAppointments: number;
      upcomingAppointments: number;
      totalOperations: number;
      scheduledOperations: number;
      activeAdmissions: number;
    }
  >(
    db,
    `SELECT
       (SELECT COUNT(*) FROM appointments WHERE doctor_id = ?) AS totalAppointments,
       (SELECT COUNT(*) FROM appointments WHERE doctor_id = ? AND status = 'completed') AS completedAppointments,
       (SELECT COUNT(*) FROM appointments WHERE doctor_id = ? AND status = 'scheduled' AND appointment_date >= CURDATE()) AS upcomingAppointments,
       (SELECT COUNT(*) FROM operations WHERE doctor_id = ?) AS totalOperations,
       (SELECT COUNT(*) FROM operations WHERE doctor_id = ? AND status = 'scheduled' AND operation_date >= CURDATE()) AS scheduledOperations,
       (SELECT COUNT(*) FROM admissions WHERE doctor_id = ? AND status = 'admitted') AS activeAdmissions`,
    [id, id, id, id, id, id],
  );
  const row = rows[0];
  return {
    totalAppointments: Number(row?.totalAppointments ?? 0),
    completedAppointments: Number(row?.completedAppointments ?? 0),
    upcomingAppointments: Number(row?.upcomingAppointments ?? 0),
    totalOperations: Number(row?.totalOperations ?? 0),
    scheduledOperations: Number(row?.scheduledOperations ?? 0),
    activeAdmissions: Number(row?.activeAdmissions ?? 0),
  };
}

export async function getDoctorSchedule(id: number, db: DbConnection = pool): Promise<{
  appointments: RowDataPacket[];
  operations: RowDataPacket[];
}> {
  const appointments = await queryRows<RowDataPacket>(
    db,
    `SELECT a.id, a.appointment_code AS appointmentCode, a.appointment_date AS appointmentDate,
            a.start_time AS startTime, a.end_time AS endTime, a.status, a.reason,
            p.full_name AS patientName, p.patient_code AS patientCode, p.id AS patientId
     FROM appointments a INNER JOIN patients p ON p.id = a.patient_id
     WHERE a.doctor_id = ? AND a.status = 'scheduled' AND a.appointment_date >= CURDATE()
     ORDER BY a.appointment_date ASC, a.start_time ASC LIMIT 10`,
    [id],
  );
  const operations = await queryRows<RowDataPacket>(
    db,
    `SELECT o.id, o.operation_code AS operationCode, o.operation_name AS operationName,
            o.operation_date AS operationDate, o.start_time AS startTime, o.end_time AS endTime, o.status,
            p.full_name AS patientName, p.patient_code AS patientCode, p.id AS patientId
     FROM operations o INNER JOIN patients p ON p.id = o.patient_id
     WHERE o.doctor_id = ? AND o.status = 'scheduled' AND o.operation_date >= CURDATE()
     ORDER BY o.operation_date ASC, o.start_time ASC LIMIT 10`,
    [id],
  );
  return { appointments, operations };
}

export async function countDoctorArchiveBlockers(id: number, db: DbConnection = pool): Promise<{
  upcomingAppointments: number;
  scheduledOperations: number;
  activeAdmissions: number;
}> {
  const rows = await queryRows<
    RowDataPacket & { upcomingAppointments: number; scheduledOperations: number; activeAdmissions: number }
  >(
    db,
    `SELECT
       (SELECT COUNT(*) FROM appointments WHERE doctor_id = ? AND status = 'scheduled' AND appointment_date >= CURDATE()) AS upcomingAppointments,
       (SELECT COUNT(*) FROM operations WHERE doctor_id = ? AND status = 'scheduled' AND operation_date >= CURDATE()) AS scheduledOperations,
       (SELECT COUNT(*) FROM admissions WHERE doctor_id = ? AND status = 'admitted') AS activeAdmissions`,
    [id, id, id],
  );
  const row = rows[0];
  return {
    upcomingAppointments: Number(row?.upcomingAppointments ?? 0),
    scheduledOperations: Number(row?.scheduledOperations ?? 0),
    activeAdmissions: Number(row?.activeAdmissions ?? 0),
  };
}
