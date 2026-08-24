import { AppShell } from '@/components/layout/app-shell';
import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <AppShell title="Loading">
      <div className="space-y-5">
        <Skeleton className="h-9 w-48" />
        <div className="grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-44" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    </AppShell>
  );
}
