import {
  AudioLines,
  Clock,
  Phone,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { requireSessionContext } from '@/lib/auth/session';

export const metadata = { title: 'Set up your workspace' };

type OnboardingStep = {
  icon: LucideIcon;
  title: string;
  description: string;
};

const onboardingSteps: readonly OnboardingStep[] = [
  {
    icon: Phone,
    title: 'Twilio number setup',
    description:
      'Connect a business phone number so AI voice and SMS can answer calls and text leads back automatically.',
  },
  {
    icon: Wrench,
    title: 'Service types',
    description:
      'Define the services you offer — HVAC, plumbing, electrical — to power lead routing and estimate templates.',
  },
  {
    icon: Clock,
    title: 'Business hours',
    description:
      'Set when you accept calls and dispatch jobs so after-hours leads are handled correctly.',
  },
  {
    icon: UsersRound,
    title: 'Technician profiles',
    description:
      'Add your field technicians, their skills, and service territories for dispatch and scheduling.',
  },
  {
    icon: AudioLines,
    title: 'AI voice greeting',
    description:
      'Customize the greeting and intake script callers hear when they reach your line.',
  },
];

export default async function OnboardingPage() {
  const session = await requireSessionContext();
  return (
    <AppShell title="Set up your workspace" orgSlug={session.organizationSlug}>
      <h1 className="sr-only">Set up your workspace</h1>
      <div className="mx-auto max-w-2xl">
        <span className="inline-flex rounded-full bg-warning-soft px-2 py-1 text-[10px] font-extrabold tracking-[0.1em] text-warning">
          GET STARTED
        </span>
        <h2 className="mt-2 text-2xl font-bold tracking-[-0.035em]">
          Set up your workspace
        </h2>
        <p className="mt-1 text-sm text-muted">
          Complete these steps to start automating leads, estimates, and
          dispatch for your home services business.
        </p>

        <Card className="mt-6">
          <CardHeader>
            <div>
              <h3 className="text-sm font-bold">Onboarding checklist</h3>
              <p className="mt-1 text-xs text-muted">
                {onboardingSteps.length} steps · configure each from Settings
              </p>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-line">
            {onboardingSteps.map((step, index) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="flex items-start gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <span
                    className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-soft text-brand"
                    aria-hidden="true"
                  >
                    <Icon className="size-4" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      <span className="text-faint">{index + 1}.</span>{' '}
                      {step.title}
                    </p>
                    <p className="mt-1 text-sm leading-6 text-muted">
                      {step.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <div className="mt-6 flex justify-end">
          <Button asChild>
            <Link href={`/app/${session.organizationSlug}/dashboard`}>
              Go to dashboard
            </Link>
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
