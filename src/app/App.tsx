import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useLang } from '../shared/i18n';
import { ThemeProvider } from '../shared/context/ThemeContext';
import { AlertProvider } from '../shared/context/AlertContext';
import { VaultProvider, useVault } from '../shared/context/VaultContext';
import { VaultModal } from '../shared/ui/VaultModal';
import { CommandPalette } from '../shared/ui/CommandPalette';
import { HubHome } from '../pages/HubHome';
import { NotFoundPage } from '../pages/NotFoundPage';

// Each tool loads on first visit so the hub stays light.
const AirBridgePage = lazy(() => import('../features/airbridge/AirBridgePage').then((m) => ({ default: m.AirBridgePage })));
const ScratchpadPage = lazy(() => import('../features/scratchpad/ScratchpadPage').then((m) => ({ default: m.ScratchpadPage })));
const TempMailHubPage = lazy(() => import('../features/temp-mail/pages/TempMailHubPage').then((m) => ({ default: m.TempMailHubPage })));
const TempMailInboxPage = lazy(() => import('../features/temp-mail/pages/TempMailInboxPage').then((m) => ({ default: m.TempMailInboxPage })));
const EmailDetailPage = lazy(() => import('../features/temp-mail/pages/EmailDetailPage').then((m) => ({ default: m.EmailDetailPage })));
const TicTacToePage = lazy(() => import('../features/tic-tac-toe/TicTacToePage').then((m) => ({ default: m.TicTacToePage })));
const GuessGamePage = lazy(() => import('../features/guess-game/GuessGamePage').then((m) => ({ default: m.GuessGamePage })));
const CityTraderPage = lazy(() => import('../features/city-trader/CityTraderPage').then((m) => ({ default: m.CityTraderPage })));
const GameyaCalculatorPage = lazy(() => import('../features/gameya-calculator/GameyaCalculatorPage').then((m) => ({ default: m.GameyaCalculatorPage })));
const InvoiceStudioPage = lazy(() => import('../features/invoice-studio/InvoiceStudioPage').then((m) => ({ default: m.InvoiceStudioPage })));

const VaultGuard: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { isUnlocked } = useVault();
  if (!isUnlocked) {
    return <Navigate to="/" replace />;
  }
  return children;
};

const AppRoutes: React.FC = () => {
  // Re-renders every page, modal and palette when the language changes.
  useLang();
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
      <Suspense fallback={<div className="route-loading" role="status" aria-label="Loading" />}>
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
            path="/city-trader"
            element={<CityTraderPage onOpenCommandPalette={openCommandPalette} />}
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
          <Route path="*" element={<NotFoundPage onOpenCommandPalette={openCommandPalette} />} />
        </Routes>
      </Suspense>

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
