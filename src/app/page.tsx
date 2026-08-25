import Link from 'next/link';

import { HomeservicesMark } from '@/components/brand/homeservices-mark';
import { Button } from '@/components/ui/button';

export default function Home() {
  return (
    <main className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <HomeservicesMark />
        <Button asChild variant="secondary" size="sm">
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </header>

      <section className="mx-auto max-w-3xl px-6 pb-24 pt-16 text-center sm:pt-24">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">
          Home services operations
        </p>
        <h1 className="mt-4 text-4xl font-bold leading-[1.08] tracking-[-0.035em] sm:text-5xl">
          Answer every call. Book the job. Dispatch the right tech.
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-muted">
          JobPilot brings AI lead handling, estimates, scheduling, and customer
          communications into one workspace — from the first call to the completed
          job.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild>
            <Link href="/sign-up">Get started</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
