'use client';

import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type KeyboardEvent } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

import { updateCustomerTagsAction } from '../actions';

type CustomerTagsEditorProps = {
  customerId: string;
  initialTags: string[];
  canEdit: boolean;
};

export function CustomerTagsEditor({
  customerId,
  initialTags,
  canEdit,
}: CustomerTagsEditorProps) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [tags, setTags] = useState<string[]>(initialTags);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  function addTag() {
    const value = draft.trim();
    if (value.length === 0) return;
    if (tags.some((tag) => tag.toLocaleLowerCase('en-US') === value.toLocaleLowerCase('en-US'))) {
      setDraft('');
      return;
    }
    setTags((current) => [...current, value]);
    setDraft('');
  }

  function removeTag(tag: string) {
    setTags((current) => current.filter((item) => item !== tag));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      addTag();
    }
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const res = await updateCustomerTagsAction(customerId, tags);
      if (res.ok) {
        notify('Tags saved.');
        router.refresh();
      } else {
        setError(res.error);
        notify(res.error, 'danger');
      }
    });
  }

  const dirty = tags.join(',') !== initialTags.join(',');

  return (
    <div>
      {tags.length === 0 ? (
        <p className="text-sm text-muted">No tags yet.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <Badge key={tag} variant="neutral" className="gap-1">
              {tag}
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="rounded-full p-0.5 hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              ) : null}
            </Badge>
          ))}
        </div>
      )}

      {canEdit ? (
        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Add a tag"
            aria-label="Add a tag"
            disabled={pending}
            className="min-h-9 flex-1 rounded-lg border bg-panel px-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand"
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={addTag}
            disabled={pending || draft.trim().length === 0}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleSave}
            disabled={pending || !dirty}
          >
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      ) : null}

      {error ? (
        <p className="mt-2 text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
