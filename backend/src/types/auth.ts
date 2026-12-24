export type UserRole = 'admin' | 'staff' | 'doctor';
import type { AuthMethod } from '../utils/jwt';

export type UserStatus = 'pending' | 'active' | 'blocked' | 'rejected';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  doctorId: number | null;
  tokenVersion: number;
  jti: string;
  tokenExpiresAt: number;
  issuedAt: number;
  authTime: number;
  amr: AuthMethod[];
  mfaAt: number | null;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
}

export interface UserPublic {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  photoPath: string | null;
  doctorId: number | null;
  doctorName: string | null;
  doctorCode: string | null;
  doctorSpecialization: string | null;
  approvedBy: number | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  mfaEnrolledAt: string | null;
}
