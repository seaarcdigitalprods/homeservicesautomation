'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';

import { createCustomerAction } from './actions';

const FIELD_CLASS =
  'min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand';

export function CustomerFormDialog({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const res = await createCustomerAction(formData);
      if (res.ok) {
        setOpen(false);
        notify('Customer added.');
        router.push(`/app/${orgSlug}/customers/${res.customerId}`);
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="primary" size="sm">
          <Plus className="size-4" aria-hidden="true" />
          Add customer
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Add customer</DialogTitle>
        <DialogDescription>
          Create a customer record. You can edit details and tags later.
        </DialogDescription>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          <div>
            <label
              htmlFor="customer-name"
              className="text-xs font-semibold text-muted"
            >
              Name
            </label>
            <input
              id="customer-name"
              name="name"
              required
              disabled={pending}
              className={FIELD_CLASS}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="customer-phone"
                className="text-xs font-semibold text-muted"
              >
                Phone
              </label>
              <input
                id="customer-phone"
                name="phone"
                type="tel"
                disabled={pending}
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="customer-email"
                className="text-xs font-semibold text-muted"
              >
                Email
              </label>
              <input
                id="customer-email"
                name="email"
                type="email"
                disabled={pending}
                className={FIELD_CLASS}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="customer-address1"
              className="text-xs font-semibold text-muted"
            >
              Street address
            </label>
            <input
              id="customer-address1"
              name="addressLine1"
              disabled={pending}
              className={FIELD_CLASS}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="customer-city"
                className="text-xs font-semibold text-muted"
              >
                City
              </label>
              <input
                id="customer-city"
                name="city"
                disabled={pending}
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="customer-region"
                className="text-xs font-semibold text-muted"
              >
                State
              </label>
              <input
                id="customer-region"
                name="region"
                disabled={pending}
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="customer-postal"
                className="text-xs font-semibold text-muted"
              >
                ZIP
              </label>
              <input
                id="customer-postal"
                name="postalCode"
                disabled={pending}
                className={FIELD_CLASS}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="customer-tags"
              className="text-xs font-semibold text-muted"
            >
              Tags
            </label>
            <input
              id="customer-tags"
              name="tags"
              disabled={pending}
              placeholder="vip, recurring, commercial"
              className={FIELD_CLASS}
            />
            <p className="mt-1 text-xs text-faint">Comma-separated.</p>
          </div>

          <div>
            <label
              htmlFor="customer-notes"
              className="text-xs font-semibold text-muted"
            >
              Notes
            </label>
            <textarea
              id="customer-notes"
              name="notes"
              disabled={pending}
              className={`${FIELD_CLASS} min-h-20 resize-y`}
            />
          </div>

          {error ? (
            <p className="text-sm font-medium text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? 'Saving…' : 'Add customer'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
