import React, { useState } from 'react';
import type { Board } from '../types';
import { FruitstormLogo } from './FruitstormLogo';

interface BoardListProps {
  boards: Board[];
  onCreate: (title: string) => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function BoardList({ boards, onCreate, onSelect, onDelete }: BoardListProps) {
  const [newTitle, setNewTitle] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim() || `Board ${boards.length + 1}`;
    onCreate(title);
    setNewTitle('');
  };

  return (
    <div className="board-list">
      <div className="board-list-header">
        <div className="brand">
          <FruitstormLogo className="brand-logo" size={72} />
          <div className="brand-text">
            <h1>Fruitstorm</h1>
            <p>Create a brainstorming session</p>
          </div>
        </div>
      </div>

      <form onSubmit={handleCreate} className="create-form">
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="New board name (e.g. Product ideas, Book outline...)"
          className="create-input"
        />
        <button type="submit" className="primary-btn">
          + New Board
        </button>
      </form>

      {boards.length === 0 ? (
        <div className="empty-state">
          <p>No sessions yet. Create one to start branching ideas.</p>
        </div>
      ) : (
        <div className="board-grid">
          {boards
            .slice()
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((board) => (
              <div key={board.id} className="board-card" onClick={() => onSelect(board.id)}>
                <div className="card-main">
                  <div className="card-title">{board.title}</div>
                  <div className="card-meta">
                    {board.phases.length} phase{board.phases.length === 1 ? '' : 's'} •{' '}
                    {board.objective ? board.objective.slice(0, 60) : 'No objective yet'}
                  </div>
                </div>
                <button
                  className="delete-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`Delete board "${board.title}"?`)) onDelete(board.id);
                  }}
                >
                  ×
                </button>
              </div>
            ))}
        </div>
      )}

      <div className="board-list-footer">
        <small>Everything is saved locally in your browser.</small>
      </div>
    </div>
  );
}
