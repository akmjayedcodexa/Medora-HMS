import { RowDataPacket } from 'mysql2/promise';
import { pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';
import type { UserRole } from '../types/auth';

export interface GlobalSearchHit {
  id: number;
  title: string;
  subtitle: string;
  link: string;
  photoKind?: 'patient' | 'doctor';
  photoPath?: string | null;
  entityId?: number;
}

export interface GlobalSearchResults {
  patients: GlobalSearchHit[];
  doctors: GlobalSearchHit[];
  invoices: GlobalSearchHit[];
  cabins: GlobalSearchHit[];
}

const DOCTOR_PATIENT_SCOPE = `p.id IN (
  SELECT patient_id FROM appointments WHERE doctor_id = ? AND status <> 'cancelled'
  UNION SELECT patient_id FROM admissions WHERE doctor_id = ?
  UNION SELECT patient_id FROM operations WHERE doctor_id = ? AND status <> 'cancelled'
  UNION SELECT patient_id FROM consultations WHERE doctor_id = ?
)`;

/**
 * Quick lookup across core records for the header search. Uses parameterised
 * LIKE queries and returns at most five matches per group. Doctor accounts are
 * restricted to their own professional record and patients inside their
 * authorized care relationships, and never see billing or hospital-wide cabins.
 */
export async function globalSearch(rawQuery: string, scope?: { role?: UserRole; doctorId?: number | null }): Promise<GlobalSearchResults> {
  const term = rawQuery.trim();
  const like = `%${escapeLike(term)}%`;
  const prefix = `${escapeLike(term)}%`;
  const limit = 5;
  const isDoctor = scope?.role === 'doctor';
  const doctorId = scope?.doctorId ?? null;

  if (isDoctor && !doctorId) {
    return { patients: [], doctors: [], invoices: [], cabins: [] };
  }

  const patientWhere = `(p.full_name LIKE ? OR p.patient_code LIKE ? OR p.phone LIKE ?) AND p.status <> 'archived'${isDoctor ? ` AND ${DOCTOR_PATIENT_SCOPE}` : ''}`;
  const patientParams: unknown[] = [like, like, like];
  if (isDoctor) patientParams.push(doctorId, doctorId, doctorId, doctorId);
  patientParams.push(prefix, limit);

  const doctorWhere = `d.is_archived = 0 AND (d.full_name LIKE ? OR d.doctor_code LIKE ? OR d.license_number LIKE ? OR d.specialization LIKE ?)${isDoctor ? ' AND d.id = ?' : ''}`;
  const doctorParams: unknown[] = [like, like, like, like];
  if (isDoctor) doctorParams.push(doctorId);
  doctorParams.push(prefix, limit);

  const [patients, doctors, invoices, cabins] = await Promise.all([
    queryRows<RowDataPacket & { id: number; fullName: string; status: string; phone: string; patientCode: string; photoPath: string | null }>(
      pool,
      `SELECT p.id, p.patient_code AS patientCode, p.full_name AS fullName, p.status, p.phone, p.photo_path AS photoPath
       FROM patients p
       WHERE ${patientWhere}
       ORDER BY (p.full_name LIKE ?) DESC, p.full_name ASC LIMIT ?`,
      patientParams,
    ),
    queryRows<RowDataPacket & { id: number; fullName: string; specialization: string; departmentName: string; availabilityStatus: string; photoPath: string | null }>(
      pool,
      `SELECT d.id, d.full_name AS fullName, d.specialization, dep.name AS departmentName, d.availability_status AS availabilityStatus, d.photo_path AS photoPath
       FROM doctors d INNER JOIN departments dep ON dep.id = d.department_id
       WHERE ${doctorWhere}
       ORDER BY (d.full_name LIKE ?) DESC, d.full_name ASC LIMIT ?`,
      doctorParams,
    ),
    isDoctor
      ? Promise.resolve([])
      : queryRows<RowDataPacket & { id: number; invoiceNumber: string; status: string; patientName: string; totalAmount: string }>(
          pool,
          `SELECT inv.id, inv.invoice_number AS invoiceNumber, inv.status, p.full_name AS patientName,
                  CAST(COALESCE((SELECT SUM(quantity * unit_price) FROM invoice_items ii WHERE ii.invoice_id = inv.id), 0) AS DECIMAL(12,2)) AS totalAmount
           FROM invoices inv INNER JOIN patients p ON p.id = inv.patient_id
           WHERE inv.invoice_number LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ?
           ORDER BY (inv.invoice_number LIKE ?) DESC, inv.id DESC LIMIT ?`,
          [like, like, like, prefix, limit],
        ),
    isDoctor
      ? Promise.resolve([])
      : queryRows<RowDataPacket & { id: number; cabinNumber: string; floor: number; cabinType: string; status: string }>(
          pool,
          `SELECT id, cabin_number AS cabinNumber, floor, cabin_type AS cabinType, status
           FROM cabins WHERE cabin_number LIKE ? ORDER BY cabin_number ASC LIMIT ?`,
          [like, limit],
        ),
  ]);

  return {
    patients: patients.map((row) => ({
      id: row.id,
      title: row.fullName,
      subtitle: `${row.patientCode} · ${row.status} · ${row.phone}`,
      link: `/patients/${row.id}`,
      photoKind: 'patient',
      photoPath: row.photoPath,
      entityId: row.id,
    })),
    doctors: doctors.map((row) => ({
      id: row.id,
      title: `Dr. ${row.fullName}`,
      subtitle: `${row.specialization} · ${row.departmentName} · ${row.availabilityStatus.replace('_', ' ')}`,
      link: `/doctors/${row.id}`,
      photoKind: 'doctor',
      photoPath: row.photoPath,
      entityId: row.id,
    })),
    invoices: invoices.map((row) => ({
      id: row.id,
      title: row.invoiceNumber,
      subtitle: `${row.patientName} · ${row.status} · ${row.totalAmount}`,
      link: `/billing?invoice=${row.id}`,
    })),
    cabins: cabins.map((row) => ({
      id: row.id,
      title: `Cabin ${row.cabinNumber}`,
      subtitle: `Floor ${row.floor} · ${row.cabinType} · ${row.status}`,
      link: `/cabins?search=${encodeURIComponent(row.cabinNumber)}`,
    })),
  };
}
