import Link from 'next/link';

export type OrganizationOption = Readonly<{
  slug: string;
  role: string;
}>;

const displayName = (slug: string) =>
  slug
    .split('-')
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join(' ');

export function OrganizationSwitcher({
  organization = 'Your organization',
  organizations = [],
}: {
  organization?: string;
  organizations?: readonly OrganizationOption[];
}) {
  return (
    <details className="group relative w-full">
      <summary
        className="flex cursor-pointer list-none items-center gap-2 rounded-[10px] border border-white/15 px-2.5 py-2 text-left text-white [&::-webkit-details-marker]:hidden"
        aria-label={`Switch organization. Active organization: ${organization}`}
      >
        <span
          className="grid size-7 shrink-0 place-items-center rounded-md bg-[#ddf0e6] text-[10px] font-extrabold text-[#146c55]"
          aria-hidden="true"
        >
          {organization.slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-bold">{organization}</span>
          <span className="block truncate text-[10px] text-[#858a96]">
            {organizations.length > 1 ? 'Switch organization' : 'Workspace'}
          </span>
        </span>
      </summary>
      {organizations.length > 1 ? (
        <div className="absolute left-0 top-full z-30 mt-2 w-full rounded-[10px] border border-white/15 bg-navigation p-1 shadow-xl">
          {organizations.map((item) => (
            <Link
              key={item.slug}
              href={`/app/${encodeURIComponent(item.slug)}/dashboard`}
              className="block rounded-md px-2.5 py-2 text-xs text-white hover:bg-[#292b37]"
            >
              <span className="block truncate font-bold">{displayName(item.slug)}</span>
              <span className="block text-[10px] text-[#9da2ad]">{item.role}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </details>
  );
}
