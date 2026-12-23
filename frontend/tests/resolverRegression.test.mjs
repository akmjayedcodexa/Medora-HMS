import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { zodResolver } from '@hookform/resolvers/zod';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let vite;

before(async () => {
  // Load component schemas through Vite's TSX pipeline. React Router's ESM entry
  // is aliased so SSR module loading does not take its CommonJS node branch.
  vite = await createServer({
    root,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
    resolve: {
      alias: {
        'react-router-dom': path.resolve(root, 'node_modules/react-router-dom/dist/index.mjs'),
        'react-router': path.resolve(root, 'node_modules/react-router/dist/development/index.mjs'),
      },
    },
  });
});

after(async () => {
  await vite?.close();
});

async function loadSchema(modulePath, exportName = 'schema') {
  const module = await vite.ssrLoadModule(modulePath);
  const schema = module[exportName];
  assert.equal(typeof schema?.safeParse, 'function', `${modulePath} must export ${exportName}`);
  return schema;
}

function errorAt(errors, fieldPath) {
  return fieldPath.split('.').reduce((current, key) => (current == null ? undefined : current[key]), errors);
}

async function resolve(schema, values) {
  const resolver = zodResolver(schema);
  // React Hook Form always supplies an options object; mirrors its call shape.
  return resolver(values, undefined, {});
}

async function assertValid(schema, values, expectedValues = values) {
  let result;
  try {
    result = await resolve(schema, values);
  } catch (error) {
    assert.fail(`resolver rejected valid input: ${error?.stack ?? error}`);
  }
  assert.deepEqual(result.errors, {}, 'valid input must produce no field errors');
  assert.deepEqual(result.values, expectedValues, 'valid input must produce expected parsed values');
}

async function assertInvalid(schema, values, expectedErrors) {
  let result;
  try {
    result = await resolve(schema, values);
  } catch (error) {
    assert.fail(`resolver threw instead of returning validation errors: ${error?.stack ?? error}`);
  }
  assert.ok(result.errors && Object.keys(result.errors).length > 0, 'invalid input must return field errors');
  assert.deepEqual(result.values, {}, 'invalid input must not return parsed values');
  for (const [fieldPath, expectedMessage] of Object.entries(expectedErrors)) {
    const error = errorAt(result.errors, fieldPath);
    assert.ok(error?.message, `missing validation error at ${fieldPath}; got ${JSON.stringify(result.errors)}`);
    if (expectedMessage instanceof RegExp) assert.match(error.message, expectedMessage, `message at ${fieldPath}`);
    else assert.equal(error.message, expectedMessage, `message at ${fieldPath}`);
  }
}

test('RegisterPage schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/pages/auth/RegisterPage.tsx');
  await assertValid(schema, {
    fullName: 'Jane Applicant',
    email: 'jane.applicant@example.com',
    password: 'Strong@123',
    confirmPassword: 'Strong@123',
  });
  await assertInvalid(
    schema,
    { fullName: 'J', email: 'bad-email', password: 'weak', confirmPassword: 'different' },
    {
      fullName: 'Enter your full name.',
      email: 'Enter a valid email address.',
      password: 'Use at least 8 characters.',
      confirmPassword: 'Passwords do not match.',
    },
  );
});

test('LoginPage schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/pages/auth/LoginPage.tsx');
  await assertValid(schema, { email: 'admin@medora.health', password: 'Admin@12345' });
  await assertInvalid(
    schema,
    { email: '', password: '' },
    { email: 'Email address is required.', password: 'Password is required.' },
  );
});

test('UsersPage create/edit schemas: resolver handles invalid and valid input', async () => {
  const createSchema = await loadSchema('/src/pages/admin/UsersPage.tsx', 'createSchema');
  const editSchema = await loadSchema('/src/pages/admin/UsersPage.tsx', 'editSchema');
  await assertValid(createSchema, { fullName: 'New Staff', email: 'new.staff@medora.health', role: 'staff', password: '' });
  await assertInvalid(
    createSchema,
    { fullName: 'A', email: 'not-an-email', role: 'owner', password: 'weak' },
    {
      fullName: 'Enter the full name.',
      email: 'Enter a valid email address.',
      password: '8–72 characters with upper, lower, number and special character.',
    },
  );
  await assertValid(editSchema, { fullName: 'Edited Staff', email: 'edited.staff@medora.health', role: 'doctor' });
  await assertInvalid(editSchema, { fullName: '', email: '', role: 'unknown' }, { fullName: 'Enter the full name.', email: 'Email is required.' });
});

test('ProfilePage profile/password schemas: resolver handles invalid and valid input', async () => {
  const profileSchema = await loadSchema('/src/pages/profile/ProfilePage.tsx', 'profileSchema');
  const passwordSchema = await loadSchema('/src/pages/profile/ProfilePage.tsx', 'passwordSchema');
  await assertValid(profileSchema, { fullName: 'Eleanor Whitfield', email: 'admin@medora.health' });
  await assertInvalid(profileSchema, { fullName: 'E', email: 'bad' }, { fullName: 'Enter your full name.', email: 'Enter a valid email address.' });
  await assertValid(passwordSchema, { currentPassword: 'Old@12345', newPassword: 'New@12345', confirmPassword: 'New@12345' });
  await assertInvalid(
    passwordSchema,
    { currentPassword: '', newPassword: 'weak', confirmPassword: 'mismatch' },
    {
      currentPassword: 'Enter your current password.',
      newPassword: 'Use at least 8 characters.',
      confirmPassword: 'Passwords do not match.',
    },
  );
  await assertInvalid(
    passwordSchema,
    { currentPassword: 'Same@12345', newPassword: 'Same@12345', confirmPassword: 'Same@12345' },
    { newPassword: 'New password must differ from the current password.' },
  );
});

test('DepartmentsPage schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/pages/departments/DepartmentsPage.tsx');
  await assertValid(schema, {
    name: 'Cardiology',
    code: 'CARD',
    description: 'Heart care',
    location: 'Building A',
    phone: '+86 25 5550 1000',
  });
  await assertInvalid(
    schema,
    { name: 'A', code: '!!', description: 'x'.repeat(501), location: 'x'.repeat(121), phone: 'abc' },
    {
      name: 'Department name must be at least 2 characters.',
      code: 'Use letters, numbers and hyphens only.',
      description: 'Description must be 500 characters or fewer.',
      location: 'Location must be 120 characters or fewer.',
      phone: 'Enter a valid phone number.',
    },
  );
});

test('ClinicalSummaryDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/patients/ClinicalSummaryDrawer.tsx');
  await assertValid(schema, { allergies: 'Penicillin', existingConditions: 'Asthma', medicalHistory: 'Surgery in 2020' });
  await assertInvalid(
    schema,
    { allergies: 'x'.repeat(501), existingConditions: 'x'.repeat(1001), medicalHistory: 'x'.repeat(2001) },
    {
      allergies: 'Allergies must be 500 characters or fewer.',
      existingConditions: 'Existing conditions must be 1000 characters or fewer.',
      medicalHistory: 'Medical history must be 2000 characters or fewer.',
    },
  );
});

test('ConsultationFormDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/consultations/ConsultationFormDrawer.tsx');
  const valid = {
    consultationAt: '2026-12-23T10:30',
    appointmentId: '7',
    admissionId: '',
    chiefComplaint: 'Persistent cough',
    clinicalObservations: 'Chest clear',
    diagnosis: 'Viral bronchitis',
    treatmentPlan: 'Rest and fluids',
    followUpDate: '2026-12-30',
    additionalNotes: 'Return if fever persists',
    amendmentReason: '',
  };
  await assertValid(schema, valid);
  await assertInvalid(
    schema,
    { ...valid, consultationAt: '', chiefComplaint: 'X', amendmentReason: 'x'.repeat(501) },
    {
      consultationAt: 'Consultation date and time is required.',
      chiefComplaint: 'Enter the chief complaint or reason for consultation.',
      amendmentReason: 'Amendment reason is too long.',
    },
  );
});

test('DoctorFormDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/doctors/DoctorFormDrawer.tsx');
  await assertValid(schema, {
    fullName: 'Dr. Jane Doe',
    licenseNumber: 'LIC-1234',
    departmentId: 1,
    specialization: 'Cardiology',
    qualifications: 'MBBS, MD',
    email: 'jane.doe@medora.health',
    phone: '+86 25 5550 1234',
    joinedDate: '2020-01-15',
    availabilityStatus: 'available',
  });
  await assertInvalid(
    schema,
    {
      fullName: 'J',
      licenseNumber: '!!!!',
      departmentId: 0,
      specialization: '',
      qualifications: '',
      email: 'bad',
      phone: 'abc',
      joinedDate: '',
      availabilityStatus: 'busy',
    },
    {
      fullName: 'Enter the doctor’s full name.',
      licenseNumber: 'Use letters, numbers, hyphens and slashes only.',
      departmentId: 'Select a department.',
      specialization: 'Enter a specialization.',
      qualifications: 'Enter qualifications.',
      phone: 'Enter a valid phone number.',
      joinedDate: 'Joining date is required.',
    },
  );
});

test('PatientFormDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/patients/PatientFormDrawer.tsx');
  const valid = {
    fullName: 'Jane Patient',
    dateOfBirth: '1990-04-12',
    gender: 'female',
    phone: '+86 138 0000 1234',
    email: 'jane.patient@example.com',
    address: '123 Xuanwu Road, Nanjing',
    bloodGroup: 'O+',
    emergencyContactName: 'John Patient',
    emergencyContactPhone: '+86 138 0000 5678',
    allergies: 'Penicillin',
    existingConditions: '',
    medicalHistory: '',
  };
  await assertValid(schema, valid);
  await assertInvalid(
    schema,
    {
      ...valid,
      fullName: 'J',
      dateOfBirth: '',
      gender: 'unknown',
      phone: 'abc',
      email: 'bad',
      address: 'abc',
    },
    {
      fullName: 'Enter the patient’s full name.',
      dateOfBirth: 'Date of birth is required.',
      phone: 'Enter a valid phone number.',
      email: 'Enter a valid email address.',
      address: 'Enter the patient’s address (at least 5 characters).',
    },
  );
  await assertInvalid(
    schema,
    { ...valid, emergencyContactPhone: '' },
    { emergencyContactPhone: 'Add a phone number for the emergency contact.' },
  );
  await assertInvalid(
    schema,
    { ...valid, emergencyContactName: '', emergencyContactPhone: '+86 138 0000 5678' },
    { emergencyContactName: 'Add a name for the emergency contact.' },
  );
});

test('AdmitPatientDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/admissions/AdmitPatientDrawer.tsx');
  await assertValid(schema, {
    patientId: 1,
    cabinId: 2,
    doctorId: 3,
    expectedDischargeDate: '2027-01-05',
    admissionReason: 'Post-operative observation',
    notes: '',
  });
  await assertInvalid(
    schema,
    { patientId: 0, cabinId: null, doctorId: null, expectedDischargeDate: '', admissionReason: '', notes: '' },
    {
      patientId: 'Select a patient.',
      cabinId: 'Select an available cabin.',
      doctorId: 'Select an attending doctor.',
      admissionReason: 'Enter the reason for admission.',
    },
  );
});

test('AppointmentFormDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/appointments/AppointmentFormDrawer.tsx');
  await assertValid(schema, {
    patientId: 1,
    doctorId: 2,
    appointmentDate: '2099-01-05',
    startTime: '09:00',
    durationMinutes: 30,
    reason: 'Follow-up review',
    notes: '',
  });
  await assertInvalid(
    schema,
    { patientId: 0, doctorId: null, appointmentDate: '', startTime: '09:00', durationMinutes: 12, reason: '', notes: '' },
    {
      patientId: 'Select a patient.',
      doctorId: 'Select a doctor.',
      appointmentDate: 'Appointment date is required.',
      durationMinutes: 'Choose a valid duration.',
      reason: 'Enter a reason for the visit.',
    },
  );
});

test('OperationFormDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/operations/OperationFormDrawer.tsx');
  await assertValid(schema, {
    patientId: 1,
    doctorId: 2,
    operationName: 'Laparoscopic appendectomy',
    operationDate: '2099-02-01',
    startTime: '09:00',
    durationMinutes: 60,
    cost: '1200.00',
    notes: '',
  });
  await assertInvalid(
    schema,
    {
      patientId: 0,
      doctorId: null,
      operationName: '',
      operationDate: '',
      startTime: '09:00',
      durationMinutes: 10,
      cost: 'bad',
      notes: '',
    },
    {
      patientId: 'Select a patient.',
      doctorId: 'Select a surgeon.',
      operationName: 'Enter the operation name.',
      operationDate: 'Operation date is required.',
      durationMinutes: 'Minimum duration is 30 minutes.',
      cost: 'Enter a non-negative cost with up to two decimal places.',
    },
  );
});

test('CabinFormDrawer schema: resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/cabins/CabinFormDrawer.tsx');
  await assertValid(schema, {
    cabinNumber: 'CAB-999',
    floor: 2,
    cabinType: 'general',
    dailyRate: '450.00',
    status: 'available',
    notes: '',
  });
  await assertInvalid(
    schema,
    { cabinNumber: '', floor: 101, cabinType: 'suite', dailyRate: 'abc', status: 'closed', notes: '' },
    {
      cabinNumber: 'Cabin number is required.',
      floor: 'Floor must be 100 or below.',
      dailyRate: 'Enter a daily rate with up to two decimal places.',
    },
  );
});

test('InvoiceFormDrawer schema (including nested item fields): resolver handles invalid and valid input', async () => {
  const schema = await loadSchema('/src/features/billing/InvoiceFormDrawer.tsx');
  const itemSchema = await loadSchema('/src/features/billing/InvoiceFormDrawer.tsx', 'itemSchema');
  const valid = {
    patientId: 1,
    admissionId: 0,
    dueDate: '2099-01-10',
    notes: '',
    includeCabinCharge: true,
    includeOperationCharges: false,
    items: [
      { category: 'additional_service', description: 'Physiotherapy session', quantity: 2, unitPrice: '150.00' },
    ],
  };
  await assertValid(schema, valid);
  await assertInvalid(
    schema,
    {
      ...valid,
      patientId: 0,
      dueDate: '',
      items: [
        { category: 'additional_service', description: 'Valid line', quantity: 1, unitPrice: '10.00' },
        { category: 'additional_service', description: 'X', quantity: 0, unitPrice: '12.345' },
      ],
    },
    {
      patientId: 'Select a patient.',
      dueDate: 'Due date is required.',
      'items.1.description': 'Describe this charge.',
      'items.1.quantity': 'Minimum 1',
      'items.1.unitPrice': 'Amount, e.g. 150.00',
    },
  );
  await assertValid(itemSchema, {
    category: 'operation',
    description: 'Theatre charge',
    quantity: '3',
    unitPrice: '250.00',
  }, {
    category: 'operation',
    description: 'Theatre charge',
    quantity: 3,
    unitPrice: '250.00',
  });
  await assertInvalid(
    itemSchema,
    { category: 'unknown', description: '', quantity: '0', unitPrice: 'free' },
    {
      description: 'Describe this charge.',
      quantity: 'Minimum 1',
      unitPrice: 'Amount, e.g. 150.00',
    },
  );
});

test('numeric schemas preserve coercion with z.coerce.number<number>()', async () => {
  const appointmentSchema = await loadSchema('/src/features/appointments/AppointmentFormDrawer.tsx');
  const operationSchema = await loadSchema('/src/features/operations/OperationFormDrawer.tsx');
  const cabinSchema = await loadSchema('/src/features/cabins/CabinFormDrawer.tsx');
  const invoiceSchema = await loadSchema('/src/features/billing/InvoiceFormDrawer.tsx');

  await assertValid(
    appointmentSchema,
    { patientId: 1, doctorId: 2, appointmentDate: '2099-01-05', startTime: '09:00', durationMinutes: '45', reason: 'Follow-up review', notes: '' },
    { patientId: 1, doctorId: 2, appointmentDate: '2099-01-05', startTime: '09:00', durationMinutes: 45, reason: 'Follow-up review', notes: '' },
  );
  await assertValid(
    operationSchema,
    { patientId: 1, doctorId: 2, operationName: 'Scoped procedure', operationDate: '2099-02-01', startTime: '09:00', durationMinutes: '60', cost: '1200.00', notes: '' },
    { patientId: 1, doctorId: 2, operationName: 'Scoped procedure', operationDate: '2099-02-01', startTime: '09:00', durationMinutes: 60, cost: '1200.00', notes: '' },
  );
  await assertValid(
    cabinSchema,
    { cabinNumber: 'CAB-999', floor: '3', cabinType: 'general', dailyRate: '450.00', status: 'available', notes: '' },
    { cabinNumber: 'CAB-999', floor: 3, cabinType: 'general', dailyRate: '450.00', status: 'available', notes: '' },
  );
  await assertValid(
    invoiceSchema,
    { patientId: 1, admissionId: 0, dueDate: '2099-01-10', notes: '', includeCabinCharge: true, includeOperationCharges: false, items: [{ category: 'additional_service', description: 'Coerced quantity', quantity: '2', unitPrice: '150.00' }] },
    { patientId: 1, admissionId: 0, dueDate: '2099-01-10', notes: '', includeCabinCharge: true, includeOperationCharges: false, items: [{ category: 'additional_service', description: 'Coerced quantity', quantity: 2, unitPrice: '150.00' }] },
  );
});
