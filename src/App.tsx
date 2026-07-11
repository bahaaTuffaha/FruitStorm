import { useState } from 'react';
import type { Board } from './types';
import { useBoards } from './hooks/useBoards';
import { useLLMConfig } from './hooks/useLLMConfig';
import { BoardList } from './components/BoardList';
import { BoardView } from './components/BoardView';
import { LLMSettings } from './components/LLMSettings';
import './App.css';

function App() {
  const { boards, createBoard, updateBoard, deleteBoard, getBoard } = useBoards();
  const { config: llmConfig, updateConfig } = useLLMConfig();

  const [currentBoardId, setCurrentBoardId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  // Always use dark theme (light mode removed)
  const currentBoard = currentBoardId ? getBoard(currentBoardId) : null;

  const handleCreateBoard = (title: string) => {
    const id = createBoard(title);
    setCurrentBoardId(id);
  };

  const handleSelectBoard = (id: string) => {
    setCurrentBoardId(id);
  };

  const handleBack = () => {
    setCurrentBoardId(null);
  };

  const handleUpdateBoard = (updated: Board) => {
    updateBoard(updated);
  };

  const handleDeleteBoard = (id: string) => {
    deleteBoard(id);
    if (currentBoardId === id) {
      setCurrentBoardId(null);
    }
  };

  const handleForkPhase = (phaseIndex: number) => {
    if (!currentBoardId) return;
    const origBoard = getBoard(currentBoardId);
    if (!origBoard) return;

    const phasesToCopy = origBoard.phases.slice(0, phaseIndex + 1).map(p => ({
      ...p,
      id: `phase-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      fruits: p.fruits.map(f => ({ ...f }))
    }));

    const newId = createBoard(`${origBoard.title} (Fork Phase ${phaseIndex + 1})`, {
      objective: origBoard.objective,
      focuses: [...(origBoard.focuses || [])],
      phases: phasesToCopy,
    });

    setCurrentBoardId(newId);
  };

  const openSettings = () => setShowSettings(true);
  const closeSettings = () => setShowSettings(false);

  return (
    <div className="app-root">
      {!currentBoard ? (
        <BoardList
          boards={boards}
          onCreate={handleCreateBoard}
          onSelect={handleSelectBoard}
          onDelete={handleDeleteBoard}
        />
      ) : (
        <BoardView
          board={currentBoard}
          llmConfig={llmConfig}
          onUpdateBoard={handleUpdateBoard}
          onBack={handleBack}
          onOpenSettings={openSettings}
          onForkPhase={handleForkPhase}
        />
      )}

      <LLMSettings
        open={showSettings}
        onClose={closeSettings}
        config={llmConfig}
        onSave={updateConfig}
      />
    </div>
  );
}

export default App;
