import { NextResponse } from 'next/server';
import { z } from 'zod';

import { activeMemberships } from '@/lib/auth/service';
import { getSessionContext } from '@/lib/auth/session';
import { boundedJson } from '@/lib/auth/request-guard';
import { createCommunicationRepository } from '@/server/db/communication-repository';
import { getEmailProvider } from '@/server/providers/email';
import { getSmsProvider } from '@/server/providers/sms';
import { hasPermission } from '@/server/permissions/permissions';
import { sendManualMessage } from '@/server/services/communications';

export const dynamic = 'force-dynamic';

const sendSchema = z.object({
  customerId: z.uuid(),
  channel: z.enum(['SMS', 'EMAIL']),
  body: z.string().trim().min(1).max(1600),
  subject: z.string().trim().max(200).optional(),
});

/**
 * Resolve the route tenant from the signed-in user's active memberships. The
 * route slug is never trusted on its own — it only selects an
 * already-authorized organization for this session.
 */
async function resolveOrg(userId: string, orgSlug: string) {
  const organizations = await activeMemberships(userId);
  return organizations.find((organization) => organization.slug === orgSlug) ?? null;
}

/**
 * Communications inbox API.
 *
 * - `GET` with no query → conversation list (grouped by customer, latest preview, unread count).
 * - `GET ?thread={customerId}` → chronologically ordered messages for one customer.
 * - `GET ?templates=1` → active message templates (for the quick-send sidebar).
 * - `POST` → send a staff-authored message through the idempotent dispatch engine.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
): Promise<Response> {
  const { orgSlug } = await params;
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const org = await resolveOrg(ctx.userId, orgSlug);
  if (!org) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  if (!hasPermission(org.role, 'communications:read')) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  const repo = createCommunicationRepository();
  const url = new URL(request.url);
  const threadCustomerId = url.searchParams.get('thread');
  const wantsTemplates = url.searchParams.get('templates');

  try {
    if (wantsTemplates) {
      const templates = await repo.listTemplates(org.id);
      return NextResponse.json({ ok: true, templates });
    }
    if (threadCustomerId) {
      const messages = await repo.listThreadByCustomer(org.id, threadCustomerId);
      return NextResponse.json({ ok: true, messages });
    }
    const conversations = await repo.listConversations(org.id);
    return NextResponse.json({ ok: true, conversations });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load communications.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/**
 * Send a staff-authored message from the inbox composer. Resolves the
 * organization sender details and the customer contact, then dispatches via
 * the idempotent engine (MANUAL type, unique scope so repeats are not
 * de-duplicated).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
): Promise<Response> {
  const { orgSlug } = await params;
  const ctx = await getSessionContext();
  if (!ctx) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const org = await resolveOrg(ctx.userId, orgSlug);
  if (!org) return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  if (!hasPermission(org.role, 'communications:write')) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await boundedJson(request);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid message.' },
      { status: 400 },
    );
  }
  const { customerId, channel, body: messageBody, subject } = parsed.data;

  const repo = createCommunicationRepository();
  const [branding, contact] = await Promise.all([
    repo.getOrganizationBranding(org.id),
    repo.getCustomerContact(org.id, customerId),
  ]);
  if (!contact) {
    return NextResponse.json({ ok: false, error: 'Customer not found.' }, { status: 404 });
  }

  const to = channel === 'EMAIL' ? contact.email : contact.phone;
  if (!to) {
    return NextResponse.json(
      { ok: false, error: `This customer has no ${channel === 'EMAIL' ? 'email' : 'phone number'} on file.` },
      { status: 400 },
    );
  }

  try {
    const outcome = await sendManualMessage(
      { sms: getSmsProvider(), email: getEmailProvider(), repo },
      {
        organizationId: org.id,
        customerId,
        channel,
        to,
        from: channel === 'EMAIL' ? branding.fromEmail : branding.fromPhone,
        body: messageBody,
        subject: subject ?? null,
        variables: { customerName: contact.name, companyName: branding.name },
      },
    );
    return NextResponse.json(
      { ok: true, communication: outcome.communication, dispatched: outcome.dispatched },
      { status: outcome.dispatched ? 201 : 200 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send message.';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
