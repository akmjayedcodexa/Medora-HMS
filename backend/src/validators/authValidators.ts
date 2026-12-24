import { z } from 'zod';
import { emailSchema, mfaCodeSchema, optionalMfaCodeSchema, passwordSchema, requiredName } from './common';

export const registerSchema = z
  .object({
    fullName: requiredName,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmPassword'], message: 'Passwords do not match.' });
    }
  });

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required.').max(128),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    fullName: requiredName,
    email: emailSchema,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
    mfaCode: optionalMfaCodeSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmPassword'], message: 'Passwords do not match.' });
    }
    if (data.currentPassword === data.newPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['newPassword'], message: 'New password must differ from the current password.' });
    }
  });

/** First-login temporary-password replacement (scoped session required). */
export const changeRequiredPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Temporary password is required.').max(128),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmPassword'], message: 'Passwords do not match.' });
    }
    if (data.currentPassword === data.newPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['newPassword'], message: 'New password must differ from the temporary password.' });
    }
  });

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(32, 'Reset token is invalid.').max(256, 'Reset token is invalid.'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirmPassword'], message: 'Passwords do not match.' });
    }
  });

const totpCode = mfaCodeSchema;

export const mfaEnableSchema = z.object({ code: totpCode }).strict();

export const profileMfaSetupSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
  })
  .strict();

export const profileMfaEnableSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    code: totpCode,
  })
  .strict();

export const emailChangeRequestSchema = z
  .object({
    newEmail: emailSchema,
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    mfaCode: optionalMfaCodeSchema,
  })
  .strict();

export const confirmEmailChangeSchema = z
  .object({
    token: z.string().trim().min(32, 'Verification token is invalid.').max(256, 'Verification token is invalid.'),
  })
  .strict();

export const mfaVerifySchema = z
  .object({
    code: z.string().trim().optional(),
    recoveryCode: z.string().trim().max(40).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasCode = Boolean(data.code);
    const hasRecovery = Boolean(data.recoveryCode);
    if (hasCode === hasRecovery) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['code'], message: 'Enter either an authenticator code or a recovery code.' });
    }
    if (hasCode && !/^\d{6}$/.test(data.code as string)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['code'], message: 'Enter the 6-digit code from your authenticator app.' });
    }
  });

export const mfaDisableSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    code: totpCode,
  })
  .strict();

export const mfaRecoveryRegenerateSchema = mfaDisableSchema;

export const currentPasswordConfirmationSchema = z
  .object({
    currentPassword: z.string().min(1, 'Your current password is required.').max(128),
    mfaCode: optionalMfaCodeSchema,
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ChangeRequiredPasswordInput = z.infer<typeof changeRequiredPasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type MfaEnableInput = z.infer<typeof mfaEnableSchema>;
export type ProfileMfaSetupInput = z.infer<typeof profileMfaSetupSchema>;
export type ProfileMfaEnableInput = z.infer<typeof profileMfaEnableSchema>;
export type EmailChangeRequestInput = z.infer<typeof emailChangeRequestSchema>;
export type ConfirmEmailChangeInput = z.infer<typeof confirmEmailChangeSchema>;
export type MfaVerifyInput = z.infer<typeof mfaVerifySchema>;
export type MfaDisableInput = z.infer<typeof mfaDisableSchema>;
