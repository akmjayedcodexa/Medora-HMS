import { registerSchema, changePasswordSchema } from '../../src/validators/authValidators';
import { createPatientSchema } from '../../src/validators/patientValidators';
import { createAppointmentSchema } from '../../src/validators/appointmentValidators';
import { createInvoiceSchema, invoiceItemSchema } from '../../src/validators/invoiceValidators';
import { createDoctorSchema } from '../../src/validators/doctorValidators';
import { createAdmissionSchema } from '../../src/validators/admissionValidators';
import { createOperationSchema } from '../../src/validators/operationValidators';

describe('Request validation schemas', () => {
  test('registration accepts valid input and rejects mismatched confirmation', () => {
    const valid = registerSchema.safeParse({
      fullName: 'New Staff',
      email: 'Staff@Example.com',
      password: 'Strong@123',
      confirmPassword: 'Strong@123',
    });
    expect(valid.success).toBe(true);
    if (valid.success) expect(valid.data.email).toBe('staff@example.com');

    const mismatch = registerSchema.safeParse({
      fullName: 'New Staff',
      email: 'staff@example.com',
      password: 'Strong@123',
      confirmPassword: 'Different@123',
    });
    expect(mismatch.success).toBe(false);
  });

  test('public registration rejects privilege escalation fields', () => {
    const result = registerSchema.safeParse({
      fullName: 'Attacker',
      email: 'attacker@example.com',
      password: 'Strong@123',
      confirmPassword: 'Strong@123',
      role: 'admin',
    });
    expect(result.success).toBe(false);
  });

  test('change password requires a new value different from the current one', () => {
    const same = changePasswordSchema.safeParse({
      currentPassword: 'Strong@123',
      newPassword: 'Strong@123',
      confirmPassword: 'Strong@123',
    });
    expect(same.success).toBe(false);
  });

  test('patient schema enforces emergency contact pairing and valid DOB', () => {
    const base = {
      fullName: 'Jordan Lee',
      dateOfBirth: '1990-05-10',
      gender: 'other',
      phone: '+86 138 0000 9999',
      address: '12 Example Street, Nanjing',
    };
    expect(createPatientSchema.safeParse(base).success).toBe(true);
    expect(createPatientSchema.safeParse({ ...base, emergencyContactName: 'Sam Lee' }).success).toBe(false);
    expect(createPatientSchema.safeParse({ ...base, emergencyContactPhone: '+86 138 0000 8888' }).success).toBe(false);
    expect(createPatientSchema.safeParse({ ...base, dateOfBirth: '1990-02-31' }).success).toBe(false);
  });

  test('appointment schema rejects unsupported durations and missing reason', () => {
    const base = {
      patientId: 1,
      doctorId: 1,
      appointmentDate: '2026-12-24',
      startTime: '09:30',
      reason: 'Follow-up consultation',
    };
    const parsed = createAppointmentSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.durationMinutes).toBe(30);
    expect(createAppointmentSchema.safeParse({ ...base, durationMinutes: 17 }).success).toBe(false);
    expect(createAppointmentSchema.safeParse({ ...base, reason: '' }).success).toBe(false);
  });

  test('invoice schema rejects negative charges, zero quantities and empty manual line', () => {
    expect(invoiceItemSchema.safeParse({ category: 'cabin', description: 'Stay', quantity: 2, unitPrice: '-5' }).success).toBe(false);
    expect(invoiceItemSchema.safeParse({ category: 'cabin', description: 'Stay', quantity: 0, unitPrice: '5.00' }).success).toBe(false);
    expect(invoiceItemSchema.safeParse({ category: 'invalid', description: 'Stay', quantity: 1, unitPrice: '5.00' }).success).toBe(false);
    const valid = createInvoiceSchema.safeParse({ patientId: 1, dueDate: '2026-12-31', items: [{ category: 'additional_service', description: 'Consultation', quantity: 1, unitPrice: '50' }] });
    expect(valid.success).toBe(true);
  });

  test('doctor and admission schemas validate identifiers and references', () => {
    const doctor = createDoctorSchema.safeParse({
      fullName: 'Dr. Test Person',
      licenseNumber: 'lic-test-001',
      departmentId: 1,
      specialization: 'Cardiology',
      qualifications: 'MBBS, MD',
      phone: '+86 25 5550 9999',
      joinedDate: '2024-01-15',
    });
    expect(doctor.success).toBe(true);
    if (doctor.success) expect(doctor.data.licenseNumber).toBe('LIC-TEST-001');
    expect(createDoctorSchema.safeParse({ fullName: 'X Y', licenseNumber: '!!', departmentId: 1, specialization: 'A', qualifications: 'B', phone: '12345678', joinedDate: '2024-01-15' }).success).toBe(false);

    expect(createAdmissionSchema.safeParse({ patientId: 1, cabinId: 1, doctorId: 1, admissionReason: 'Observation' }).success).toBe(true);
    // Optional fields sent as null by API clients are normalised to undefined.
    expect(createAdmissionSchema.safeParse({ patientId: 1, cabinId: 1, doctorId: 1, admissionReason: 'Observation', expectedDischargeDate: null, notes: null }).success).toBe(true);
    expect(createDoctorSchema.safeParse({ fullName: 'Dr. Nullable Email', licenseNumber: 'LIC-NULL-1', departmentId: 1, specialization: 'Cardiology', qualifications: 'MBBS', email: null, phone: '+86 25 5550 9998', joinedDate: '2024-01-15' }).success).toBe(true);
    expect(createAdmissionSchema.safeParse({ patientId: 1, cabinId: 1, doctorId: 1, admissionReason: 'Observation', expectedDischargeDate: '2026-13-40' }).success).toBe(false);
  });

  test('operation schema rejects invalid duration increments and negative cost', () => {
    const base = { patientId: 1, doctorId: 1, operationName: 'Appendectomy', operationDate: '2026-12-24', startTime: '08:00', cost: '1200.00' };
    expect(createOperationSchema.safeParse(base).success).toBe(true);
    expect(createOperationSchema.safeParse({ ...base, durationMinutes: 20 }).success).toBe(false); // below minimum
    expect(createOperationSchema.safeParse({ ...base, durationMinutes: 70 }).success).toBe(false); // not multiple of 15
    expect(createOperationSchema.safeParse({ ...base, cost: '-10' }).success).toBe(false);
  });
});
