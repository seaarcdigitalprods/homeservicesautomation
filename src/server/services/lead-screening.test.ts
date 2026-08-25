import { describe, expect, it, vi } from 'vitest';

import { TestAIProvider } from '@/server/providers/ai';
import { TestSmsProvider } from '@/server/providers/sms';
import { TestVoiceProvider } from '@/server/providers/voice';

import {
  appendAssistantTurn,
  appendCallerTurn,
  buildScreeningMessages,
  detectEmergencyKeywords,
  handleSmsInbound,
  handleVoiceCallStart,
  handleVoiceGatherResult,
  leadExtractionSchema,
  SCREENING_SYSTEM_PROMPT,
  type CallLogRecord,
  type LeadExtraction,
  type LeadRecord,
  type LeadScreeningRepository,
  type OrgContext,
  type OrgSettings,
  type ScreeningDeps,
} from './lead-screening';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

const ORG_ID = '00000000-0000-0000-0000-000000000001';
const INBOUND_NUMBER = '+15551234567';
const CALLER = '+15559876543';

function makeSettings(overrides: Partial<OrgSettings> = {}): OrgSettings {
  return {
    organizationId: ORG_ID,
    companyName: 'ABC Heating & Cooling',
    timezone: 'America/Chicago',
    serviceTypes: ['AC Repair', 'Heating', 'Maintenance'],
    voiceGreeting: null,
    voiceAiEnabled: true,
    emergencyKeywords: ['emergency', 'gas leak', 'flooding', 'fire'],
    onCallTechMembershipId: null,
    smsAutoReplyEnabled: false,
    smsAutoReplyMessage: null,
    fromPhone: '+15551234567',
    ...overrides,
  };
}

function makeOrg(overrides: Partial<OrgContext> = {}): OrgContext {
  return {
    organizationId: ORG_ID,
    organizationName: 'ABC Heating & Cooling',
    settings: makeSettings(overrides.settings),
    inboundNumber: INBOUND_NUMBER,
    ...overrides,
  };
}

function makeExtraction(overrides: Partial<LeadExtraction> = {}): LeadExtraction {
  return {
    customerName: null,
    serviceType: null,
    serviceDescription: null,
    urgency: 'NORMAL',
    address: null,
    zipCode: null,
    preferredTime: null,
    isEmergency: false,
    summary: 'Customer described a problem.',
    nextQuestion: 'What is the address for the service call?',
    complete: false,
    ...overrides,
  };
}

/**
 * In-memory repository that mirrors the persistence contract so the screening
 * conversation logic can be exercised without a database.
 */
class FakeRepository implements LeadScreeningRepository {
  orgByNumber = new Map<string, OrgContext>();
  leads = new Map<string, LeadRecord>();
  private openLeadByPhone = new Map<string, string>();
  callLogs: CallLogRecord[] = [];
  smsLogs: Array<{
    id: string;
    organizationId: string;
    leadId: string | null;
    twilioMessageSid: string;
    fromNumber: string;
    toNumber: string;
    direction: 'INBOUND' | 'OUTBOUND';
    body: string;
    aiHandled: boolean;
    aiAction: string | null;
  }> = [];
  serviceAreaZips = new Set<string>(['97201', '97202']);
  onCallTechPhone: string | null = '+15557654321';
  private counter = 0;

  async resolveOrgByInboundNumber(phoneNumber: string): Promise<OrgContext | null> {
    return this.orgByNumber.get(phoneNumber) ?? null;
  }

  async findOpenLeadByPhone(organizationId: string, phone: string): Promise<LeadRecord | null> {
    const id = this.openLeadByPhone.get(`${organizationId}:${phone}`);
    return id ? (this.leads.get(id) ?? null) : null;
  }

  async findLeadById(id: string): Promise<LeadRecord | null> {
    return this.leads.get(id) ?? null;
  }

  async createLead(input: Parameters<LeadScreeningRepository['createLead']>[0]): Promise<LeadRecord> {
    const id = `lead-${++this.counter}`;
    const lead: LeadRecord = {
      id,
      organizationId: input.organizationId,
      source: input.source,
      status: input.status,
      urgency: input.urgency,
      customerName: input.customerName ?? null,
      customerPhone: input.customerPhone ?? null,
      customerAddress: input.customerAddress ?? null,
      serviceType: input.serviceType ?? null,
      serviceDescription: input.serviceDescription ?? null,
      preferredTimeWindow: input.preferredTimeWindow ?? null,
      qualifyingQuestions: input.qualifyingQuestions ?? {},
      aiTranscript: input.aiTranscript ?? null,
      aiSummary: input.aiSummary ?? null,
      notes: input.notes ?? null,
    };
    this.leads.set(id, lead);
    if (lead.customerPhone) {
      this.openLeadByPhone.set(`${input.organizationId}:${lead.customerPhone}`, id);
    }
    return lead;
  }

  async updateLead(id: string, patch: Parameters<LeadScreeningRepository['updateLead']>[1]): Promise<LeadRecord> {
    const existing = this.leads.get(id);
    if (!existing) throw new Error(`lead ${id} not found`);
    const updated: LeadRecord = { ...existing, ...patch } as LeadRecord;
    this.leads.set(id, updated);
    return updated;
  }

  async createCallLog(input: Parameters<LeadScreeningRepository['createCallLog']>[0]) {
    const log = {
      id: `call-${++this.counter}`,
      organizationId: input.organizationId,
      leadId: input.leadId,
      twilioCallSid: input.twilioCallSid,
      callerNumber: input.callerNumber,
      direction: input.direction,
      aiHandled: input.aiHandled,
      aiAction: input.aiAction ?? null,
      outcome: input.outcome ?? null,
    };
    this.callLogs.push(log);
    return log;
  }

  async updateCallLog() {
    return this.callLogs[this.callLogs.length - 1];
  }

  async createSmsLog(input: Parameters<LeadScreeningRepository['createSmsLog']>[0]) {
    const log = {
      id: `sms-${++this.counter}`,
      organizationId: input.organizationId,
      leadId: input.leadId,
      twilioMessageSid: input.twilioMessageSid,
      fromNumber: input.fromNumber,
      toNumber: input.toNumber,
      direction: input.direction,
      body: input.body,
      aiHandled: input.aiHandled,
      aiAction: input.aiAction ?? null,
    };
    this.smsLogs.push(log);
    return log;
  }

  async isZipInServiceArea(_organizationId: string, zipCode: string): Promise<boolean> {
    return this.serviceAreaZips.has(zipCode);
  }

  async getOnCallTechPhone(_organizationId: string): Promise<string | null> {
    return this.onCallTechPhone;
  }
}

function makeDeps(repo: FakeRepository, settings: OrgSettings): {
  deps: ScreeningDeps;
  ai: TestAIProvider;
  voice: TestVoiceProvider;
  sms: TestSmsProvider;
} {
  const ai = new TestAIProvider();
  const voice = new TestVoiceProvider();
  const sms = new TestSmsProvider();
  const deps: ScreeningDeps = {
    ai,
    voice,
    sms,
    repo,
    webhookBaseUrl: 'https://example.test/api/webhooks/twilio',
  };
  repo.orgByNumber.set(INBOUND_NUMBER, makeOrg({ settings }));
  return { deps, ai, voice, sms };
}

/** Register a canned AI extraction for the exact prompt the service will send. */
function registerExtraction(
  ai: TestAIProvider,
  settings: OrgSettings,
  transcript: string,
  extraction: LeadExtraction,
): void {
  const key = buildScreeningMessages(SCREENING_SYSTEM_PROMPT, transcript, settings)
    .map((message) => message.content)
    .join('|');
  ai.setResponse(key, { content: JSON.stringify(extraction) });
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

describe('lead screening helpers', () => {
  it('appends caller and assistant turns to the transcript', () => {
    let transcript = '';
    transcript = appendCallerTurn(transcript, 'My AC stopped');
    expect(transcript).toBe('CALLER: My AC stopped');
    transcript = appendAssistantTurn(transcript, 'What is your address?');
    expect(transcript).toBe('CALLER: My AC stopped\nAI: What is your address?');
    transcript = appendCallerTurn(transcript, '   ');
    expect(transcript).toBe('CALLER: My AC stopped\nAI: What is your address?');
  });

  it('detects emergency keywords case-insensitively', () => {
    expect(detectEmergencyKeywords('I smell GAS LEAK near the furnace', ['gas leak'])).toBe(true);
    expect(detectEmergencyKeywords('just a routine tune up', ['gas leak', 'fire'])).toBe(false);
    expect(detectEmergencyKeywords('anything', [])).toBe(false);
  });

  it('parses a valid extraction through the schema', () => {
    const parsed = leadExtractionSchema.parse({
      customerName: 'Diane',
      serviceType: 'AC Repair',
      serviceDescription: 'No cooling',
      urgency: 'HIGH',
      address: '2215 Vista Ridge Dr',
      zipCode: '97201',
      preferredTime: 'today ASAP',
      isEmergency: false,
      summary: 'AC out during heat wave.',
      nextQuestion: null,
      complete: true,
    });
    expect(parsed.complete).toBe(true);
    expect(parsed.urgency).toBe('HIGH');
  });
});

// ---------------------------------------------------------------------------
// Voice: call start
// ---------------------------------------------------------------------------

describe('handleVoiceCallStart', () => {
  it('creates a qualifying lead + call log and returns a greeting gather', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, voice } = makeDeps(repo, settings);

    const result = await handleVoiceCallStart(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
    });

    expect(result.action).toBe('GATHER');
    expect(result.leadId).not.toBeNull();
    const lead = repo.leads.get(result.leadId!);
    expect(lead?.source).toBe('VOICE_CALL');
    expect(lead?.status).toBe('QUALIFYING');
    expect(lead?.customerPhone).toBe(CALLER);
    expect(repo.callLogs).toHaveLength(1);
    expect(repo.callLogs[0]?.aiHandled).toBe(true);
    expect(repo.callLogs[0]?.aiAction).toBe('GREETING');
    expect(result.twiml).toContain('<Gather');
    expect(result.twiml).toContain('Thanks for calling');
    expect(result.twiml).toContain('ABC Heating');
    expect(result.twiml).toContain('Cooling');
    // The test voice provider records gather params (including the action URL)
    // rather than emitting the `action=` attribute in TwiML, so assert the
    // service wired up the callback URL with the lead id + step here.
    expect(voice.gathers).toHaveLength(1);
    expect(voice.gathers[0]?.actionUrl).toContain('leadId=');
    expect(voice.gathers[0]?.actionUrl).toContain('step=1');
  });

  it('uses the configured voice greeting when present', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings({ voiceGreeting: "Hello, you've reached Northside Plumbing." });
    const { deps } = makeDeps(repo, settings);

    const result = await handleVoiceCallStart(deps, { callSid: 'CA1', from: CALLER, to: INBOUND_NUMBER });

    expect(result.twiml).toContain('Northside Plumbing');
  });

  it('returns UNCONFIGURED with no lead for an unknown inbound number', async () => {
    const repo = new FakeRepository();
    const { deps } = makeDeps(repo, makeSettings());

    const result = await handleVoiceCallStart(deps, { callSid: 'CA1', from: CALLER, to: '+19999999999' });

    expect(result.action).toBe('UNCONFIGURED');
    expect(result.leadId).toBeNull();
    expect(repo.leads.size).toBe(0);
  });

  it('falls back to a voicemail greeting when voice AI is disabled', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings({ voiceAiEnabled: false });
    const { deps } = makeDeps(repo, settings);

    const result = await handleVoiceCallStart(deps, { callSid: 'CA1', from: CALLER, to: INBOUND_NUMBER });

    expect(result.action).toBe('FALLBACK');
    expect(result.twiml).toContain('leave a message');
    expect(repo.callLogs[0]?.aiHandled).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Voice: gather result
// ---------------------------------------------------------------------------

describe('handleVoiceGatherResult', () => {
  async function startCall(deps: ScreeningDeps) {
    const start = await handleVoiceCallStart(deps, { callSid: 'CA123', from: CALLER, to: INBOUND_NUMBER });
    return start.leadId!;
  }

  it('asks the AI-proposed next question while still gathering', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);
    const leadId = await startCall(deps);

    const speech = 'My AC stopped and it is really hot.';
    const transcript = appendCallerTurn('', speech);
    registerExtraction(ai, settings, transcript, makeExtraction({
      serviceType: 'AC Repair',
      urgency: 'HIGH',
      complete: false,
      nextQuestion: 'What is your address so we can send a technician?',
      summary: 'AC out, hot inside.',
    }));

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 1,
      speechResult: speech,
    });

    expect(result.action).toBe('GATHER');
    expect(result.twiml).toContain('<Gather');
    expect(result.twiml).toContain('What is your address so we can send a technician?');
    const lead = repo.leads.get(leadId);
    expect(lead?.serviceType).toBe('AC Repair');
    expect(lead?.urgency).toBe('HIGH');
    expect(lead?.aiTranscript).toContain('AI: What is your address so we can send a technician?');
  });

  it('short-circuits to emergency and alerts the on-call tech via SMS', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai, sms } = makeDeps(repo, settings);
    const leadId = await startCall(deps);

    const speech = 'I smell gas near the furnace, please hurry.';
    const transcript = appendCallerTurn('', speech);
    registerExtraction(ai, settings, transcript, makeExtraction({
      isEmergency: true,
      urgency: 'EMERGENCY',
      serviceType: 'Heating',
      summary: 'Possible gas leak near furnace.',
    }));

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 1,
      speechResult: speech,
    });

    expect(result.action).toBe('EMERGENCY');
    expect(result.twiml).toContain('dispatching help');
    const lead = repo.leads.get(leadId);
    expect(lead?.urgency).toBe('EMERGENCY');
    expect(lead?.notes).toContain('EMERGENCY');
    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0]?.to).toBe('+15557654321');
    expect(sms.sent[0]?.body).toContain('EMERGENCY');
  });

  it('treats an emergency keyword as urgent even when the AI does not', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai, sms } = makeDeps(repo, settings);
    const leadId = await startCall(deps);

    const speech = 'There is a gas leak in my basement.';
    const transcript = appendCallerTurn('', speech);
    registerExtraction(ai, settings, transcript, makeExtraction({
      isEmergency: false,
      urgency: 'NORMAL',
      summary: 'Customer reports an odor.',
    }));

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 1,
      speechResult: speech,
    });

    expect(result.action).toBe('EMERGENCY');
    expect(sms.sent).toHaveLength(1);
  });

  it('politely declines when the address is outside the service area', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);
    const leadId = await startCall(deps);

    const speech = 'I am at 500 Far Away Ln, zip 99999.';
    const transcript = appendCallerTurn('', speech);
    registerExtraction(ai, settings, transcript, makeExtraction({
      address: '500 Far Away Ln',
      zipCode: '99999',
      serviceType: 'AC Repair',
      complete: false,
      summary: 'Out of area.',
    }));

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 1,
      speechResult: speech,
    });

    expect(result.action).toBe('OUT_OF_AREA');
    expect(result.twiml).toContain('outside our service area');
    expect(repo.leads.get(leadId)?.status).toBe('LOST');
  });

  it('offers appointment slots once the lead is complete and in-area', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);
    const leadId = await startCall(deps);

    const speech = 'AC repair at 2215 Vista Ridge Dr, zip 97201, today if possible.';
    const transcript = appendCallerTurn('', speech);
    registerExtraction(ai, settings, transcript, makeExtraction({
      serviceType: 'AC Repair',
      address: '2215 Vista Ridge Dr',
      zipCode: '97201',
      preferredTime: 'today',
      urgency: 'HIGH',
      complete: true,
      nextQuestion: null,
      summary: 'AC repair, in area, wants today.',
    }));

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 1,
      speechResult: speech,
    });

    expect(result.action).toBe('OFFER_SLOTS');
    expect(result.twiml).toContain('<Gather');
    expect(result.twiml).toContain('openings today');
    const lead = repo.leads.get(leadId);
    expect(lead?.qualifyingQuestions.phase).toBe('OFFERING_SLOTS');
  });

  it('qualifies the lead when the caller confirms a slot', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);
    const leadId = await startCall(deps);
    // Advance the lead into the slot-offer phase manually.
    await repo.updateLead(leadId, {
      qualifyingQuestions: { phase: 'OFFERING_SLOTS', step: 2, turns: [] },
      aiTranscript: 'CALLER: need AC repair\nAI: We have openings today between 1 and 3 PM.',
    });

    const speech = 'Yes, today between 1 and 3 works.';
    const transcript = appendCallerTurn('CALLER: need AC repair\nAI: We have openings today between 1 and 3 PM.', speech);
    registerExtraction(ai, settings, transcript, makeExtraction({
      serviceType: 'AC Repair',
      preferredTime: 'today 1-3pm',
      complete: true,
      nextQuestion: null,
      summary: 'Confirmed today 1-3pm.',
    }));

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 2,
      speechResult: speech,
    });

    expect(result.action).toBe('QUALIFIED');
    expect(result.twiml).toContain('will call you shortly to confirm');
    expect(repo.leads.get(leadId)?.status).toBe('QUALIFIED');
  });

  it('falls back to manual review when the AI extraction fails', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);
    const leadId = await startCall(deps);

    // No canned response registered -> TestAIProvider returns '{}' -> schema parse throws.
    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 1,
      speechResult: 'garbled unclear audio',
    });

    expect(result.action).toBe('FALLBACK');
    expect(result.twiml).toContain('Please hold');
    expect(repo.leads.get(leadId)?.notes).toContain('manual review');
  });

  it('re-prompts without calling the AI on an empty speech result', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);
    const leadId = await startCall(deps);
    const setResponse = vi.spyOn(ai, 'setResponse');

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId,
      step: 1,
      speechResult: '',
    });

    expect(result.action).toBe('GATHER');
    expect(result.twiml).toContain('catch that');
    expect(setResponse).not.toHaveBeenCalled();
  });

  it('returns a fallback when the lead cannot be found', async () => {
    const repo = new FakeRepository();
    const { deps } = makeDeps(repo, makeSettings());

    const result = await handleVoiceGatherResult(deps, {
      callSid: 'CA123',
      from: CALLER,
      to: INBOUND_NUMBER,
      leadId: 'lead-missing',
      step: 1,
      speechResult: 'hello',
    });

    expect(result.action).toBe('FALLBACK');
  });
});

// ---------------------------------------------------------------------------
// SMS: inbound message
// ---------------------------------------------------------------------------

describe('handleSmsInbound', () => {
  it('returns an empty response for an unconfigured number', async () => {
    const repo = new FakeRepository();
    const { deps } = makeDeps(repo, makeSettings());

    const result = await handleSmsInbound(deps, {
      messageSid: 'SM123',
      from: CALLER,
      to: '+19999999999',
      body: 'Hi',
    });

    expect(result.action).toBe('UNCONFIGURED');
    expect(result.leadId).toBeNull();
    expect(result.twiml).toBe('<Response/>');
  });

  it('creates an SMS lead and replies with the next screening question', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);

    const body = 'My boiler is making a loud noise.';
    const transcript = appendCallerTurn('', body);
    registerExtraction(ai, settings, transcript, makeExtraction({
      serviceType: 'Heating',
      complete: false,
      nextQuestion: 'What is your address?',
      summary: 'Noisy boiler.',
    }));

    const result = await handleSmsInbound(deps, { messageSid: 'SM1', from: CALLER, to: INBOUND_NUMBER, body });

    expect(result.action).toBe('SCREENING');
    expect(result.leadId).not.toBeNull();
    const lead = repo.leads.get(result.leadId!);
    expect(lead?.source).toBe('SMS');
    expect(lead?.status).toBe('QUALIFYING');
    expect(result.twiml).toContain('<Message>');
    expect(result.twiml).toContain('What is your address?');
    expect(repo.smsLogs).toHaveLength(1);
    expect(repo.smsLogs[0]?.direction).toBe('INBOUND');
  });

  it('qualifies the lead and uses the configured auto-reply message', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings({
      smsAutoReplyEnabled: true,
      smsAutoReplyMessage: 'Thanks! A dispatcher will text you to confirm shortly.',
    });
    const { deps, ai } = makeDeps(repo, settings);

    const body = 'AC repair at 2215 Vista Ridge Dr, zip 97201, tomorrow morning works.';
    const transcript = appendCallerTurn('', body);
    registerExtraction(ai, settings, transcript, makeExtraction({
      serviceType: 'AC Repair',
      address: '2215 Vista Ridge Dr',
      zipCode: '97201',
      preferredTime: 'tomorrow morning',
      complete: true,
      nextQuestion: null,
      summary: 'Complete lead, in area.',
    }));

    const result = await handleSmsInbound(deps, { messageSid: 'SM1', from: CALLER, to: INBOUND_NUMBER, body });

    expect(result.action).toBe('AUTO_REPLY');
    expect(result.twiml).toContain('Thanks! A dispatcher will text you to confirm shortly.');
    expect(repo.leads.get(result.leadId!)?.status).toBe('QUALIFIED');
  });

  it('qualifies the lead with a default confirmation when no auto-reply is configured', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings({ smsAutoReplyEnabled: false });
    const { deps, ai } = makeDeps(repo, settings);

    const body = 'Need duct cleaning, zip 97202, next week is fine.';
    const transcript = appendCallerTurn('', body);
    registerExtraction(ai, settings, transcript, makeExtraction({
      serviceType: 'Maintenance',
      zipCode: '97202',
      preferredTime: 'next week',
      complete: true,
      nextQuestion: null,
      summary: 'Complete.',
    }));

    const result = await handleSmsInbound(deps, { messageSid: 'SM1', from: CALLER, to: INBOUND_NUMBER, body });

    expect(result.action).toBe('QUALIFIED');
    expect(result.twiml).toContain('will text you shortly to confirm');
    expect(repo.leads.get(result.leadId!)?.status).toBe('QUALIFIED');
  });

  it('alerts the on-call tech for an emergency text', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai, sms } = makeDeps(repo, settings);

    const body = 'There is flooding from my water heater, help!';
    const transcript = appendCallerTurn('', body);
    registerExtraction(ai, settings, transcript, makeExtraction({
      isEmergency: true,
      urgency: 'EMERGENCY',
      summary: 'Water heater flooding.',
    }));

    const result = await handleSmsInbound(deps, { messageSid: 'SM1', from: CALLER, to: INBOUND_NUMBER, body });

    expect(result.action).toBe('EMERGENCY');
    expect(result.twiml).toContain('flagged this as urgent');
    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0]?.to).toBe('+15557654321');
  });

  it('declines an out-of-area text and marks the lead lost', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);

    const body = 'I need help at zip 99999.';
    const transcript = appendCallerTurn('', body);
    registerExtraction(ai, settings, transcript, makeExtraction({
      zipCode: '99999',
      complete: false,
      summary: 'Out of area.',
    }));

    const result = await handleSmsInbound(deps, { messageSid: 'SM1', from: CALLER, to: INBOUND_NUMBER, body });

    expect(result.action).toBe('OUT_OF_AREA');
    expect(result.twiml).toContain('outside our service area');
    expect(repo.leads.get(result.leadId!)?.status).toBe('LOST');
  });

  it('falls back to manual review on AI failure and still replies', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps } = makeDeps(repo, settings);

    const result = await handleSmsInbound(deps, {
      messageSid: 'SM1',
      from: CALLER,
      to: INBOUND_NUMBER,
      body: 'something unintelligible',
    });

    expect(result.action).toBe('FALLBACK');
    expect(result.twiml).toContain('<Message>');
    expect(repo.leads.get(result.leadId!)?.notes).toContain('manual review');
  });

  it('resumes an existing open lead by phone instead of creating a new one', async () => {
    const repo = new FakeRepository();
    const settings = makeSettings();
    const { deps, ai } = makeDeps(repo, settings);

    const firstBody = 'My furnace is out.';
    registerExtraction(ai, settings, appendCallerTurn('', firstBody), makeExtraction({
      serviceType: 'Heating',
      complete: false,
      nextQuestion: 'What is your address?',
      summary: 'Furnace out.',
    }));
    const first = await handleSmsInbound(deps, { messageSid: 'SM1', from: CALLER, to: INBOUND_NUMBER, body: firstBody });
    const firstLeadId = first.leadId;

    const secondBody = '123 Main St, zip 97201, today please.';
    const priorTranscript = repo.leads.get(firstLeadId!)!.aiTranscript ?? '';
    registerExtraction(ai, settings, appendCallerTurn(priorTranscript, secondBody), makeExtraction({
      serviceType: 'Heating',
      address: '123 Main St',
      zipCode: '97201',
      preferredTime: 'today',
      complete: true,
      nextQuestion: null,
      summary: 'Complete.',
    }));
    const second = await handleSmsInbound(deps, { messageSid: 'SM2', from: CALLER, to: INBOUND_NUMBER, body: secondBody });

    expect(second.leadId).toBe(firstLeadId);
    expect(repo.leads.size).toBe(1);
    expect(repo.leads.get(firstLeadId!)?.status).toBe('QUALIFIED');
  });
});
