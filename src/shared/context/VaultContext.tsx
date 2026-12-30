import React, { createContext, useContext, useState, useCallback } from 'react';
import axios from 'axios';
import { ProjectItem } from '../../data/projects';
import { tr } from '../i18n';

const VAULT_SESSION_KEY = 'anous_vault_session';

interface RawPrivateApp {
  id?: string;
  title?: string;
  name?: string;
  description?: string;
  url?: string;
  externalUrl?: string;
  to?: string;
  badge?: string;
}

interface VaultContextValue {
  isUnlocked: boolean;
  privateProjects: ProjectItem[];
  vaultStreamSeed: string | null;
  vaultModalOpen: boolean;
  openVaultModal: () => void;
  closeVaultModal: () => void;
  unlockVault: (password: string) => Promise<{ ok: boolean; error?: string }>;
  lockVault: () => void;
}

const VaultContext = createContext<VaultContextValue | undefined>(undefined);

function normalizePrivateApps(rawApps: RawPrivateApp[]): ProjectItem[] {
  return rawApps.map((app, index) => {
    const rawTarget = (app.to || app.url || app.externalUrl || '').trim();
    const isInternalRoute = Boolean(app.to || rawTarget.startsWith('/'));
    return {
      id: app.id || `private-app-${index + 1}`,
      title: app.title || app.name || tr(`Private Resource ${index + 1}`, `مورد خاص ${index + 1}`),
      description: app.description || tr('Restricted workspace tool or private deployment.', 'أداة خاصة أو موقع غير عام.'),
      category: 'Private',
      type: isInternalRoute ? 'internal' : 'external',
      to: isInternalRoute ? rawTarget : undefined,
      externalUrl: isInternalRoute ? undefined : rawTarget || '#',
      badge: app.badge || tr('Vault', 'الـ Vault'),
      keywords: [
        'private',
        'vault',
        (app.id || '').toLowerCase(),
        (app.title || app.name || '').toLowerCase(),
        (app.description || '').toLowerCase(),
      ],
    };
  });
}

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    try {
      const saved = window.sessionStorage.getItem(VAULT_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return Boolean(parsed && parsed.unlocked);
      }
    } catch {
      // ignore corrupted session data
    }
    return false;
  });

  const [privateProjects, setPrivateProjects] = useState<ProjectItem[]>(() => {
    try {
      const saved = window.sessionStorage.getItem(VAULT_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.unlocked && Array.isArray(parsed.projects)) {
          return normalizePrivateApps(parsed.projects);
        }
      }
    } catch {
      // ignore corrupted session data
    }
    return [];
  });

  const [vaultStreamSeed, setVaultStreamSeed] = useState<string | null>(() => {
    try {
      const saved = window.sessionStorage.getItem(VAULT_SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.unlocked && typeof parsed.vaultStreamSeed === 'string') {
          return parsed.vaultStreamSeed;
        }
      }
    } catch {
      // ignore corrupted session data
    }
    return null;
  });

  const [vaultModalOpen, setVaultModalOpen] = useState<boolean>(false);

  const openVaultModal = useCallback(() => setVaultModalOpen(true), []);
  const closeVaultModal = useCallback(() => setVaultModalOpen(false), []);

  const unlockVault = useCallback(
    async (password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await axios.post('/api/vault', { password });
        if (res.data && res.data.unlocked) {
          const normalized = normalizePrivateApps(
            Array.isArray(res.data.apps) ? res.data.apps : []
          );
          const seed =
            typeof res.data.vaultStreamSeed === 'string' && res.data.vaultStreamSeed.length >= 32
              ? res.data.vaultStreamSeed
              : null;
          setIsUnlocked(true);
          setPrivateProjects(normalized);
          setVaultStreamSeed(seed);
          window.sessionStorage.setItem(
            VAULT_SESSION_KEY,
            JSON.stringify({ unlocked: true, projects: normalized, vaultStreamSeed: seed })
          );
          return { ok: true };
        }
        return { ok: false, error: tr('Authentication failed.', 'فشل التحقق.') };
      } catch (err: unknown) {
        const message =
          axios.isAxiosError<{ error?: string }>(err) && err.response?.data?.error
            ? err.response.data.error
            : tr('Unable to verify credentials with /api/vault.', 'تعذر التحقق من البيانات عبر ‎/api/vault.');
        return { ok: false, error: message };
      }
    },
    []
  );

  const lockVault = useCallback(() => {
    setIsUnlocked(false);
    setPrivateProjects([]);
    setVaultStreamSeed(null);
    try {
      window.sessionStorage.removeItem(VAULT_SESSION_KEY);
    } catch {
      // ignore
    }
  }, []);

  return (
    <VaultContext.Provider
      value={{
        isUnlocked,
        privateProjects,
        vaultStreamSeed,
        vaultModalOpen,
        openVaultModal,
        closeVaultModal,
        unlockVault,
        lockVault,
      }}
    >
      {children}
    </VaultContext.Provider>
  );
};

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within a VaultProvider');
  }
  return ctx;
}
