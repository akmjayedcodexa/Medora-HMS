import { RowDataPacket } from 'mysql2/promise';
import { pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export interface GlobalSearchResults {
  patients: { id: number; title: string; subtitle: string; link: string }[];
  doctors: { id: number; title: string; subtitle: string; link: string }[];
  invoices: { id: number; title: string; subtitle: string; link: string }[];
  cabins: { id: number; title: string; subtitle: string; link: string }[];
}

/**
 * Quick lookup across core records for the header search. Uses parameterised
 * LIKE queries and returns at most five matches per group.
 */
export async function globalSearch(rawQuery: string): Promise<GlobalSearchResults> {
  const term = rawQuery.trim();
  const like = `%${escapeLike(term)}%`;
  const prefix = `${escapeLike(term)}%`;
  const limit = 5;

  const [patients, doctors, invoices, cabins] = await Promise.all([
    queryRows<RowDataPacket & { id: number; patientCode: string; fullName: string; status: string; phone: string }>(
      pool,
      `SELECT id, patient_code AS patientCode, full_name AS fullName, status, phone
       FROM patients
       WHERE (full_name LIKE ? OR patient_code LIKE ? OR phone LIKE ?) AND status <> 'archived'
       ORDER BY (full_name LIKE ?) DESC, full_name ASC LIMIT ?`,
      [like, like, like, prefix, limit],
    ),
    queryRows<RowDataPacket & { id: number; fullName: string; specialization: string; departmentName: string; availabilityStatus: string }>(
      pool,
      `SELECT d.id, d.full_name AS fullName, d.specialization, dep.name AS departmentName, d.availability_status AS availabilityStatus
       FROM doctors d INNER JOIN departments dep ON dep.id = d.department_id
       WHERE d.is_archived = 0 AND (d.full_name LIKE ? OR d.doctor_code LIKE ? OR d.license_number LIKE ? OR d.specialization LIKE ?)
       ORDER BY (d.full_name LIKE ?) DESC, d.full_name ASC LIMIT ?`,
      [like, like, like, like, prefix, limit],
    ),
    queryRows<RowDataPacket & { id: number; invoiceNumber: string; status: string; patientName: string; totalAmount: string }>(
      pool,
      `SELECT inv.id, inv.invoice_number AS invoiceNumber, inv.status, p.full_name AS patientName,
              CAST(COALESCE((SELECT SUM(quantity * unit_price) FROM invoice_items ii WHERE ii.invoice_id = inv.id), 0) AS DECIMAL(12,2)) AS totalAmount
       FROM invoices inv INNER JOIN patients p ON p.id = inv.patient_id
       WHERE inv.invoice_number LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ?
       ORDER BY (inv.invoice_number LIKE ?) DESC, inv.id DESC LIMIT ?`,
      [like, like, like, prefix, limit],
    ),
    queryRows<RowDataPacket & { id: number; cabinNumber: string; floor: number; cabinType: string; status: string }>(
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
    })),
    doctors: doctors.map((row) => ({
      id: row.id,
      title: `Dr. ${row.fullName}`,
      subtitle: `${row.specialization} · ${row.departmentName} · ${row.availabilityStatus.replace('_', ' ')}`,
      link: `/doctors/${row.id}`,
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
