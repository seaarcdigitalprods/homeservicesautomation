import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type { MembershipRole } from '@/generated/prisma/client';
import { deliverDemoResetMessage } from '@/lib/auth/demo-mailbox';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import {
  resetPasswordRequestSchema,
  signInSchema,
  signUpSchema,
  type SignInValues,
  type SignUpValues,
} from '@/lib/auth/schemas';
import { validateRuntimeEnv } from '@/env';
import { getIdentityPrisma } from '@/server/db/prisma';

export type AuthServiceResult =
  { ok: true; redirectTo?: string; message?: string } | { ok: false; message: string };

/**
 * Persistence boundary for the future Auth.js/Prisma adapter. UI components depend
 * on this contract rather than on a temporary database shape.
 */
export interface AuthService {
  signIn(values: SignInValues): Promise<AuthServiceResult>;
  signUp(values: SignUpValues): Promise<AuthServiceResult>;
  requestPasswordReset(email: string): Promise<AuthServiceResult>;
  resetPassword(values: {
    resetToken: string;
    password: string;
  }): Promise<AuthServiceResult>;
}

export type AuthenticatedIdentity = Readonly<{
  id: string;
  email: string;
  name: string | null;
  organizationId: string;
  organizationSlug: string;
  role: MembershipRole;
}>;

type MembershipRow = {
  organization_id: string;
  organization_slug: string;
  membership_role: MembershipRole;
};

export type ActiveOrganization = Readonly<{
  id: string;
  slug: string;
  role: MembershipRole;
}>;

const INVALID_CREDENTIALS = 'Invalid email or password.';
const GENERIC_RESET_MESSAGE = 'If an account exists, a reset link is on its way.';
const LOCKOUT_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export function normalizeEmail(email: string): string {
  return email.trim().toLocaleLowerCase('en-US');
}

export async function createInvitationCapability(invitation: {
  id: string;
  email: string;
  expiresAt: Date;
}): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await getIdentityPrisma().capabilityToken.create({
    data: {
      tokenHash: hashToken(token),
      purpose: 'INVITATION',
      targetId: invitation.id,
      expiresAt: invitation.expiresAt,
    },
  });
  const env = validateRuntimeEnv();
  deliverDemoResetMessage({
    to: invitation.email,
    subject: 'You are invited to JobPilot',
    actionUrl: `${env.AUTH_URL}/sign-up?invite=${encodeURIComponent(token)}`,
    actionLabel: 'Accept invitation',
    createdAt: new Date(),
  });
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function workspaceSlug(name: string): string {
  const base =
    name
      .toLocaleLowerCase('en-US')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 44) || 'workspace';
  return `${base}-${randomBytes(4).toString('hex')}`;
}

/** Chooses a deterministic initial organization for the JWT at sign-in. */
async function defaultActiveMembership(
  userId: string,
): Promise<ActiveOrganization | null> {
  return (await activeMemberships(userId))[0] ?? null;
}

export async function activeMemberships(userId: string): Promise<ActiveOrganization[]> {
  const identity = getIdentityPrisma();
  const rows = await identity.$queryRaw<MembershipRow[]>`
    SELECT organization_id, organization_slug, membership_role
    FROM auth_active_membership(${userId}::uuid)
  `;
  return rows.map((row) => ({
    id: row.organization_id,
    slug: row.organization_slug,
    role: row.membership_role,
  }));
}

/** Used by Auth.js CredentialsProvider; it never exposes lockout/account details. */
export async function authenticateCredentials(
  values: SignInValues,
): Promise<AuthenticatedIdentity | null> {
  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) return null;

  const identity = getIdentityPrisma();
  const email = normalizeEmail(parsed.data.email);
  const user = await identity.user.findUnique({ where: { email } });
  if (!user?.passwordHash || (user.lockedUntil && user.lockedUntil > new Date()))
    return null;

  const passwordMatches = await verifyPassword(user.passwordHash, parsed.data.password);
  if (!passwordMatches) {
    const failedLoginCount = user.failedLoginCount + 1;
    await identity.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount,
        lockedUntil:
          failedLoginCount >= LOCKOUT_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS) : null,
      },
    });
    return null;
  }

  const membership = await defaultActiveMembership(user.id);
  if (!membership) return null;
  await identity.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null },
  });
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    organizationId: membership.id,
    organizationSlug: membership.slug,
    role: membership.role,
  };
}

export const credentialsAuthService: AuthService = {
  async signIn(values) {
    return (await authenticateCredentials(values))
      ? { ok: true, redirectTo: '/onboarding' }
      : { ok: false, message: INVALID_CREDENTIALS };
  },

  async signUp(values) {
    const parsed = signUpSchema.safeParse(values);
    if (!parsed.success)
      return { ok: false, message: 'Please correct the highlighted fields.' };

    const identity = getIdentityPrisma();
    const email = normalizeEmail(parsed.data.email);
    const name = `${parsed.data.firstName.trim()} ${parsed.data.lastName.trim()}`;
    const exists = await identity.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (exists) return { ok: false, message: 'Unable to create this account.' };

    const userId = randomUUID();
    const organizationId = randomUUID();
    try {
      await identity.$transaction(async (db) => {
        await db.user.create({
          data: {
            id: userId,
            email,
            name,
            passwordHash: await hashPassword(parsed.data.password),
          },
        });
        if (parsed.data.invitationToken) {
          const consumed = await db.capabilityToken.updateMany({
            where: {
              tokenHash: hashToken(parsed.data.invitationToken),
              purpose: 'INVITATION',
              consumedAt: null,
              expiresAt: { gt: new Date() },
            },
            data: { consumedAt: new Date() },
          });
          if (consumed.count !== 1) throw new Error('Invalid invitation');
          const token = await db.capabilityToken.findUniqueOrThrow({
            where: { tokenHash: hashToken(parsed.data.invitationToken) },
          });
          await db.$executeRaw`SELECT auth_accept_invitation(${userId}::uuid, ${token.targetId}::uuid)`;
        } else {
          await db.$executeRaw`
            SELECT auth_provision_workspace(
              ${userId}::uuid,
              ${organizationId}::uuid,
              ${name + "'s workspace"},
              ${workspaceSlug(name)}
            )
          `;
        }
      });
    } catch {
      return { ok: false, message: 'Unable to create this account.' };
    }
    return { ok: true, redirectTo: '/onboarding' };
  },

  async requestPasswordReset(email) {
    const parsed = signInSchema.pick({ email: true }).safeParse({ email });
    if (!parsed.success) return { ok: true, message: GENERIC_RESET_MESSAGE };

    const identity = getIdentityPrisma();
    const user = await identity.user.findUnique({
      where: { email: normalizeEmail(parsed.data.email) },
    });
    if (user) {
      const token = randomBytes(32).toString('base64url');
      await identity.$transaction([
        identity.capabilityToken.deleteMany({
          where: { targetId: user.id, purpose: 'PASSWORD_RESET', consumedAt: null },
        }),
        identity.capabilityToken.create({
          data: {
            tokenHash: hashToken(token),
            purpose: 'PASSWORD_RESET',
            targetId: user.id,
            expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
          },
        }),
      ]);
      const env = validateRuntimeEnv();
      deliverDemoResetMessage({
        to: user.email,
        subject: 'Reset your JobPilot password',
        actionUrl: `${env.AUTH_URL}/reset-password?token=${encodeURIComponent(token)}`,
        actionLabel: 'Open reset link',
        createdAt: new Date(),
      });
    }
    return { ok: true, message: GENERIC_RESET_MESSAGE };
  },

  async resetPassword(values) {
    const parsed = resetPasswordRequestSchema.safeParse(values);
    if (!parsed.success)
      return { ok: false, message: 'This reset link is invalid or expired.' };

    const identity = getIdentityPrisma();
    const token = await identity.capabilityToken.findUnique({
      where: { tokenHash: hashToken(parsed.data.resetToken) },
    });
    if (
      !token ||
      token.purpose !== 'PASSWORD_RESET' ||
      token.consumedAt ||
      token.expiresAt <= new Date()
    ) {
      return { ok: false, message: 'This reset link is invalid or expired.' };
    }

    const consumed = await identity.$transaction(async (db) => {
      const result = await db.capabilityToken.updateMany({
        where: { id: token.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (result.count !== 1) return false;
      await db.user.update({
        where: { id: token.targetId },
        data: {
          passwordHash: await hashPassword(parsed.data.password),
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      return true;
    });
    return consumed
      ? { ok: true, redirectTo: '/sign-in', message: 'Your password has been reset.' }
      : { ok: false, message: 'This reset link is invalid or expired.' };
  },
};

/**
 * Deliberately fails closed until the Auth.js configuration and persistence schema
 * are available. It never creates browser-only accounts or session cookies.
 */
export const unavailableAuthService: AuthService = credentialsAuthService;
