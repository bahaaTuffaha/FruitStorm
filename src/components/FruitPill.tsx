import { useState } from 'react';
import type { Fruit, FruitStatus } from '../types';
import { Spinner } from './Spinner';

interface FruitPillProps {
  fruit: Fruit;
  onStatusChange: (id: string, status: FruitStatus) => void;
  onUpdateFruit?: (id: string, title: string, context: string) => void;
  onRegenerate?: (id: string) => void;
  onDelete?: (id: string) => void;
  onMoveToLastPhase?: (id: string) => void;
  isRegenerating?: boolean;
}

export function FruitPill({ 
  fruit, 
  onStatusChange, 
  onUpdateFruit, 
  onRegenerate, 
  onDelete,
  onMoveToLastPhase,
  isRegenerating = false
}: FruitPillProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(fruit.title || (fruit as any).text || '');
  const [editContext, setEditContext] = useState(fruit.context || '');

  const cycleStatus = () => {
    if (isEditing) return;
    const order: FruitStatus[] = ['normal', 'more', 'exclude'];
    const idx = order.indexOf(fruit.status);
    const next = order[(idx + 1) % order.length];
    onStatusChange(fruit.id, next);
  };

  const setStatus = (status: FruitStatus) => {
    onStatusChange(fruit.id, status);
  };

  const saveEdit = () => {
    if (onUpdateFruit) {
      onUpdateFruit(fruit.id, editTitle.trim() || 'Untitled', editContext.trim());
    }
    setIsEditing(false);
  };

  const cancelEdit = () => {
    setEditTitle(fruit.title || (fruit as any).text || '');
    setEditContext(fruit.context || '');
    setIsEditing(false);
  };

  const title = fruit.title || (fruit as any).text || 'Untitled idea';
  const context = fruit.context || '';

  if (isEditing) {
    return (
      <div className={`fruit ${fruit.status} editing`} onClick={e => e.stopPropagation()}>
        <div className="fruit-edit">
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            placeholder="Title"
            className="fruit-edit-title"
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveEdit();
              if (e.key === 'Escape') cancelEdit();
            }}
          />
          <textarea
            value={editContext}
            onChange={(e) => setEditContext(e.target.value)}
            placeholder="Context / description"
            className="fruit-edit-context"
            rows={2}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                saveEdit();
              }
              if (e.key === 'Escape') cancelEdit();
            }}
          />
        </div>
        <div className="fruit-edit-actions">
          <button onClick={saveEdit} className="edit-save">Save</button>
          <button onClick={cancelEdit} className="edit-cancel">Cancel</button>
        </div>
      </div>
    );
  }

  if (isRegenerating) {
    return (
      <div className={`fruit ${fruit.status}`} onClick={e => e.stopPropagation()}>
        <div className="fruit-main">
          <div className="fruit-header">
            <span className="fruit-title">{title}</span>
          </div>
          {context && (
            <span className="fruit-context" style={{ fontStyle: 'italic', opacity: 0.6 }}>
              Generating alternative…
            </span>
          )}
        </div>
        <div className="fruit-controls" onClick={(e) => e.stopPropagation()}>
          <Spinner size={16} />
        </div>
      </div>
    );
  }

  return (
    <div className={`fruit ${fruit.status}`} onClick={cycleStatus} title="Click to cycle status">
      <div className="fruit-main">
        <div className="fruit-header">
          <span className="fruit-title">{title}</span>
          <div className="fruit-actions" onClick={e => e.stopPropagation()}>
            {onUpdateFruit && (
              <button onClick={() => setIsEditing(true)} title="Edit fruit" className="fruit-action-btn">✎</button>
            )}
            {onRegenerate && (
              <button onClick={() => onRegenerate(fruit.id)} title="Regenerate alternative" className="fruit-action-btn">⟳</button>
            )}
            {onDelete && (
              <button onClick={() => onDelete(fruit.id)} title="Delete fruit" className="fruit-action-btn">×</button>
            )}
            {onMoveToLastPhase && (
              <button onClick={() => onMoveToLastPhase(fruit.id)} title="Move to last phase" className="fruit-action-btn">➡</button>
            )}
          </div>
        </div>
        {context && (
          <span className="fruit-context">
            {context}
          </span>
        )}
      </div>

      <div className="fruit-controls" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`ctrl more ${fruit.status === 'more' ? 'active' : ''}`}
          onClick={() => setStatus('more')}
          title="Expand on this (more)"
        >
          +
        </button>
        <button
          type="button"
          className={`ctrl neutral ${fruit.status === 'normal' ? 'active' : ''}`}
          onClick={() => setStatus('normal')}
          title="Neutral / keep"
        >
          ○
        </button>
        <button
          type="button"
          className={`ctrl exclude ${fruit.status === 'exclude' ? 'active' : ''}`}
          onClick={() => setStatus('exclude')}
          title="Exclude this"
        >
          ×
        </button>
      </div>
    </div>
  );
}
