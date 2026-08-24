import { CircleAlert } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function ErrorState({
  title = 'Something went wrong',
  description = 'Please try again. If the problem persists, contact your workspace administrator.',
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <Card className="mx-auto mt-12 max-w-xl border-danger/30">
      <CardContent className="flex flex-col items-center px-6 py-14 text-center">
        <CircleAlert className="mb-4 size-9 text-danger" aria-hidden="true" />
        <h2 className="text-base font-bold">{title}</h2>
        <p className="mt-2 max-w-md leading-6 text-muted">{description}</p>
        {onRetry ? (
          <Button className="mt-5" variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
