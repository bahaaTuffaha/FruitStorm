import { useState } from 'react';
import type { Board, BoardMode } from './types';
import { useAuth } from './hooks/useAuth';
import { useBoards } from './hooks/useBoards';
import { useLLMConfig } from './hooks/useLLMConfig';
import { BoardList } from './components/BoardList';
import { BoardView } from './components/BoardView';
import { ExploreBoardView } from './components/ExploreBoardView';
import { LLMSettings } from './components/LLMSettings';
import { LoginPage } from './components/LoginPage';
import { UsersAdmin } from './components/UsersAdmin';
import { Spinner } from './components/Spinner';
import './App.css';

type Screen = 'boards' | 'users';

function App() {
  const auth = useAuth();
  const signedIn = !!auth.user;

  const {
    boards,
    loading: boardsLoading,
    createBoard,
    updateBoard,
    deleteBoard,
    getBoard,
    flushBoard,
  } = useBoards(signedIn);
  const { config: llmConfig, updateConfig } = useLLMConfig(signedIn);

  const [currentBoardId, setCurrentBoardId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [screen, setScreen] = useState<Screen>('boards');

  const currentBoard = currentBoardId ? getBoard(currentBoardId) : null;

  const handleCreateBoard = async (title: string, mode: BoardMode) => {
    const id = await createBoard(title, { mode });
    setCurrentBoardId(id);
  };

  const handleSelectBoard = (id: string) => {
    setCurrentBoardId(id);
  };

  const handleBack = () => {
    if (currentBoardId) {
      void flushBoard(currentBoardId);
    }
    setCurrentBoardId(null);
  };

  // Fire-and-forget: optimistic UI; debounced or immediate save inside useBoards
  const handleUpdateBoard = (
    updated: Board,
    options?: { immediate?: boolean },
  ) => {
    updateBoard(updated, options);
  };

  const handleDeleteBoard = async (id: string) => {
    await deleteBoard(id);
    if (currentBoardId === id) {
      setCurrentBoardId(null);
    }
  };

  const handleForkPhase = async (phaseIndex: number) => {
    if (!currentBoardId) return;
    const origBoard = getBoard(currentBoardId);
    if (!origBoard) return;

    const phasesToCopy = origBoard.phases.slice(0, phaseIndex + 1).map((phase) => ({
      ...phase,
      id: `phase-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      fruits: phase.fruits.map((fruit) => ({ ...fruit })),
    }));

    const newId = await createBoard(
      `${origBoard.title} (Fork Phase ${phaseIndex + 1})`,
      {
        mode: 'phases',
        objective: origBoard.objective,
        focuses: [...(origBoard.focuses || [])],
        phases: phasesToCopy,
      },
    );

    setCurrentBoardId(newId);
  };

  const handleLogout = async () => {
    await flushBoard();
    setCurrentBoardId(null);
    setScreen('boards');
    await auth.logout();
  };

  if (auth.loading) {
    return (
      <div className="app-boot">
        <Spinner size={28} />
        <p>Loading…</p>
      </div>
    );
  }

  if (!auth.user) {
    return (
      <LoginPage
        needsSetup={auth.needsSetup}
        onLogin={async (username, password) => {
          await auth.login(username, password);
        }}
        onSetup={async (username, password, confirmPassword) => {
          await auth.setup(username, password, confirmPassword);
        }}
      />
    );
  }

  return (
    <div className="app-root">
      {screen === 'users' && auth.user.role === 'admin' ? (
        <UsersAdmin
          currentUserId={auth.user.id}
          onBack={() => setScreen('boards')}
        />
      ) : !currentBoard ? (
        <BoardList
          boards={boards}
          user={auth.user}
          loading={boardsLoading}
          onCreate={handleCreateBoard}
          onSelect={handleSelectBoard}
          onDelete={handleDeleteBoard}
          onOpenSettings={() => setShowSettings(true)}
          onOpenUsers={
            auth.user.role === 'admin' ? () => setScreen('users') : undefined
          }
          onLogout={() => void handleLogout()}
        />
      ) : currentBoard.mode === 'explore' ? (
        <ExploreBoardView
          board={currentBoard}
          llmConfig={llmConfig}
          onUpdateBoard={handleUpdateBoard}
          onBack={handleBack}
          onOpenSettings={() => setShowSettings(true)}
        />
      ) : (
        <BoardView
          board={currentBoard}
          llmConfig={llmConfig}
          onUpdateBoard={handleUpdateBoard}
          onBack={handleBack}
          onOpenSettings={() => setShowSettings(true)}
          onForkPhase={(idx) => void handleForkPhase(idx)}
        />
      )}

      <LLMSettings
        open={showSettings}
        onClose={() => setShowSettings(false)}
        config={llmConfig}
        onSave={async (cfg) => {
          await updateConfig(cfg);
        }}
      />
    </div>
  );
}

export default App;
