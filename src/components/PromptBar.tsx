import React, { useState } from 'react';
import {
  DEFAULT_FRUIT_COUNT,
  MAX_FRUIT_COUNT,
  MIN_FRUIT_COUNT,
  clampFruitCount,
} from '../types';
import { Spinner } from './Spinner';

interface PromptBarProps {
  disabled?: boolean;
  placeholder?: string;
  onSubmit: (text: string, count: number) => void;
  onNextPhase?: (extra: string, count: number) => void;
  onAddFocus?: (focus: string) => void;
  hasPhases: boolean;
  isGenerating?: boolean;
  contextTokens?: number;
  fruitCount?: number;
  onFruitCountChange?: (count: number) => void;
  /** Label for the secondary generate action when phases/pool exist */
  nextActionLabel?: string;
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
  fruitCount: controlledCount,
  onFruitCountChange,
  nextActionLabel = 'Next Phase',
}: PromptBarProps) {
  const [value, setValue] = useState('');
  const [internalCount, setInternalCount] = useState(DEFAULT_FRUIT_COUNT);

  const isCountControlled =
    controlledCount !== undefined && onFruitCountChange !== undefined;
  const fruitCount = isCountControlled
    ? clampFruitCount(controlledCount)
    : clampFruitCount(internalCount);

  const setFruitCount = (next: number) => {
    const clamped = clampFruitCount(next);
    if (isCountControlled) {
      onFruitCountChange(clamped);
    } else {
      setInternalCount(clamped);
    }
  };

  const handleCountChange = (raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setFruitCount(parsed);
  };

  const handleCountBlur = () => {
    // Re-clamp in case the browser left a value outside min/max.
    setFruitCount(fruitCount);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;

    if (!hasPhases) {
      onSubmit(trimmed, fruitCount);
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
      onNextPhase(extra, fruitCount);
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

        <label className="fruit-count-control" title={`Ideas per phase (${MIN_FRUIT_COUNT}–${MAX_FRUIT_COUNT})`}>
          <span className="fruit-count-label">Ideas</span>
          <input
            type="number"
            className="fruit-count-input"
            min={MIN_FRUIT_COUNT}
            max={MAX_FRUIT_COUNT}
            step={1}
            value={fruitCount}
            onChange={(e) => handleCountChange(e.target.value)}
            onBlur={handleCountBlur}
            disabled={disabled || isGenerating}
            aria-label={`Number of ideas to generate (${MIN_FRUIT_COUNT} to ${MAX_FRUIT_COUNT})`}
          />
        </label>

        {!hasPhases ? (
          <button
            type="submit"
            className={`primary-btn ${isGenerating ? 'loading' : ''}`}
            disabled={disabled || isGenerating || !value.trim()}
          >
            {isGenerating ? (
              <>
                <Spinner size={14} /> Working…
              </>
            ) : (
              'Start'
            )}
          </button>
        ) : (
          <>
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
            <button
              type="button"
              className={`secondary-btn ${isGenerating ? 'loading' : ''}`}
              onClick={doNextPhase}
              disabled={disabled || isGenerating}
            >
              {isGenerating ? 'Working…' : nextActionLabel}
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
