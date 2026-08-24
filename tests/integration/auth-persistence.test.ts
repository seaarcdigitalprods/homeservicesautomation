import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';

import { getDemoMessages } from '@/lib/auth/demo-mailbox';
import {
  activeMemberships,
  authenticateCredentials,
  createInvitationCapability,
  credentialsAuthService,
} from '@/lib/auth/service';
import { organizationOptions } from '@/lib/auth/session';
import { disconnectBasePrismaForTests, getIdentityPrisma } from '@/server/db/prisma';
import { withTenantRepository } from '@/server/db';

const owner = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL });

function resetTokenFor(email: string): string {
  const message = getDemoMessages().find(
    (candidate) => candidate.to === email && candidate.subject.startsWith('Reset'),
  );
  expect(message).toBeDefined();
  return new URL(message!.actionUrl).searchParams.get('token')!;
}

describe.sequential('credential identity persistence', () => {
  it('normalizes credentials, locks repeated failures, and consumes reset tokens once', async () => {
    const email = `auth-${randomUUID()}@example.test`;
    const initialPassword = 'a-secure-initial-password';
    const result = await credentialsAuthService.signUp({
      firstName: 'Authentication',
      lastName: 'Test',
      email: ` ${email.toUpperCase()} `,
      password: initialPassword,
    });
    expect(result).toEqual({ ok: true, redirectTo: '/onboarding' });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        authenticateCredentials({ email, password: 'incorrect-password' }),
      ).resolves.toBeNull();
    }
    await expect(
      authenticateCredentials({ email, password: initialPassword }),
    ).resolves.toBeNull();
    await expect(
      getIdentityPrisma().user.findUniqueOrThrow({ where: { email } }),
    ).resolves.toMatchObject({ failedLoginCount: 5 });

    await expect(credentialsAuthService.requestPasswordReset(email)).resolves.toMatchObject({
      ok: true,
    });
    const token = resetTokenFor(email);
    const nextPassword = 'a-secure-replacement-password';
    await expect(
      credentialsAuthService.resetPassword({ resetToken: token, password: nextPassword }),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      credentialsAuthService.resetPassword({ resetToken: token, password: nextPassword }),
    ).resolves.toMatchObject({ ok: false });
    await expect(
      authenticateCredentials({ email, password: nextPassword }),
    ).resolves.toMatchObject({ email });
  });

  it('accepts a hashed, single-use invitation for the invited email only', async () => {
    const ownerEmail = `owner-${randomUUID()}@example.test`;
    await credentialsAuthService.signUp({
      firstName: 'Invitation',
      lastName: 'Owner',
      email: ownerEmail,
      password: 'a-secure-owner-password',
    });
    const ownerUser = await getIdentityPrisma().user.findUniqueOrThrow({
      where: { email: ownerEmail },
    });
    const ownerIdentity = await authenticateCredentials({
      email: ownerEmail,
      password: 'a-secure-owner-password',
    });
    const invitationId = randomUUID();
    const invitedEmail = `invitee-${randomUUID()}@example.test`;
    await owner.query(
      `INSERT INTO invitations (id, organization_id, email, role, status, inviter_id, expires_at, updated_at)
       VALUES ($1, $2, $3, 'RESPONDER', 'PENDING', $4, now() + interval '1 day', now())`,
      [invitationId, ownerIdentity!.organizationId, invitedEmail, ownerUser.id],
    );
    await createInvitationCapability({
      id: invitationId,
      email: invitedEmail,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const message = getDemoMessages().find(
      (candidate) =>
        candidate.to === invitedEmail && candidate.subject.startsWith('You are invited'),
    );
    const invitationToken = new URL(message!.actionUrl).searchParams.get('invite')!;

    await expect(
      credentialsAuthService.signUp({
        firstName: 'Invited',
        lastName: 'Teammate',
        email: invitedEmail,
        password: 'a-secure-invite-password',
        invitationToken,
      }),
    ).resolves.toMatchObject({ ok: true });
    const invitee = await authenticateCredentials({
      email: invitedEmail,
      password: 'a-secure-invite-password',
    });
    expect(invitee).toMatchObject({
      organizationId: ownerIdentity!.organizationId,
      role: 'RESPONDER',
    });
    await expect(
      owner.query('SELECT status FROM invitations WHERE id = $1', [invitationId]),
    ).resolves.toMatchObject({ rows: [{ status: 'ACCEPTED' }] });
  });

  it('returns all active workspaces for switching while authorizing the selected route tenant', async () => {
    const email = `switcher-${randomUUID()}@example.test`;
    await credentialsAuthService.signUp({
      firstName: 'Switcher',
      lastName: 'Member',
      email,
      password: 'a-secure-switcher-password',
    });
    const user = await getIdentityPrisma().user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });
    const initialMembership = (await activeMemberships(user.id))[0]!;
    const secondOrganizationId = randomUUID();
    const secondOrganizationSlug = `second-workspace-${randomUUID().slice(0, 8)}`;
    await owner.query(
      `INSERT INTO organizations (id, slug, name, timezone, updated_at)
       VALUES ($1, $2, 'Second Workspace', 'UTC', now())`,
      [secondOrganizationId, secondOrganizationSlug],
    );
    await owner.query(
      `INSERT INTO memberships (id, organization_id, user_id, role, status, updated_at)
       VALUES ($1, $2, $3, 'VIEWER', 'ACTIVE', now())`,
      [randomUUID(), secondOrganizationId, user.id],
    );

    const organizations = await activeMemberships(user.id);
    expect(organizations).toEqual(
      expect.arrayContaining([
        expect.objectContaining(initialMembership),
        { id: secondOrganizationId, slug: secondOrganizationSlug, role: 'VIEWER' },
      ]),
    );
    expect(organizationOptions(organizations)).toEqual(
      expect.arrayContaining([
        { slug: initialMembership.slug, role: 'Owner' },
        { slug: secondOrganizationSlug, role: 'Read Only' },
      ]),
    );
    await expect(
      withTenantRepository(
        { userId: user.id, organizationId: secondOrganizationId },
        'workspace:read',
        async ({ db, organizationId }) =>
          db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
      ),
    ).resolves.toMatchObject({ slug: secondOrganizationSlug });
  });
});

afterAll(async () => {
  // The database protects the final active owner from removal. These isolated,
  // UUID-keyed fixtures are intentionally left for the integration database's
  // suite-level truncation rather than bypassing that production invariant.
  await disconnectBasePrismaForTests();
  await owner.end();
});
