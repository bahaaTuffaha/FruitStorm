import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Local text draft that only commits when the user finishes editing (blur),
 * so we don't hit the API on every keystroke.
 */
export function useDraftField(
  committed: string,
  onCommit: (next: string) => void,
  /** Reset draft when this changes (e.g. board id). */
  entityKey?: string,
) {
  const [draft, setDraft] = useState(committed);
  const focusedRef = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Sync from server/parent when not actively editing
  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(committed);
    }
  }, [committed, entityKey]);

  const onFocus = useCallback(() => {
    focusedRef.current = true;
  }, []);

  const onBlur = useCallback(() => {
    focusedRef.current = false;
    const next = draftRef.current;
    if (next !== committed) {
      onCommit(next);
    }
  }, [committed, onCommit]);

  const onChange = useCallback((next: string) => {
    setDraft(next);
  }, []);

  return { value: draft, onChange, onFocus, onBlur };
}
