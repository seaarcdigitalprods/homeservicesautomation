import { redirect } from 'next/navigation';

import { requireSessionContext } from '@/lib/auth/session';

export const metadata = { title: 'Workspace' };

export default async function WorkspacePage() {
  const session = await requireSessionContext();
  redirect(`/app/${session.organizationSlug}/dashboard`);
}
