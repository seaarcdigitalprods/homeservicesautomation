import { LogOut } from 'lucide-react';

import { Button } from '@/components/ui/button';

export function SignOutControl() {
  return (
    <form action="/api/auth/sign-out" method="post">
      <Button type="submit" variant="secondary" size="sm">
        <LogOut className="size-4" aria-hidden="true" />
        Sign out
      </Button>
    </form>
  );
}
