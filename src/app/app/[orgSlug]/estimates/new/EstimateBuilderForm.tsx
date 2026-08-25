'use client';

import { Sparkles, Upload, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';

import { generateEstimateAction, type GenerateEstimateResult } from '../actions';

type TemplateOption = { id: string; name: string; category: string };

export function EstimateBuilderForm({
  orgSlug,
  templates,
}: {
  orgSlug: string;
  templates: readonly TemplateOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<GenerateEstimateResult | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const formRef = useRef<HTMLFormElement>(null);

  function handlePhotosChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files) return;
    setPhotos((current) => [...current, ...Array.from(files)].slice(0, 10));
    // Reset so selecting the same file again still fires onChange.
    event.target.value = '';
  }

  function removePhoto(index: number) {
    setPhotos((current) => current.filter((_, i) => i !== index));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    const formData = new FormData(formRef.current ?? undefined);
    // Replace the (empty) file input entries with the tracked photo list.
    formData.delete('photos');
    for (const photo of photos) {
      formData.append('photos', photo);
    }
    startTransition(async () => {
      const res = await generateEstimateAction(formData);
      setResult(res);
      if (res.ok) {
        router.push(`/app/${orgSlug}/estimates/${res.estimateId}`);
      }
    });
  }

  const error = result && !result.ok ? result.error : null;

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="mt-5 flex flex-col gap-5">
      <div className="rounded-[10px] border bg-panel p-5 shadow-sm">
        <label htmlFor="jobDescription" className="text-xs font-semibold text-muted">
          Job description
        </label>
        <p className="mt-0.5 text-xs text-faint">
          What the customer needs — used by AI to suggest line items.
        </p>
        <textarea
          id="jobDescription"
          name="jobDescription"
          required
          minLength={10}
          disabled={pending}
          placeholder="e.g. Install one 12,000 BTU wall-mounted mini-split in the master bedroom. Replace existing through-wall AC, run new line set, add dedicated circuit, remove old unit, pull permit."
          className="mt-3 min-h-32 w-full resize-y rounded-lg border bg-panel px-3 py-2 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60"
        />

        {templates.length > 0 ? (
          <div className="mt-4">
            <label htmlFor="templateId" className="text-xs font-semibold text-muted">
              Job template (optional)
            </label>
            <select
              id="templateId"
              name="templateId"
              defaultValue=""
              disabled={pending}
              className="mt-2 min-h-9 w-full rounded-lg border bg-panel px-3 text-sm text-foreground focus:outline-none focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60"
            >
              <option value="">No template — let AI scope from scratch</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name} ({template.category})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="rounded-[10px] border bg-panel p-5 shadow-sm">
        <label htmlFor="photo-input" className="text-xs font-semibold text-muted">
          Job photos (optional)
        </label>
        <p className="mt-0.5 text-xs text-faint">
          Upload site photos for an AI damage assessment. Up to 10 images.
        </p>

        <label
          htmlFor="photo-input"
          className={cn(
            'mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors',
            pending ? 'opacity-60' : 'hover:bg-background',
          )}
        >
          <Upload className="size-5 text-muted" aria-hidden="true" />
          <span className="text-xs font-semibold text-muted">Click to add photos</span>
          <input
            id="photo-input"
            type="file"
            accept="image/*"
            multiple
            onChange={handlePhotosChange}
            disabled={pending}
            className="sr-only"
          />
        </label>

        {photos.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {photos.map((photo, index) => (
              <li
                key={`${photo.name}-${index}`}
                className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2 text-xs"
              >
                <span className="truncate font-medium">{photo.name}</span>
                <span className="shrink-0 text-faint">
                  {Math.round(photo.size / 1024)} KB
                </span>
                <button
                  type="button"
                  onClick={() => removePhoto(index)}
                  disabled={pending}
                  aria-label={`Remove ${photo.name}`}
                  className="grid size-6 shrink-0 place-items-center rounded text-muted hover:bg-panel hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          <Sparkles className="size-4" aria-hidden="true" />
          {pending ? 'Generating…' : 'Generate with AI'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => router.back()}
        >
          Cancel
        </Button>
        <Badge variant="brand" className="ml-auto">
          AI-assisted
        </Badge>
      </div>
    </form>
  );
}
