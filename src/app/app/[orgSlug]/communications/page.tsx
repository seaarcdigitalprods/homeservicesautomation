import { MessageSquare, Plus } from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { createCommunicationRepository } from '@/server/db/communication-repository';
import type {
  CommunicationRecord,
  CommunicationTemplateRecord,
  ConversationSummary,
} from '@/server/services/communications';

import { CommunicationsInbox, type ThreadMessageOption } from './CommunicationsInbox';

export const metadata = { title: 'Communications' };
export const dynamic = 'force-dynamic';

type ConversationOption = {
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  lastMessageBody: string | null;
  lastMessageAt: string;
  lastMessageDirection: 'INBOUND' | 'OUTBOUND';
  unreadCount: number;
  channel: 'SMS' | 'EMAIL' | 'VOICE';
};

type TemplateOption = Pick<
  CommunicationTemplateRecord,
  'id' | 'name' | 'type' | 'channel' | 'body' | 'variables'
>;

function toConversationOption(
  conversation: ConversationSummary,
): ConversationOption {
  return {
    customerId: conversation.customerId,
    customerName: conversation.customerName,
    customerPhone: conversation.customerPhone,
    lastMessageBody: conversation.lastMessageBody,
    lastMessageAt: conversation.lastMessageAt.toISOString(),
    lastMessageDirection: conversation.lastMessageDirection,
    unreadCount: conversation.unreadCount,
    channel: conversation.channel,
  };
}

function toThreadMessageOption(message: CommunicationRecord): ThreadMessageOption {
  return {
    id: message.id,
    channel: message.channel,
    direction: message.direction,
    type: message.type,
    subject: message.subject,
    body: message.body,
    templateUsed: message.templateUsed,
    status: message.status,
    createdAt: message.createdAt.toISOString(),
  };
}

export default async function CommunicationsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createCommunicationRepository();
  const [conversations, templates] = await Promise.all([
    repo.listConversations(session.organizationId),
    repo.listTemplates(session.organizationId),
  ]);

  const conversationOptions = conversations.map(toConversationOption);
  const templateOptions: TemplateOption[] = templates.map((template) => ({
    id: template.id,
    name: template.name,
    type: template.type,
    channel: template.channel,
    body: template.body,
    variables: template.variables,
  }));

  // Preload the first conversation's thread on the server so the inbox renders
  // with content immediately; subsequent threads load on selection (client-side).
  const initialConversation = conversations[0] ?? null;
  const initialThread = initialConversation
    ? (
        await repo.listThreadByCustomer(
          session.organizationId,
          initialConversation.customerId,
        )
      ).map(toThreadMessageOption)
    : [];

  return (
    <AppShell
      activeItem="Communications"
      title="Communications"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <MessageSquare className="size-5 text-brand" aria-hidden="true" />
            Customer communications
          </h1>
          <p className="mt-1 text-sm text-muted">
            SMS threads, reusable templates, and automated sequences.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex min-h-8 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-dark"
        >
          <Plus className="size-4" aria-hidden="true" />
          New campaign
        </button>
      </div>

      <CommunicationsInbox
        orgSlug={session.organizationSlug}
        conversations={conversationOptions}
        templates={templateOptions}
        initialCustomerId={initialConversation?.customerId ?? null}
        initialThread={initialThread}
      />
    </AppShell>
  );
}
