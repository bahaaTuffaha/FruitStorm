import React, { useState } from 'react';
import { Spinner } from './Spinner';

interface PromptBarProps {
  disabled?: boolean;
  placeholder?: string;
  onSubmit: (text: string) => void;
  onNextPhase?: (extra: string) => void;
  onAddFocus?: (focus: string) => void;
  hasPhases: boolean;
  isGenerating?: boolean;
  contextTokens?: number;
}

export function PromptBar({
  disabled,
  placeholder,
  onSubmit,
  onNextPhase,
  onAddFocus,
  hasPhases,
  isGenerating,
  contextTokens,
}: PromptBarProps) {
  const [value, setValue] = useState('');

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;

    if (!hasPhases) {
      onSubmit(trimmed);
    } else if (onAddFocus) {
      // Enter in input when phases exist: just add as focus, do not generate
      onAddFocus(trimmed);
    }
    setValue('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const doNextPhase = () => {
    const extra = value.trim();
    if (onNextPhase) {
      onNextPhase(extra);
      setValue('');
    }
  };

  return (
    <div className="prompt-bar">
      <form onSubmit={handleSubmit} className="prompt-form">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || (hasPhases ? 'Optional focus for next phase…' : 'What are we brainstorming about?')}
          disabled={disabled || isGenerating}
          className="prompt-input"
        />

        {!hasPhases ? (
          <button
            type="submit"
            className={`primary-btn ${isGenerating ? 'loading' : ''}`}
            disabled={disabled || isGenerating || !value.trim()}
          >
            {isGenerating ? (
              <>
                <Spinner size={14} /> Generating…
              </>
            ) : (
              'Start'
            )}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={`secondary-btn ${isGenerating ? 'loading' : ''}`}
              onClick={doNextPhase}
              disabled={disabled || isGenerating}
            >
              {isGenerating ? 'Generating…' : 'Next Phase'}
            </button>
            <button
              type="submit"
              className={`primary-btn ${isGenerating ? 'loading' : ''}`}
              disabled={disabled || isGenerating || !value.trim()}
              title="Add as new focus under the objective"
            >
              {isGenerating ? (
                <>
                  <Spinner size={14} /> Adding…
                </>
              ) : (
                'Add Focus'
              )}
            </button>
          </>
        )}
      </form>

      {hasPhases && (
        <div className="prompt-help">
          Click fruits to mark <strong>more</strong> or <strong>exclude</strong>. Each fruit now has a title + context line.
        </div>
      )}

      {contextTokens != null && (
        <div className="prompt-context-tokens">
          Est. context: <strong>{contextTokens}</strong> tokens
        </div>
      )}
    </div>
  );
}
