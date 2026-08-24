type DemoMessage = Readonly<{
  to: string;
  subject: string;
  actionUrl: string;
  actionLabel: string;
  createdAt: Date;
}>;

type DemoMailbox = typeof globalThis & { homeservicesDemoMailbox?: DemoMessage[] };
const mailbox = globalThis as DemoMailbox;

function messages(): DemoMessage[] {
  mailbox.homeservicesDemoMailbox ??= [];
  return mailbox.homeservicesDemoMailbox;
}

/** Local/demo-only substitute for email delivery. Never enable this in production. */
export function deliverDemoResetMessage(message: DemoMessage): void {
  if (process.env.DEMO_MODE === 'true') messages().unshift(message);
}

export function getDemoMessages(): readonly DemoMessage[] {
  return process.env.DEMO_MODE === 'true' ? messages() : [];
}
