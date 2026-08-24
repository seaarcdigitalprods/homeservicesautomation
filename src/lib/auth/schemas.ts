import { z } from 'zod';

export const workEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid work email address.'),
});

export const signInSchema = workEmailSchema.extend({
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

export const signUpSchema = workEmailSchema.extend({
  firstName: z.string().trim().min(1, 'Enter your first name.').max(80),
  lastName: z.string().trim().min(1, 'Enter your last name.').max(80),
  password: z.string().min(12, 'Use at least 12 characters for your password.'),
  invitationToken: z.string().min(24).optional(),
});

export const resetPasswordRequestSchema = z.object({
  resetToken: z.string().min(24, 'Enter the reset token from your email.'),
  password: z.string().min(12, 'Use at least 12 characters for your password.'),
});

export const resetPasswordSchema = resetPasswordRequestSchema
  .extend({ confirmPassword: z.string() })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export type SignInValues = z.infer<typeof signInSchema>;
export type SignUpValues = z.infer<typeof signUpSchema>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
