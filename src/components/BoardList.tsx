import React, { useState } from 'react';
import type { Board, BoardMode, UserPublic } from '../types';
import { FruitstormLogo } from './FruitstormLogo';
import { Modal } from './Modal';

interface BoardListProps {
  boards: Board[];
  user: UserPublic;
  loading?: boolean;
  onCreate: (title: string, mode: BoardMode) => void | Promise<void>;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void | Promise<void>;
  onOpenSettings: () => void;
  onOpenUsers?: () => void;
  onLogout: () => void;
}

export function BoardList({
  boards,
  user,
  loading,
  onCreate,
  onSelect,
  onDelete,
  onOpenSettings,
  onOpenUsers,
  onLogout,
}: BoardListProps) {
  const [newTitle, setNewTitle] = useState('');
  const [pendingTitle, setPendingTitle] = useState<string | null>(null);
  const [mode, setMode] = useState<BoardMode>('phases');
  const [creating, setCreating] = useState(false);

  const openModePicker = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim() || `Board ${boards.length + 1}`;
    setMode('phases');
    setPendingTitle(title);
  };

  const closeModePicker = () => {
    if (creating) return;
    setPendingTitle(null);
  };

  const confirmCreate = async () => {
    if (!pendingTitle) return;
    setCreating(true);
    try {
      await onCreate(pendingTitle, mode);
      setNewTitle('');
      setPendingTitle(null);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="board-list">
      <div className="board-list-topbar">
        <div className="user-chip">
          Signed in as <strong>{user.username}</strong>
          {user.role === 'admin' ? (
            <span className="role-badge">admin</span>
          ) : null}
        </div>
        <div className="board-list-top-actions">
          {user.role === 'admin' && onOpenUsers && (
            <button type="button" className="ghost-btn" onClick={onOpenUsers}>
              Users
            </button>
          )}
          <button type="button" className="ghost-btn" onClick={onOpenSettings}>
            LLM settings
          </button>
          <button type="button" className="ghost-btn" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </div>

      <div className="board-list-header">
        <div className="brand">
          <FruitstormLogo className="brand-logo" size={72} />
          <div className="brand-text">
            <h1>Fruitstorm</h1>
            <p>Create a brainstorming session</p>
          </div>
        </div>
      </div>

      <form onSubmit={openModePicker} className="create-form">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="New board name (e.g. Product ideas, Book outline...)"
          className="create-input"
          disabled={creating}
        />
        <button type="submit" className="primary-btn" disabled={creating}>
          + New Board
        </button>
      </form>

      {loading ? (
        <div className="empty-state">
          <p>Loading boards…</p>
        </div>
      ) : boards.length === 0 ? (
        <div className="empty-state">
          <p>No sessions yet. Create one to start branching ideas.</p>
        </div>
      ) : (
        <div className="board-grid">
          {boards
            .slice()
            .sort((boardA, boardB) => boardB.createdAt - boardA.createdAt)
            .map((board) => {
              const modeLabel =
                board.mode === 'explore' ? 'Open explore' : 'Guided phases';
              const ideaCount =
                board.mode === 'explore'
                  ? board.phases[0]?.fruits.length ?? 0
                  : board.phases.length;
              const metaCount =
                board.mode === 'explore'
                  ? `${ideaCount} idea${ideaCount === 1 ? '' : 's'}`
                  : `${board.phases.length} phase${board.phases.length === 1 ? '' : 's'}`;

              return (
                <div
                  key={board.id}
                  className="board-card"
                  onClick={() => onSelect(board.id)}
                >
                  <div className="card-main">
                    <div className="card-title-row">
                      <div className="card-title">{board.title}</div>
                      <span
                        className={`mode-badge ${board.mode === 'explore' ? 'explore' : 'phases'}`}
                      >
                        {modeLabel}
                      </span>
                    </div>
                    <div className="card-meta">
                      {metaCount} •{' '}
                      {board.objective
                        ? board.objective.slice(0, 60)
                        : 'No objective yet'}
                    </div>
                  </div>
                  <button
                    className="delete-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!confirm(`Delete board "${board.title}"?`)) return;
                      void (async () => {
                        try {
                          await onDelete(board.id);
                        } catch {
                          alert('Could not delete board. Please try again.');
                        }
                      })();
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
        </div>
      )}

      <div className="board-list-footer">
        <small>Boards are saved to your account on the server.</small>
      </div>

      <Modal
        open={pendingTitle !== null}
        onClose={closeModePicker}
        title="Choose board mode"
        footer={
          <>
            <button
              type="button"
              className="ghost-btn"
              onClick={closeModePicker}
              disabled={creating}
            >
              Cancel
            </button>
            <button
              type="button"
              className="primary-btn"
              onClick={() => void confirmCreate()}
              disabled={creating}
            >
              {creating ? 'Creating…' : 'Create board'}
            </button>
          </>
        }
      >
        <p className="mode-dialog-lead">
          How should <strong>{pendingTitle}</strong> work?
        </p>
        <div className="mode-picker" role="radiogroup" aria-label="Board mode">
          <button
            type="button"
            className={`mode-option${mode === 'phases' ? ' is-selected' : ''}`}
            onClick={() => setMode('phases')}
            aria-pressed={mode === 'phases'}
          >
            <strong>Guided phases</strong>
            <span>Accumulate feedback across phases (classic funnel)</span>
          </button>
          <button
            type="button"
            className={`mode-option${mode === 'explore' ? ' is-selected' : ''}`}
            onClick={() => setMode('explore')}
            aria-pressed={mode === 'explore'}
          >
            <strong>Open explore</strong>
            <span>Unique idea grid — marks are notes only</span>
          </button>
        </div>
      </Modal>
    </div>
  );
}
