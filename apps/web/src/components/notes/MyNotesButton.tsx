// my-notes: "My notes" next to Dictate / Write by hand on the Draft page: the
// chosen notes' text goes into the request.
import { useState } from 'react';
import { Icon } from '@lexdraft/ui';
import { MyNotesPicker } from './MyNotesPicker';
import { noteBrief } from '@/lib/my-notes';

export function MyNotesButton({ onText, label = 'My notes' }: { onText: (text: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)} style={{ flexShrink: 0 }}
        title="Put the text of notes from your Notes page into this request">
        <Icon name="documents" size={12} /> {label}
      </button>
      <MyNotesPicker
        open={open}
        onClose={() => setOpen(false)}
        onPick={(picked) => { const t = noteBrief(picked); if (t) onText(t); setOpen(false); }}
        title="Use my notes"
        description="The text of the notes you pick goes into your request. The notes themselves stay as they are."
        pickLabel="Use in this draft"
      />
    </>
  );
}
