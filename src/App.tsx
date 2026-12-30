/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { Footer } from './components/Footer';
import { Navbar, type AppView } from './components/Navbar';
import { OfflineBanner } from './components/OfflineBanner';
import { ToastStack } from './components/ToastStack';
import { useTheme } from './hooks/useTheme';
import { useUltraSend } from './hooks/useUltraSend';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { SecurityPage } from './pages/SecurityPage';
import { WorkspacePage } from './pages/WorkspacePage';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const engine = useUltraSend();
  const [view, setView] = useState<AppView>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('join') || params.get('autostart') === '1' || window.location.pathname === '/workspace') {
        return 'workspace';
      }
    }
    return 'home';
  });

  const handledJoinRef = useRef(false);

  // Auto-join pairing room when arriving via QR code / shareable URL (?join=123456)
  useEffect(() => {
    if (handledJoinRef.current) return;
    handledJoinRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get('join');
    if (joinCode && /^\d{6}$/.test(joinCode.replace(/\D/g, ''))) {
      setView('workspace');
      void engine.joinRoom(joinCode);
      // Clean URL parameter without page reload
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [engine]);

  const navigate = (next: AppView) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAF8] text-[#141413] dark:bg-[#141413] dark:text-[#F2F2EE]">
      <Navbar
        currentView={view}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={toggleTheme}
        isConnected={engine.channelOpen}
      />

      <div className="flex flex-1 flex-col">
        {view === 'home' && (
          <HomePage
            onNavigate={navigate}
            onJoinWithCode={(code) => {
              setView('workspace');
              void engine.joinRoom(code);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
        {view === 'workspace' && (
          <WorkspacePage
            localDevice={engine.localDevice}
            onUpdateDeviceName={engine.updateDeviceName}
            signalingState={engine.signalingState}
            roomCode={engine.roomCode}
            roomExpiresAt={engine.roomExpiresAt}
            remotePeer={engine.remotePeer}
            channelOpen={engine.channelOpen}
            pairingError={engine.pairingError}
            transfers={engine.transfers}
            incomingOffers={engine.incomingOffers}
            history={engine.history}
            diagnostics={engine.diagnostics}
            storageCaps={engine.storageCaps}
            onCreateRoom={() => void engine.createRoom()}
            onJoinRoom={(code) => void engine.joinRoom(code)}
            onRefreshCode={engine.refreshCode}
            onLeaveRoom={engine.leaveRoom}
            onSendFiles={engine.sendFiles}
            onAcceptOffer={(id, strategy) => void engine.acceptOffer(id, strategy)}
            onRejectOffer={engine.rejectOffer}
            onPauseTransfer={engine.pauseTransfer}
            onResumeTransfer={engine.resumeTransfer}
            onCancelTransfer={engine.cancelTransfer}
            onRetryTransfer={engine.retryTransfer}
            onClearCompletedTransfers={engine.clearCompletedTransfers}
            onRunDiagnostics={engine.runDiagnostics}
            onReconnect={engine.reconnectPeer}
            onClearHistory={engine.clearHistory}
          />
        )}
        {view === 'how-it-works' && <HowItWorksPage onNavigate={navigate} />}
        {view === 'security' && <SecurityPage />}
        {view === 'help' && <HelpPage />}
      </div>

      <Footer onNavigate={navigate} />
      <OfflineBanner />
      <ToastStack toasts={engine.toasts} onDismiss={engine.dismissToast} />
    </div>
  );
}
