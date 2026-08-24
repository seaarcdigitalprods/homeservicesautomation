import type { ReactNode } from 'react';

import { HomeservicesMark } from '@/components/brand/homeservices-mark';

type AuthPageShellProps = {
  children: ReactNode;
  prompt: string;
  promptAction: string;
  promptHref: string;
};

export function AuthPageShell({
  children,
  prompt,
  promptAction,
  promptHref,
}: AuthPageShellProps) {
  return (
    <main className="grid min-h-screen bg-panel lg:grid-cols-[minmax(420px,1fr)_minmax(560px,1.05fr)]">
      <section
        className="relative hidden overflow-hidden bg-navigation px-10 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-14"
        aria-label="About JobPilot"
      >
        <div className="pointer-events-none absolute -left-44 -top-48 size-[520px] rounded-full bg-[radial-gradient(circle,rgba(112,96,255,.30),rgba(112,96,255,0)_68%)]" />

        <div className="relative">
          <HomeservicesMark dark />
        </div>

        <div className="relative my-12 max-w-[550px]">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#aaa5f3]">
            Home services operations
          </p>
          <h1 className="mt-4 text-4xl font-bold leading-[1.08] tracking-[-0.045em] xl:text-5xl">
            Answer every call. Book the job. Dispatch the right tech.
          </h1>
          <p className="mt-5 max-w-[490px] text-base leading-7 text-[#b9bdc9]">
            Bring leads, estimates, scheduling, and customer communications into
            one clear workspace so your team can move from first call to completed
            job without dropping the ball.
          </p>

          <div className="mt-8 max-w-[500px] rounded-2xl border border-white/10 bg-white/[0.055] p-5">
            <div className="flex justify-between text-xs text-[#c7cad3]">
              <span>Jobs this week</span>
              <span>On schedule</span>
            </div>
            <div className="mt-3 flex items-end gap-2">
              <strong className="text-[38px] tracking-[-0.04em]">24</strong>
              <span className="mb-2 text-xs text-[#67d0af]">↑ 6 booked</span>
            </div>
            <div
              className="mt-3 flex h-11 items-end gap-1.5"
              aria-label="Weekly job volume"
            >
              {[35, 44, 41, 56, 63, 60, 76, 92].map((height, index) => (
                <i
                  key={height}
                  className="flex-1 rounded-t bg-[#6d63e8]"
                  style={{
                    height: `${height}%`,
                    opacity: index > 5 ? 1 : index % 2 ? 0.62 : 0.35,
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <p className="relative text-xs text-[#757a89]">
          <strong className="mr-5 text-[#a8acb8]">Built for</strong> HVAC{' '}
          <span className="mx-4">Plumbing</span> Electrical
        </p>
      </section>

      <section className="flex min-h-screen flex-col bg-panel">
        <div className="flex items-center justify-between px-6 py-6 text-xs text-muted sm:px-10">
          <span className="lg:hidden">
            <HomeservicesMark />
          </span>
          <p className="ml-auto">
            {prompt}
            <a
              href={promptHref}
              className="ml-1.5 font-semibold text-foreground hover:underline"
            >
              {promptAction}
            </a>
          </p>
        </div>

        <div className="mx-auto flex w-full max-w-[484px] flex-1 items-center px-6 pb-12 pt-6 sm:px-8 lg:pb-16">
          {children}
        </div>
      </section>
    </main>
  );
}
