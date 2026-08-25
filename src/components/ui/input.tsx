import type { InputHTMLAttributes } from 'react';

import { cn } from '@/components/ui/cn';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint disabled:cursor-not-allowed disabled:bg-background',
        className,
      )}
      {...props}
    />
  );
}
