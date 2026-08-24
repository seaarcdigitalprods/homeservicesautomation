import { Sparkles } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <Card className="mx-auto mt-12 max-w-xl">
      <CardContent className="flex flex-col items-center px-6 py-14 text-center">
        <span className="mb-4 grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <h2 className="text-base font-bold">{title}</h2>
        <p className="mt-2 max-w-md leading-6 text-muted">{description}</p>
      </CardContent>
    </Card>
  );
}
