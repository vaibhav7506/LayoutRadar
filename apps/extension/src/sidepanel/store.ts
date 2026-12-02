import {
  DEFAULT_SETTINGS,
  type InspectedPage,
  type LayoutRadarSettings,
  type ScanFailure,
  type ScanProgress,
  type ScanStatus,
  type VerificationProgress,
  type VerificationResult,
} from '@layoutradar/shared-types';
import { create } from 'zustand';

interface PanelState {
  connection: 'idle' | 'checking' | 'connected' | 'failed';
  connectionMessage: string;
  page?: InspectedPage;
  settings: LayoutRadarSettings;
  scan:
    | {
        sessionId: string;
        status: ScanStatus;
        progress?: ScanProgress;
        failure?: ScanFailure;
        startedAt: string;
      }
    | undefined;
  verification: {
    activeGroupKey: string | undefined;
    progress: VerificationProgress | undefined;
    results: Record<string, VerificationResult>;
    error: string | undefined;
  };
  setConnection: (connection: PanelState['connection'], message?: string) => void;
  setPage: (page: InspectedPage) => void;
  setSettings: (settings: LayoutRadarSettings) => void;
  beginScan: (sessionId: string) => void;
  updateScan: (progress: ScanProgress) => void;
  failScan: (failure: ScanFailure) => void;
  clearScan: () => void;
  beginVerification: (groupKey: string) => void;
  updateVerification: (progress: VerificationProgress) => void;
  completeVerification: (result: VerificationResult) => void;
  failVerification: (groupKey: string, message: string) => void;
}

export const usePanelStore = create<PanelState>((set) => ({
  connection: 'idle',
  connectionMessage: 'Connection has not been checked.',
  settings: DEFAULT_SETTINGS,
  scan: undefined,
  verification: { activeGroupKey: undefined, progress: undefined, results: {}, error: undefined },
  setConnection: (connection, connectionMessage = '') => set({ connection, connectionMessage }),
  setPage: (page) => set({ page }),
  setSettings: (settings) => set({ settings }),
  beginScan: (sessionId) =>
    set({
      scan: { sessionId, status: 'preparing', startedAt: new Date().toISOString() },
      verification: {
        activeGroupKey: undefined,
        progress: undefined,
        results: {},
        error: undefined,
      },
    }),
  updateScan: (progress) =>
    set((state) =>
      state.scan?.sessionId === progress.sessionId
        ? { scan: { ...state.scan, status: progress.status, progress } }
        : state,
    ),
  failScan: (failure) =>
    set((state) =>
      state.scan?.sessionId === failure.sessionId
        ? { scan: { ...state.scan, status: 'failed', failure } }
        : state,
    ),
  clearScan: () => set({ scan: undefined }),
  beginVerification: (activeGroupKey) =>
    set((state) => ({ verification: { ...state.verification, activeGroupKey, error: undefined } })),
  updateVerification: (progress) =>
    set((state) => ({ verification: { ...state.verification, progress } })),
  completeVerification: (result) =>
    set((state) => ({
      verification: {
        results: { ...state.verification.results, [result.groupKey]: result },
        activeGroupKey: undefined,
        progress: undefined,
        error: undefined,
      },
    })),
  failVerification: (groupKey, error) =>
    set((state) => ({
      verification: {
        ...state.verification,
        activeGroupKey:
          state.verification.activeGroupKey === groupKey
            ? undefined
            : state.verification.activeGroupKey,
        progress: undefined,
        error,
      },
    })),
}));
