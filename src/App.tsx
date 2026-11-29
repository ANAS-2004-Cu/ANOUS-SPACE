import React, { useState, useEffect, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './shared/context/ThemeContext';
import { AlertProvider } from './shared/context/AlertContext';
import { VaultProvider, useVault } from './shared/context/VaultContext';
import { VaultModal } from './shared/ui/VaultModal';
import { CommandPalette } from './shared/ui/CommandPalette';
import { HubHome } from './pages/HubHome';
import { AirBridgePage } from './projects/airbridge/AirBridgePage';
import { ScratchpadPage } from './projects/scratchpad/ScratchpadPage';
import { TempMailHubPage } from './projects/temp-mail/TempMailHubPage';
import { TempMailInboxPage } from './projects/temp-mail/TempMailInboxPage';
import { EmailDetailPage } from './projects/temp-mail/EmailDetailPage';
import { TicTacToePage } from './projects/tic-tac-toe/TicTacToePage';
import { GuessGamePage } from './projects/guess-game/GuessGamePage';
import { GameyaCalculatorPage } from './projects/gameya-calculator/GameyaCalculatorPage';
import { InvoiceStudioPage } from './projects/invoice-studio/InvoiceStudioPage';

const VaultGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { isUnlocked } = useVault();
  if (!isUnlocked) {
    return <Navigate to="/" replace />;
  }
  return children;
};

const AppRoutes: React.FC = () => {
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const openCommandPalette = useCallback(() => {
    setCommandPaletteOpen(true);
  }, []);

  const closeCommandPalette = useCallback(() => {
    setCommandPaletteOpen(false);
  }, []);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  return (
    <>
      <Routes>
        <Route
          path="/"
          element={
            <HubHome
              onOpenCommandPalette={openCommandPalette}
              commandPaletteOpen={commandPaletteOpen}
            />
          }
        />
        <Route
          path="/airbridge"
          element={<AirBridgePage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/airbridge/c/:code"
          element={<AirBridgePage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/airbridge/pair/:pairCode"
          element={<AirBridgePage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/scratchpad"
          element={<ScratchpadPage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/temp-mail"
          element={<TempMailHubPage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/temp-mail/inbox"
          element={<TempMailInboxPage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/temp-mail/guerrilla-inbox"
          element={<Navigate to="/temp-mail/inbox?provider=guerrillamail" replace />}
        />
        <Route
          path="/temp-mail/detail"
          element={<EmailDetailPage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/tic-tac-toe"
          element={<TicTacToePage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/tic-tac-toe-3"
          element={<Navigate to="/tic-tac-toe?variant=3-marker" replace />}
        />
        <Route
          path="/guess-game"
          element={<GuessGamePage onOpenCommandPalette={openCommandPalette} />}
        />
        <Route
          path="/gameya-calculator"
          element={
            <VaultGuard>
              <GameyaCalculatorPage onOpenCommandPalette={openCommandPalette} />
            </VaultGuard>
          }
        />
        <Route
          path="/invoice-studio"
          element={
            <VaultGuard>
              <InvoiceStudioPage onOpenCommandPalette={openCommandPalette} />
            </VaultGuard>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <CommandPalette open={commandPaletteOpen} onClose={closeCommandPalette} />
      <VaultModal />
    </>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AlertProvider>
          <VaultProvider>
            <AppRoutes />
          </VaultProvider>
        </AlertProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
};

export default App;
