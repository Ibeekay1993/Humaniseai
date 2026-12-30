import React, { useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { countWords, MAX_STYLE_SAMPLE_WORDS } from '@/lib/validation/schemas';

export function CustomStyleModal({
  open,
  onOpenChange,
  sample,
  onSave,
  onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sample: string;
  onSave: (value: string) => void;
  onClear: () => void;
}) {
  const [draft, setDraft] = useState(sample);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) {
      setDraft(sample);
      setNotice(null);
    }
  }, [open, sample]);

  const wc = countWords(draft);
  const tooLong = wc > MAX_STYLE_SAMPLE_WORDS;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'txt' || ext === 'md') {
      const text = await file.text();
      setDraft(text);
    } else {
      setNotice('For now upload .txt or .md style samples. DOCX/PDF extraction arrives with Storage support.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Write in your own voice</DialogTitle>
          <DialogDescription>
            Paste a sample of your own writing so the Humanizer can mirror your cadence, sentence length variation,
            and tone — without copying facts or phrases verbatim.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/40 p-3 text-xs">
            <div>
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Without custom style
              </p>
              <p className="text-muted-foreground">
                Clean, neutral phrasing balanced for general readability.
              </p>
            </div>
            <div className="border-l pl-3">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                With your voice sample
              </p>
              <p className="text-foreground">
                Adapts rhythm, transitions, and formality closer to your real writing.
              </p>
            </div>
          </div>

          <textarea
            aria-label="Custom style writing sample"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={7}
            placeholder="Paste your writing here — an essay excerpt, newsletter, email, or report…"
            className="w-full resize-none rounded-xl border border-input bg-background p-3.5 text-sm leading-relaxed focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-ring/25"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <input ref={fileRef} type="file" accept=".txt,.md,.docx,.pdf" className="hidden" onChange={handleFile} />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <FileUp className="h-3.5 w-3.5" /> Browse (.txt, .md)
              </Button>
            </div>
            <span className={tooLong ? 'font-semibold text-destructive' : 'text-muted-foreground'}>
              {wc} / {MAX_STYLE_SAMPLE_WORDS} words
            </span>
          </div>

          {notice && <p className="text-xs text-amber-700 dark:text-amber-300">{notice}</p>}
        </div>

        <div className="flex items-center justify-between pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onClear();
              onOpenChange(false);
            }}
          >
            Disable style
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="brand"
              size="sm"
              disabled={!draft.trim() || tooLong}
              onClick={() => {
                onSave(draft.trim());
                onOpenChange(false);
              }}
            >
              Save style
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
