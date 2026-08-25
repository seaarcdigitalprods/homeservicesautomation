import { z } from 'zod';

import type { AIProvider } from '@/server/providers/ai';
import type { SmsProvider } from '@/server/providers/sms';
import type { VoiceProvider } from '@/server/providers/voice';

import type {
  CommunicationDirection,
  LeadSource,
  LeadStatus,
  Urgency,
} from '@/generated/prisma/enums';

export type { CommunicationDirection, LeadSource, LeadStatus, Urgency } from '@/generated/prisma/enums';

// ---------------------------------------------------------------------------
// Persistence boundary
// ---------------------------------------------------------------------------

/**
 * Organization context resolved for an inbound call or SMS. The screening
 * service reads everything it needs to triage a lead from this snapshot so it
 * never touches the database directly.
 */
export type OrgSettings = {
  organizationId: string;
  companyName: string;
  timezone: string;
  serviceTypes: string[];
  voiceGreeting: string | null;
  voiceAiEnabled: boolean;
  emergencyKeywords: string[];
  onCallTechMembershipId: string | null;
  smsAutoReplyEnabled: boolean;
  smsAutoReplyMessage: string | null;
  fromPhone: string | null;
};

export type OrgContext = {
  organizationId: string;
  organizationName: string;
  settings: OrgSettings;
  /** The Twilio number that received the inbound message/call. */
  inboundNumber: string;
};

export type LeadRecord = {
  id: string;
  organizationId: string;
  source: LeadSource;
  status: LeadStatus;
  urgency: Urgency;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  serviceType: string | null;
  serviceDescription: string | null;
  preferredTimeWindow: string | null;
  qualifyingQuestions: Record<string, unknown>;
  aiTranscript: string | null;
  aiSummary: string | null;
  notes: string | null;
};

export type CallLogRecord = {
  id: string;
  organizationId: string;
  leadId: string;
  twilioCallSid: string;
  callerNumber: string;
  direction: CommunicationDirection;
  aiHandled: boolean;
  aiAction: string | null;
  outcome: string | null;
};

export type SmsLogRecord = {
  id: string;
  organizationId: string;
  leadId: string | null;
  twilioMessageSid: string;
  fromNumber: string;
  toNumber: string;
  direction: CommunicationDirection;
  body: string;
  aiHandled: boolean;
  aiAction: string | null;
};

export type CreateLeadInput = {
  organizationId: string;
  source: LeadSource;
  status: LeadStatus;
  urgency: Urgency;
  customerPhone: string | null;
  customerName?: string | null;
  customerAddress?: string | null;
  serviceType?: string | null;
  serviceDescription?: string | null;
  preferredTimeWindow?: string | null;
  qualifyingQuestions?: Record<string, unknown>;
  aiTranscript?: string | null;
  aiSummary?: string | null;
  notes?: string | null;
};

export type UpdateLeadPatch = Partial<{
  status: LeadStatus;
  urgency: Urgency;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  serviceType: string | null;
  serviceDescription: string | null;
  preferredTimeWindow: string | null;
  qualifyingQuestions: Record<string, unknown>;
  aiTranscript: string | null;
  aiSummary: string | null;
  notes: string | null;
}>;

export type CreateCallLogInput = {
  organizationId: string;
  leadId: string;
  twilioCallSid: string;
  callerNumber: string;
  direction: CommunicationDirection;
  aiHandled: boolean;
  aiAction?: string | null;
  outcome?: string | null;
};

export type CreateSmsLogInput = {
  organizationId: string;
  leadId: string | null;
  twilioMessageSid: string;
  fromNumber: string;
  toNumber: string;
  direction: CommunicationDirection;
  body: string;
  aiHandled: boolean;
  aiAction?: string | null;
};

/**
 * Repository contract for lead screening. The screening service depends on
 * this interface (not on Prisma) so the conversation logic is fully unit
 * testable with an in-memory fake and decoupled from row-level security.
 *
 * The production implementation lives in `src/server/db/lead-ingestion.ts` and
 * is the only place permitted to open tenant transactions for webhook-driven
 * ingestion.
 */
export interface LeadScreeningRepository {
  resolveOrgByInboundNumber(phoneNumber: string): Promise<OrgContext | null>;
  findOpenLeadByPhone(organizationId: string, phone: string): Promise<LeadRecord | null>;
  findLeadById(id: string): Promise<LeadRecord | null>;
  createLead(input: CreateLeadInput): Promise<LeadRecord>;
  updateLead(id: string, patch: UpdateLeadPatch): Promise<LeadRecord>;
  createCallLog(input: CreateCallLogInput): Promise<CallLogRecord>;
  updateCallLog(
    id: string,
    patch: Partial<{
      aiHandled: boolean;
      aiAction: string | null;
      outcome: string | null;
      durationSeconds: number | null;
      transcript: string | null;
    }>,
  ): Promise<CallLogRecord>;
  createSmsLog(input: CreateSmsLogInput): Promise<SmsLogRecord>;
  isZipInServiceArea(organizationId: string, zipCode: string): Promise<boolean>;
  getOnCallTechPhone(organizationId: string): Promise<string | null>;
}

// ---------------------------------------------------------------------------
// AI extraction schema
// ---------------------------------------------------------------------------

/**
 * Structured extraction schema passed to `AIProvider.completeWithSchema`. The
 * model extracts every qualifying field it can hear/read from the latest
 * utterance, flags emergencies, writes a short summary, and either declares
 * the lead `complete` or proposes the `nextQuestion` to ask.
 */
export const leadExtractionSchema = z.object({
  customerName: z.string().nullable(),
  serviceType: z.string().nullable(),
  serviceDescription: z.string().nullable(),
  urgency: z.enum(['LOW', 'NORMAL', 'HIGH', 'EMERGENCY']).nullable(),
  address: z.string().nullable(),
  zipCode: z.string().nullable(),
  preferredTime: z.string().nullable(),
  isEmergency: z.boolean(),
  summary: z.string(),
  nextQuestion: z.string().nullable(),
  complete: z.boolean(),
});

export type LeadExtraction = z.infer<typeof leadExtractionSchema>;

// ---------------------------------------------------------------------------
// Conversation transcript helpers
// ---------------------------------------------------------------------------

export type ConversationPhase = 'GATHERING' | 'OFFERING_SLOTS';

/** Append a caller utterance to the running transcript string. */
export function appendCallerTurn(transcript: string, utterance: string): string {
  const trimmed = utterance.trim();
  if (trimmed.length === 0) return transcript;
  return transcript.length === 0 ? `CALLER: ${trimmed}` : `${transcript}\nCALLER: ${trimmed}`;
}

/** Append an assistant utterance to the running transcript string. */
export function appendAssistantTurn(transcript: string, utterance: string): string {
  const trimmed = utterance.trim();
  if (trimmed.length === 0) return transcript;
  return transcript.length === 0 ? `AI: ${trimmed}` : `${transcript}\nAI: ${trimmed}`;
}

/** Case-insensitive keyword match used as an emergency safety net alongside AI. */
export function detectEmergencyKeywords(transcript: string, keywords: string[]): boolean {
  if (keywords.length === 0) return false;
  const lower = transcript.toLowerCase();
  return keywords.some((keyword) => keyword.trim().length > 0 && lower.includes(keyword.trim().toLowerCase()));
}

/**
 * Build the chat messages sent to the AI provider. Exported so tests can
 * compute the exact prompt key the {@link TestAIProvider} is keyed by.
 */
export function buildScreeningMessages(
  systemPrompt: string,
  transcript: string,
  settings: OrgSettings,
): Array<{ role: 'system' | 'user'; content: string }> {
  const serviceTypesHint =
    settings.serviceTypes.length > 0
      ? `Known service types for this company: ${settings.serviceTypes.join(', ')}.`
      : 'No fixed service type list is configured.';
  const userContent = [
    'Extract the qualifying details from the customer conversation so far.',
    serviceTypesHint,
    'Capture anything the customer has stated; leave a field null if it has not come up yet.',
    'Set complete=true only once service type, urgency, address, and preferred time are all known.',
    'Otherwise set complete=false and provide a concise nextQuestion to gather the missing detail.',
    'Conversation so far:',
    transcript || '(empty — this is the opening turn)',
  ].join('\n');
  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userContent },
  ];
}

// ---------------------------------------------------------------------------
// Screening service
// ---------------------------------------------------------------------------

export type ScreeningDeps = {
  ai: AIProvider;
  voice: VoiceProvider;
  sms: SmsProvider;
  repo: LeadScreeningRepository;
  /** Base URL for Twilio webhook callbacks, e.g. `https://host/api/webhooks/twilio`. */
  webhookBaseUrl: string;
};

export const SCREENING_SYSTEM_PROMPT = [
  'You are the automated receptionist for a home services company.',
  'Your job is to qualify inbound leads by extracting structured details from what the customer says.',
  'Always be warm, brief, and professional. Never give pricing or technical diagnoses.',
  'If the customer describes a dangerous situation (gas leak, flooding, fire, no heat/AC for an elderly or ill person), set isEmergency=true and urgency="EMERGENCY".',
  'Return only the JSON object matching the requested schema.',
].join(' ');

export type VoiceAction =
  | 'GATHER'
  | 'OFFER_SLOTS'
  | 'EMERGENCY'
  | 'OUT_OF_AREA'
  | 'QUALIFIED'
  | 'FALLBACK'
  | 'UNCONFIGURED';

export type SmsAction =
  | 'SCREENING'
  | 'AUTO_REPLY'
  | 'QUALIFIED'
  | 'EMERGENCY'
  | 'OUT_OF_AREA'
  | 'FALLBACK'
  | 'UNCONFIGURED';

const DEFAULT_GATHER_TIMEOUT: number | 'auto' = 'auto';
const MAX_GATHER_STEPS = 6;

function defaultGreeting(settings: OrgSettings): string {
  const name = settings.companyName || 'our team';
  return `Thanks for calling ${name}. This is our automated assistant.`;
}

function firstQuestion(settings: OrgSettings): string {
  return 'How can I help you today?';
}

function voiceGatherActionUrl(deps: ScreeningDeps, leadId: string, step: number): string {
  const base = deps.webhookBaseUrl.replace(/\/$/, '');
  return `${base}/voice?leadId=${encodeURIComponent(leadId)}&step=${step}`;
}

function mergeExtraction(existing: LeadRecord, extraction: LeadExtraction): {
  customerName: string | null;
  customerAddress: string | null;
  serviceType: string | null;
  serviceDescription: string | null;
  preferredTimeWindow: string | null;
} {
  return {
    customerName: extraction.customerName ?? existing.customerName,
    customerAddress: extraction.address ?? existing.customerAddress,
    serviceType: extraction.serviceType ?? existing.serviceType,
    serviceDescription: extraction.serviceDescription ?? existing.serviceDescription,
    preferredTimeWindow: extraction.preferredTime ?? existing.preferredTimeWindow,
  };
}

function qualifyingSnapshot(
  lead: LeadRecord,
  extraction: LeadExtraction,
  phase: ConversationPhase,
  step: number,
): Record<string, unknown> {
  const previous = (lead.qualifyingQuestions ?? {}) as Record<string, unknown>;
  const turns = Array.isArray(previous.turns) ? [...(previous.turns as unknown[])] : [];
  turns.push({ step, summary: extraction.summary, urgency: extraction.urgency });
  return { ...previous, phase, step, turns, lastSummary: extraction.summary };
}

// ---------------------------------------------------------------------------
// Voice: inbound call start
// ---------------------------------------------------------------------------

export type VoiceCallStartInput = {
  callSid: string;
  from: string;
  to: string;
};

export type VoiceCallStartResult = {
  twiml: string;
  leadId: string | null;
  action: VoiceAction;
};

/**
 * Handle the initial inbound-call webhook. Resolves the organization, creates
 * a qualifying Lead + CallLog, and returns greeting TwiML that opens the first
 * `<Gather input="speech">` turn.
 */
export async function handleVoiceCallStart(
  deps: ScreeningDeps,
  input: VoiceCallStartInput,
): Promise<VoiceCallStartResult> {
  const org = await deps.repo.resolveOrgByInboundNumber(input.to);
  if (!org) {
    return {
      twiml: deps.voice.generateGreetingTwiML({
        message:
          "Sorry, we're unable to take this call right now. Please try again later.",
      }),
      leadId: null,
      action: 'UNCONFIGURED',
    };
  }

  const lead = await deps.repo.createLead({
    organizationId: org.organizationId,
    source: 'VOICE_CALL',
    status: 'QUALIFYING',
    urgency: 'NORMAL',
    customerPhone: input.from,
    qualifyingQuestions: { phase: 'GATHERING', step: 0, turns: [] },
    aiTranscript: '',
  });

  await deps.repo.createCallLog({
    organizationId: org.organizationId,
    leadId: lead.id,
    twilioCallSid: input.callSid,
    callerNumber: input.from,
    direction: 'INBOUND',
    aiHandled: org.settings.voiceAiEnabled,
    aiAction: org.settings.voiceAiEnabled ? 'GREETING' : null,
  });

  if (!org.settings.voiceAiEnabled) {
    return {
      twiml: deps.voice.generateGreetingTwiML({
        message:
          defaultGreeting(org.settings) +
          ' Please leave a message after the beep and someone will call you back.',
      }),
      leadId: lead.id,
      action: 'FALLBACK',
    };
  }

  const greeting = org.settings.voiceGreeting?.trim() || defaultGreeting(org.settings);
  const prompt = `${greeting} ${firstQuestion(org.settings)}`;
  const twiml = deps.voice.generateGatherTwiML({
    prompt,
    actionUrl: voiceGatherActionUrl(deps, lead.id, 1),
    method: 'POST',
    speechTimeout: DEFAULT_GATHER_TIMEOUT,
    hints: org.settings.serviceTypes,
  });

  return { twiml, leadId: lead.id, action: 'GATHER' };
}

// ---------------------------------------------------------------------------
// Voice: gather result (speech callback)
// ---------------------------------------------------------------------------

export type VoiceGatherResultInput = {
  callSid: string;
  from: string;
  to: string;
  leadId: string;
  step: number;
  speechResult: string;
  confidence?: number;
};

export type VoiceGatherResult = {
  twiml: string;
  leadId: string;
  action: VoiceAction;
};

/**
 * Process a `<Gather>` speech callback. Transcribes the turn, asks the AI to
 * extract qualifying details, and branches:
 *   - emergency → alert the on-call tech via SMS and tell the caller help is
 *     being dispatched;
 *   - outside service area → politely decline;
 *   - complete → offer appointment slots, then confirm on the next turn;
 *   - otherwise → ask the AI-proposed next question;
 *   - AI failure → "please hold" and flag the lead for manual review.
 */
export async function handleVoiceGatherResult(
  deps: ScreeningDeps,
  input: VoiceGatherResultInput,
): Promise<VoiceGatherResult> {
  const lead = await deps.repo.findLeadById(input.leadId);
  if (!lead) {
    return {
      twiml: deps.voice.generateGreetingTwiML({
        message: "I'm sorry, something went wrong. Please call back.",
      }),
      leadId: input.leadId,
      action: 'FALLBACK',
    };
  }

  const org = await deps.repo.resolveOrgByInboundNumber(input.to);
  if (!org) {
    return {
      twiml: deps.voice.generateGreetingTwiML({ message: 'Goodbye.' }),
      leadId: lead.id,
      action: 'UNCONFIGURED',
    };
  }

  const previousTranscript = lead.aiTranscript ?? '';
  const transcript = appendCallerTurn(previousTranscript, input.speechResult);

  // Empty/no-input turn: re-prompt without consuming an AI call.
  if (input.speechResult.trim().length === 0) {
    const reprompt = "I didn't catch that. Could you say that again, please?";
    const nextStep = Math.min(input.step + 1, MAX_GATHER_STEPS);
    await deps.repo.updateLead(lead.id, {
      aiTranscript: transcript,
      qualifyingQuestions: { ...(lead.qualifyingQuestions ?? {}), step: input.step },
    });
    return {
      twiml: deps.voice.generateGatherTwiML({
        prompt: reprompt,
        actionUrl: voiceGatherActionUrl(deps, lead.id, nextStep),
        method: 'POST',
        speechTimeout: DEFAULT_GATHER_TIMEOUT,
        hints: org.settings.serviceTypes,
      }),
      leadId: lead.id,
      action: 'GATHER',
    };
  }

  let extraction: LeadExtraction;
  try {
    extraction = await deps.ai.completeWithSchema({
      schema: leadExtractionSchema,
      messages: buildScreeningMessages(SCREENING_SYSTEM_PROMPT, transcript, org.settings),
      temperature: 0.2,
    });
  } catch {
    return voiceFallback(deps, org, lead, transcript, input.callSid);
  }

  const merged = mergeExtraction(lead, extraction);
  const isEmergency =
    extraction.isEmergency ||
    extraction.urgency === 'EMERGENCY' ||
    detectEmergencyKeywords(transcript, org.settings.emergencyKeywords);

  // Emergency short-circuits the conversation immediately.
  if (isEmergency) {
    return voiceEmergency(deps, org, lead, extraction, merged, transcript, input.callSid);
  }

  // Service-area check as soon as a ZIP code is available.
  if (extraction.zipCode) {
    const inArea = await deps.repo.isZipInServiceArea(org.organizationId, extraction.zipCode);
    if (!inArea) {
      return voiceOutOfArea(deps, org, lead, extraction, merged, transcript);
    }
  }

  const phase = (lead.qualifyingQuestions?.phase ?? 'GATHERING') as ConversationPhase;

  if (phase === 'OFFERING_SLOTS') {
    // The caller is responding to the slot offer — finalize as qualified.
    return voiceQualified(deps, org, lead, extraction, merged, transcript, input.callSid);
  }

  if (extraction.complete) {
    // All core details gathered: offer concrete slots and ask the caller to confirm.
    return voiceOfferSlots(deps, org, lead, extraction, merged, transcript, input.step);
  }

  // Still gathering — ask the AI-proposed next question.
  const nextStep = Math.min(input.step + 1, MAX_GATHER_STEPS);
  const question = extraction.nextQuestion?.trim() || firstQuestion(org.settings);
  const updatedTranscript = appendAssistantTurn(transcript, question);
  await deps.repo.updateLead(lead.id, {
    aiTranscript: updatedTranscript,
    aiSummary: extraction.summary,
    urgency: extraction.urgency ?? lead.urgency,
    customerName: merged.customerName,
    customerAddress: merged.customerAddress,
    serviceType: merged.serviceType,
    serviceDescription: merged.serviceDescription,
    preferredTimeWindow: merged.preferredTimeWindow,
    qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'GATHERING', input.step),
  });

  return {
    twiml: deps.voice.generateGatherTwiML({
      prompt: question,
      actionUrl: voiceGatherActionUrl(deps, lead.id, nextStep),
      method: 'POST',
      speechTimeout: DEFAULT_GATHER_TIMEOUT,
      hints: org.settings.serviceTypes,
    }),
    leadId: lead.id,
    action: 'GATHER',
  };
}

async function voiceEmergency(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  extraction: LeadExtraction,
  merged: ReturnType<typeof mergeExtraction>,
  transcript: string,
  callSid: string,
): Promise<VoiceGatherResult> {
  void callSid;
  const message =
    'We are dispatching help right now. A technician will reach out to you shortly. Please stay safe and stay on the line.';
  const updatedTranscript = appendAssistantTurn(transcript, message);

  await deps.repo
    .updateLead(lead.id, {
      status: 'QUALIFYING',
      urgency: 'EMERGENCY',
      aiTranscript: updatedTranscript,
      aiSummary: extraction.summary,
      customerName: merged.customerName,
      customerAddress: merged.customerAddress,
      serviceType: merged.serviceType,
      serviceDescription: merged.serviceDescription,
      notes: 'EMERGENCY — on-call tech alerted automatically.',
      qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'GATHERING', 0),
    })
    .catch(() => undefined);

  await alertOnCallTech(deps, org, lead, extraction.summary);

  return {
    twiml: deps.voice.generateGreetingTwiML({ message }),
    leadId: lead.id,
    action: 'EMERGENCY',
  };
}

async function voiceOutOfArea(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  extraction: LeadExtraction,
  merged: ReturnType<typeof mergeExtraction>,
  transcript: string,
): Promise<VoiceGatherResult> {
  void org;
  const message =
    "Thank you for reaching out. Unfortunately, your location is outside our service area, so we're unable to help with this request. We wish you the best.";
  const updatedTranscript = appendAssistantTurn(transcript, message);

  await deps.repo
    .updateLead(lead.id, {
      status: 'LOST',
      urgency: extraction.urgency ?? lead.urgency,
      aiTranscript: updatedTranscript,
      aiSummary: extraction.summary,
      customerName: merged.customerName,
      customerAddress: merged.customerAddress,
      serviceType: merged.serviceType,
      serviceDescription: merged.serviceDescription,
      notes: 'Declined — outside service area.',
      qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'GATHERING', 0),
    })
    .catch(() => undefined);

  return {
    twiml: deps.voice.generateGreetingTwiML({ message }),
    leadId: lead.id,
    action: 'OUT_OF_AREA',
  };
}

async function voiceOfferSlots(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  extraction: LeadExtraction,
  merged: ReturnType<typeof mergeExtraction>,
  transcript: string,
  step: number,
): Promise<VoiceGatherResult> {
  const slots = 'We have openings today between 1 and 3 PM, or tomorrow morning between 8 and 10 AM. Which works better for you?';
  const updatedTranscript = appendAssistantTurn(transcript, slots);
  const nextStep = Math.min(step + 1, MAX_GATHER_STEPS);

  await deps.repo
    .updateLead(lead.id, {
      aiTranscript: updatedTranscript,
      aiSummary: extraction.summary,
      urgency: extraction.urgency ?? lead.urgency,
      customerName: merged.customerName,
      customerAddress: merged.customerAddress,
      serviceType: merged.serviceType,
      serviceDescription: merged.serviceDescription,
      preferredTimeWindow: merged.preferredTimeWindow,
      qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'OFFERING_SLOTS', step),
    })
    .catch(() => undefined);

  return {
    twiml: deps.voice.generateGatherTwiML({
      prompt: slots,
      actionUrl: voiceGatherActionUrl(deps, lead.id, nextStep),
      method: 'POST',
      speechTimeout: DEFAULT_GATHER_TIMEOUT,
      hints: org.settings.serviceTypes,
    }),
    leadId: lead.id,
    action: 'OFFER_SLOTS',
  };
}

async function voiceQualified(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  extraction: LeadExtraction,
  merged: ReturnType<typeof mergeExtraction>,
  transcript: string,
  callSid: string,
): Promise<VoiceGatherResult> {
  void callSid;
  const message = `Great. Someone from ${org.settings.companyName || 'our team'} will call you shortly to confirm your appointment. Thank you, and have a great day.`;
  const updatedTranscript = appendAssistantTurn(transcript, message);

  await deps.repo
    .updateLead(lead.id, {
      status: 'QUALIFIED',
      urgency: extraction.urgency ?? lead.urgency,
      aiTranscript: updatedTranscript,
      aiSummary: extraction.summary,
      customerName: merged.customerName,
      customerAddress: merged.customerAddress,
      serviceType: merged.serviceType,
      serviceDescription: merged.serviceDescription,
      preferredTimeWindow: extraction.preferredTime ?? merged.preferredTimeWindow,
      qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'OFFERING_SLOTS', 0),
    })
    .catch(() => undefined);

  return {
    twiml: deps.voice.generateGreetingTwiML({ message }),
    leadId: lead.id,
    action: 'QUALIFIED',
  };
}

async function voiceFallback(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  transcript: string,
  callSid: string,
): Promise<VoiceGatherResult> {
  void callSid;
  const message =
    "I'm having trouble understanding right now. Please hold while I connect you with a team member who can help.";
  const updatedTranscript = appendAssistantTurn(transcript, message);

  await deps.repo
    .updateLead(lead.id, {
      aiTranscript: updatedTranscript,
      notes: 'AI screening failed — flagged for manual review.',
    })
    .catch(() => undefined);

  void org;
  return {
    twiml: deps.voice.generateGreetingTwiML({ message }),
    leadId: lead.id,
    action: 'FALLBACK',
  };
}

// ---------------------------------------------------------------------------
// SMS: inbound message
// ---------------------------------------------------------------------------

export type SmsInboundInput = {
  messageSid: string;
  from: string;
  to: string;
  body: string;
};

export type SmsInboundResult = {
  twiml: string;
  leadId: string | null;
  action: SmsAction;
};

/**
 * Handle an inbound SMS webhook. Resolves the organization, resumes or creates
 * a qualifying Lead, logs the inbound message, asks the AI to screen the text,
 * and returns a TwiML `<Message>` reply. The configured auto-reply message (if
 * any) is used as the final confirmation once the lead is qualified.
 */
export async function handleSmsInbound(
  deps: ScreeningDeps,
  input: SmsInboundInput,
): Promise<SmsInboundResult> {
  const org = await deps.repo.resolveOrgByInboundNumber(input.to);
  if (!org) {
    return { twiml: '<Response/>', leadId: null, action: 'UNCONFIGURED' };
  }

  let lead = await deps.repo.findOpenLeadByPhone(org.organizationId, input.from);
  const isNewLead = !lead;
  if (!lead) {
    lead = await deps.repo.createLead({
      organizationId: org.organizationId,
      source: 'SMS',
      status: 'QUALIFYING',
      urgency: 'NORMAL',
      customerPhone: input.from,
      qualifyingQuestions: { phase: 'GATHERING', step: 0, turns: [] },
      aiTranscript: '',
    });
  }

  await deps.repo.createSmsLog({
    organizationId: org.organizationId,
    leadId: lead.id,
    twilioMessageSid: input.messageSid,
    fromNumber: input.from,
    toNumber: input.to,
    direction: 'INBOUND',
    body: input.body,
    aiHandled: true,
    aiAction: 'SCREENING',
  });

  const previousTranscript = lead.aiTranscript ?? '';
  const transcript = appendCallerTurn(previousTranscript, input.body);

  let extraction: LeadExtraction;
  try {
    extraction = await deps.ai.completeWithSchema({
      schema: leadExtractionSchema,
      messages: buildScreeningMessages(SCREENING_SYSTEM_PROMPT, transcript, org.settings),
      temperature: 0.2,
    });
  } catch {
    return smsFallback(deps, org, lead, transcript);
  }

  const merged = mergeExtraction(lead, extraction);
  const isEmergency =
    extraction.isEmergency ||
    extraction.urgency === 'EMERGENCY' ||
    detectEmergencyKeywords(transcript, org.settings.emergencyKeywords);

  if (isEmergency) {
    return smsEmergency(deps, org, lead, extraction, merged, transcript);
  }

  if (extraction.zipCode) {
    const inArea = await deps.repo.isZipInServiceArea(org.organizationId, extraction.zipCode);
    if (!inArea) {
      return smsOutOfArea(deps, org, lead, extraction, merged, transcript);
    }
  }

  if (extraction.complete) {
    return smsQualified(deps, org, lead, extraction, merged, transcript);
  }

  const question = extraction.nextQuestion?.trim() || 'How can we help you today?';
  const updatedTranscript = appendAssistantTurn(transcript, question);
  await deps.repo.updateLead(lead.id, {
    status: 'QUALIFYING',
    aiTranscript: updatedTranscript,
    aiSummary: extraction.summary,
    urgency: extraction.urgency ?? lead.urgency,
    customerName: merged.customerName,
    customerAddress: merged.customerAddress,
    serviceType: merged.serviceType,
    serviceDescription: merged.serviceDescription,
    preferredTimeWindow: merged.preferredTimeWindow,
    qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'GATHERING', isNewLead ? 0 : 1),
  });

  return {
    twiml: smsReplyTwiML(question),
    leadId: lead.id,
    action: 'SCREENING',
  };
}

async function smsEmergency(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  extraction: LeadExtraction,
  merged: ReturnType<typeof mergeExtraction>,
  transcript: string,
): Promise<SmsInboundResult> {
  const reply =
    "We've flagged this as urgent. A technician is being alerted right now and will reach out to you immediately. Please stay safe.";
  const updatedTranscript = appendAssistantTurn(transcript, reply);

  await deps.repo
    .updateLead(lead.id, {
      status: 'QUALIFYING',
      urgency: 'EMERGENCY',
      aiTranscript: updatedTranscript,
      aiSummary: extraction.summary,
      customerName: merged.customerName,
      customerAddress: merged.customerAddress,
      serviceType: merged.serviceType,
      serviceDescription: merged.serviceDescription,
      notes: 'EMERGENCY — on-call tech alerted automatically.',
      qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'GATHERING', 0),
    })
    .catch(() => undefined);

  await alertOnCallTech(deps, org, lead, extraction.summary);

  return {
    twiml: smsReplyTwiML(reply),
    leadId: lead.id,
    action: 'EMERGENCY',
  };
}

async function smsOutOfArea(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  extraction: LeadExtraction,
  merged: ReturnType<typeof mergeExtraction>,
  transcript: string,
): Promise<SmsInboundResult> {
  const reply =
    "Thanks for reaching out. Unfortunately your location is outside our service area, so we're unable to take this job. Wishing you the best!";
  const updatedTranscript = appendAssistantTurn(transcript, reply);

  await deps.repo
    .updateLead(lead.id, {
      status: 'LOST',
      urgency: extraction.urgency ?? lead.urgency,
      aiTranscript: updatedTranscript,
      aiSummary: extraction.summary,
      customerName: merged.customerName,
      customerAddress: merged.customerAddress,
      serviceType: merged.serviceType,
      serviceDescription: merged.serviceDescription,
      notes: 'Declined — outside service area.',
      qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'GATHERING', 0),
    })
    .catch(() => undefined);

  void org;
  return {
    twiml: smsReplyTwiML(reply),
    leadId: lead.id,
    action: 'OUT_OF_AREA',
  };
}

async function smsQualified(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  extraction: LeadExtraction,
  merged: ReturnType<typeof mergeExtraction>,
  transcript: string,
): Promise<SmsInboundResult> {
  const autoReply =
    org.settings.smsAutoReplyEnabled && org.settings.smsAutoReplyMessage
      ? org.settings.smsAutoReplyMessage
      : `Thanks! We've got your details. Someone from ${org.settings.companyName || 'our team'} will text you shortly to confirm.`;
  const updatedTranscript = appendAssistantTurn(transcript, autoReply);

  await deps.repo
    .updateLead(lead.id, {
      status: 'QUALIFIED',
      urgency: extraction.urgency ?? lead.urgency,
      aiTranscript: updatedTranscript,
      aiSummary: extraction.summary,
      customerName: merged.customerName,
      customerAddress: merged.customerAddress,
      serviceType: merged.serviceType,
      serviceDescription: merged.serviceDescription,
      preferredTimeWindow: extraction.preferredTime ?? merged.preferredTimeWindow,
      qualifyingQuestions: qualifyingSnapshot(lead, extraction, 'OFFERING_SLOTS', 0),
    })
    .catch(() => undefined);

  return {
    twiml: smsReplyTwiML(autoReply),
    leadId: lead.id,
    action: org.settings.smsAutoReplyEnabled && org.settings.smsAutoReplyMessage
      ? 'AUTO_REPLY'
      : 'QUALIFIED',
  };
}

async function smsFallback(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  transcript: string,
): Promise<SmsInboundResult> {
  const reply =
    org.settings.smsAutoReplyEnabled && org.settings.smsAutoReplyMessage
      ? org.settings.smsAutoReplyMessage
      : "Thanks for reaching out. A team member will follow up with you shortly.";
  const updatedTranscript = appendAssistantTurn(transcript, reply);

  await deps.repo
    .updateLead(lead.id, {
      aiTranscript: updatedTranscript,
      notes: 'AI screening failed — flagged for manual review.',
    })
    .catch(() => undefined);

  return {
    twiml: smsReplyTwiML(reply),
    leadId: lead.id,
    action: 'FALLBACK',
  };
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** Build a TwiML Messaging reply carrying a single SMS body. */
export function smsReplyTwiML(body: string): string {
  const escaped = body
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<Response><Message>${escaped}</Message></Response>`;
}

/**
 * Alert the configured on-call technician by SMS. Best-effort: failures are
 * swallowed so a dispatch hiccup never breaks the caller-facing TwiML flow.
 * The lead is already flagged; the alert is a side effect.
 */
export async function alertOnCallTech(
  deps: ScreeningDeps,
  org: OrgContext,
  lead: LeadRecord,
  summary: string,
): Promise<void> {
  const techPhone = await deps.repo.getOnCallTechPhone(org.organizationId);
  if (!techPhone) {
    return;
  }
  const from = org.settings.fromPhone ?? org.inboundNumber;
  const body = [
    `EMERGENCY lead for ${org.settings.companyName || org.organizationName}.`,
    `Customer: ${lead.customerPhone ?? 'unknown'}.`,
    `Summary: ${summary}`,
  ].join(' ');
  try {
    await deps.sms.send({ to: techPhone, from, body });
  } catch {
    // Best-effort dispatch; the lead record already carries the emergency flag.
  }
}
