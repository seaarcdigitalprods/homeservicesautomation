'use client';

import { Bot, Check, MessageSquare, Search, Send } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';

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

type TemplateOption = {
  id: string;
  name: string;
  type: string;
  channel: 'SMS' | 'EMAIL' | 'VOICE';
  body: string;
  variables: string[];
};

type ThreadMessage = {
  id: string;
  channel: 'SMS' | 'EMAIL' | 'VOICE';
  direction: 'INBOUND' | 'OUTBOUND';
  type: string;
  subject: string | null;
  body: string | null;
  templateUsed: string | null;
  status: string;
  createdAt: string;
};

export type ThreadMessageOption = ThreadMessage;

type CommunicationsInboxProps = {
  orgSlug: string;
  conversations: readonly ConversationOption[];
  templates: readonly TemplateOption[];
  initialCustomerId: string | null;
  initialThread: readonly ThreadMessage[];
};

const TEMPLATE_VAR_REGEX = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g;

/** Substitute known variables (customerName) and collapse the rest to empty. */
function fillTemplate(body: string, customerName: string | null): string {
  return body.replace(TEMPLATE_VAR_REGEX, (_match, name: string) => {
    if (name === 'customerName' && customerName) return customerName;
    return '';
  });
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

function formatRelative(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return formatTime(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yest.';
  return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date);
}

function formatDaySeparator(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const label =
    date.toDateString() === today.toDateString()
      ? 'Today'
      : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
  return label;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function isAutomated(type: string): boolean {
  return type !== 'MANUAL';
}

export function CommunicationsInbox({
  orgSlug,
  conversations,
  templates,
  initialCustomerId,
  initialThread,
}: CommunicationsInboxProps) {
  const [selectedId, setSelectedId] = useState<string | null>(initialCustomerId);
  const [search, setSearch] = useState('');
  const [thread, setThread] = useState<ThreadMessage[]>([...initialThread]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const selected = useMemo(
    () => conversations.find((c) => c.customerId === selectedId) ?? null,
    [conversations, selectedId],
  );

  const filteredConversations = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (query.length === 0) return conversations;
    return conversations.filter(
      (c) =>
        c.customerName.toLowerCase().includes(query) ||
        (c.customerPhone ?? '').includes(query),
    );
  }, [conversations, search]);

  const loadThread = useCallback(
    async (customerId: string) => {
      setLoadingThread(true);
      try {
        const response = await fetch(
          `/api/orgs/${encodeURIComponent(orgSlug)}/communications?thread=${encodeURIComponent(customerId)}`,
          { cache: 'no-store' },
        );
        const data = (await response.json()) as { ok: boolean; messages?: ThreadMessage[] };
        setThread(data.ok && data.messages ? data.messages : []);
      } catch {
        setThread([]);
      } finally {
        setLoadingThread(false);
      }
    },
    [orgSlug],
  );

  function selectConversation(customerId: string) {
    setSelectedId(customerId);
    void loadThread(customerId);
  }

  async function handleSend(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || composer.trim().length === 0) return;
    setSending(true);
    setSendError(null);
    const body = composer.trim();
    try {
      const response = await fetch(`/api/orgs/${encodeURIComponent(orgSlug)}/communications`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          customerId: selected.customerId,
          channel: selected.channel === 'EMAIL' ? 'EMAIL' : 'SMS',
          body,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        communication?: ThreadMessage;
      };
      if (!data.ok || !data.communication) {
        setSendError(data.error ?? 'Failed to send message.');
        return;
      }
      setThread((previous) => [...previous, data.communication as ThreadMessage]);
      setComposer('');
    } catch {
      setSendError('Failed to send message.');
    } finally {
      setSending(false);
    }
  }

  function handleTemplateClick(template: TemplateOption) {
    if (!selected) return;
    setComposer(fillTemplate(template.body, selected.customerName));
    setSendError(null);
  }

  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-[300px_1fr] xl:grid-cols-[300px_1fr_320px]">
      {/* Conversation list */}
      <Card className="flex max-h-[calc(100vh-220px)] flex-col overflow-hidden">
        <div className="border-b p-3 pb-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search conversations"
              aria-label="Search conversations"
              className="min-h-[34px] w-full rounded-lg border bg-background pl-8 pr-3 text-sm text-foreground placeholder:text-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            />
          </div>
        </div>
        <div className="flex flex-col overflow-y-auto">
          {filteredConversations.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted">
              {conversations.length === 0
                ? 'No conversations yet.'
                : 'No conversations match your search.'}
            </p>
          ) : (
            filteredConversations.map((conversation) => {
              const active = conversation.customerId === selectedId;
              return (
                <button
                  key={conversation.customerId}
                  type="button"
                  onClick={() => selectConversation(conversation.customerId)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'flex items-start gap-2.5 border-t px-4 py-3 text-left transition-colors',
                    active ? 'bg-brand-soft' : 'hover:bg-background',
                  )}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand-dark">
                    {initials(conversation.customerName)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-foreground">
                        {conversation.customerName}
                      </span>
                      <span className="shrink-0 text-[11px] text-faint">
                        {formatRelative(conversation.lastMessageAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {conversation.lastMessageBody ?? '—'}
                    </span>
                  </span>
                  {conversation.unreadCount > 0 ? (
                    <span
                      className="mt-1.5 size-2 shrink-0 rounded-full bg-brand"
                      aria-label={`${conversation.unreadCount} unread`}
                    />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </Card>

      {/* Thread view */}
      <Card className="flex max-h-[calc(100vh-220px)] flex-col overflow-hidden">
        {selected ? (
          <>
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand-dark">
                {initials(selected.customerName)}
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-foreground">{selected.customerName}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {selected.customerPhone ?? 'No phone on file'}
                </p>
              </div>
              <span className="ml-auto">
                <Badge variant="neutral">{selected.channel}</Badge>
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-3.5 overflow-y-auto p-4">
              {loadingThread ? (
                <p className="py-8 text-center text-sm text-muted">Loading thread…</p>
              ) : thread.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">
                  No messages yet. Send the first one below.
                </p>
              ) : (
                thread.map((message, index) => {
                  const outbound = message.direction === 'OUTBOUND';
                  const showDaySeparator =
                    index === 0 ||
                    new Date(thread[index - 1].createdAt).toDateString() !==
                      new Date(message.createdAt).toDateString();
                  return (
                    <div key={message.id}>
                      {showDaySeparator ? (
                        <div className="my-1 text-center text-[10px] font-bold uppercase tracking-wide text-faint">
                          {formatDaySeparator(message.createdAt)}
                        </div>
                      ) : null}
                      <div
                        className={cn(
                          'flex flex-col',
                          outbound ? 'items-end self-end' : 'items-start self-start',
                        )}
                        style={{ maxWidth: '78%' }}
                      >
                        <div
                          className={cn(
                            'rounded-xl px-3 py-2 text-[13px] leading-relaxed',
                            outbound
                              ? isAutomated(message.type)
                                ? 'border border-brand-soft bg-brand-soft text-foreground'
                                : 'bg-brand text-white'
                              : 'border bg-background text-foreground',
                          )}
                        >
                          {message.subject ? (
                            <p className="mb-1 font-semibold">{message.subject}</p>
                          ) : null}
                          {message.body ?? ''}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-faint">
                          {outbound ? (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                                isAutomated(message.type)
                                  ? 'bg-brand-soft text-brand-dark'
                                  : 'bg-success-soft text-success',
                              )}
                            >
                              {isAutomated(message.type) ? (
                                <>
                                  <Bot className="size-2.5" aria-hidden="true" />
                                  Automated
                                </>
                              ) : (
                                <>
                                  <Check className="size-2.5" aria-hidden="true" />
                                  Staff
                                </>
                              )}
                            </span>
                          ) : (
                            <span className="font-semibold uppercase tracking-wide">Inbound</span>
                          )}
                          {formatTime(message.createdAt)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="flex items-center gap-2 border-t p-3">
              <input
                type="text"
                value={composer}
                onChange={(event) => setComposer(event.target.value)}
                placeholder="Type a message…"
                aria-label="Message"
                disabled={sending}
                className="min-h-[38px] flex-1 rounded-lg border bg-background px-3 text-sm text-foreground placeholder:text-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
              />
              <Button type="submit" variant="primary" disabled={sending || composer.trim().length === 0}>
                <Send className="size-4" aria-hidden="true" />
                Send
              </Button>
            </form>
            {sendError ? (
              <p className="px-3 pb-2 text-xs text-danger" role="alert">
                {sendError}
              </p>
            ) : null}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <span className="mb-3 grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
              <MessageSquare className="size-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold text-foreground">Select a conversation</p>
            <p className="mt-1 text-sm text-muted">
              Choose a customer on the left to view their message thread.
            </p>
          </div>
        )}
      </Card>

      {/* Templates quick-send */}
      <Card className="hidden max-h-[calc(100vh-220px)] flex-col overflow-hidden xl:flex">
        <div className="border-b p-4 pb-0">
          <h2 className="text-sm font-bold text-foreground">Templates</h2>
          <p className="mt-1 text-xs text-muted">Tap to insert into the composer</p>
        </div>
        <div className="flex flex-col gap-1.5 overflow-y-auto p-3">
          {templates.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-muted">
              No templates configured yet.
            </p>
          ) : (
            templates.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => handleTemplateClick(template)}
                disabled={!selected}
                className="flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition-colors hover:border-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-md bg-brand-soft text-brand-dark">
                  <MessageSquare className="size-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-foreground">
                    {template.name}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-faint">
                    {template.channel}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
