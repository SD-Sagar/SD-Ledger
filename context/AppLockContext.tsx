'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppLockConfig,
  AppLockMethod,
  createAppLockConfig,
  getAppLockStorageKeys,
  readAppLockConfig,
  removeAppLockConfig,
  signalAppLock,
  verifyAppLockCredential,
  writeAppLockConfig,
} from '../lib/appLock';
import { useAuth } from './AuthContext';
import { AppLockCredentialInput } from '../components/AppLockCredentialInput';
import { BrandLogo } from '../components/BrandLogo';

type LockStatus = 'loading' | 'unconfigured' | 'locked' | 'unlocked' | 'error';

interface LockState {
  userId: string | null;
  status: LockStatus;
  config: AppLockConfig | null;
  error: string | null;
}

interface AppLockContextValue {
  config: AppLockConfig | null;
  status: LockStatus;
  isLocked: boolean;
  verifyCredential: (credential: string) => Promise<boolean>;
  unlock: (credential: string) => Promise<boolean>;
  configure: (method: AppLockMethod, credential: string) => Promise<void>;
  removeProtection: () => void;
  lockNow: () => void;
}

const AppLockContext = createContext<AppLockContextValue | null>(null);
const INACTIVITY_TIMEOUT = 3 * 60 * 1000;

export function AppLockProvider({
  userId,
  children,
}: {
  userId: string | null;
  children: React.ReactNode;
}) {
  const { signOut } = useAuth();
  const [state, setState] = useState<LockState>({
    userId: null,
    status: 'unconfigured',
    config: null,
    error: null,
  });

  const loadConfig = useCallback((activeUserId: string) => {
    try {
      const config = readAppLockConfig(activeUserId);
      setState({
        userId: activeUserId,
        status: config ? 'locked' : 'unconfigured',
        config,
        error: null,
      });
    } catch (error) {
      setState({
        userId: activeUserId,
        status: 'error',
        config: null,
        error: error instanceof Error ? error.message : 'Could not read app-lock settings.',
      });
    }
  }, []);

  useEffect(() => {
    if (!userId) return;

    // Initialize the active account's lock state from browser-local settings.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadConfig(userId);

    const { config, lockSignal } = getAppLockStorageKeys(userId);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === config) {
        loadConfig(userId);
      } else if (event.key === lockSignal) {
        setState((current) => (
          current.userId === userId && current.config
            ? { ...current, status: 'locked', error: null }
            : current
        ));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [userId, loadConfig]);

  const isCurrentUser = state.userId === userId;
  const config = isCurrentUser ? state.config : null;
  const status: LockStatus = !userId ? 'unconfigured' : !isCurrentUser ? 'loading' : state.status;
  const isLocked = Boolean(userId) && (status === 'loading' || status === 'locked' || status === 'error');

  const verifyCredential = useCallback(async (credential: string) => {
    if (!userId || state.userId !== userId || !state.config) {
      throw new Error('App-lock settings are not available for this account.');
    }
    return verifyAppLockCredential(state.config, credential);
  }, [state.config, state.userId, userId]);

  const unlock = useCallback(async (credential: string) => {
    const isValid = await verifyCredential(credential);
    if (isValid && userId) {
      setState((current) => (
        current.userId === userId ? { ...current, status: 'unlocked', error: null } : current
      ));
    }
    return isValid;
  }, [userId, verifyCredential]);

  const configure = useCallback(async (method: AppLockMethod, credential: string) => {
    if (!userId) throw new Error('Sign in before configuring app lock.');
    const nextConfig = await createAppLockConfig(method, credential);
    writeAppLockConfig(userId, nextConfig);
    setState({ userId, status: 'unlocked', config: nextConfig, error: null });
  }, [userId]);

  const removeProtection = useCallback(() => {
    if (!userId) throw new Error('Sign in before changing app-lock settings.');
    removeAppLockConfig(userId);
    setState({ userId, status: 'unconfigured', config: null, error: null });
  }, [userId]);

  const lockNow = useCallback(() => {
    if (!userId || !state.config || state.userId !== userId) return;
    setState((current) => (
      current.userId === userId && current.config
        ? { ...current, status: 'locked', error: null }
        : current
    ));
    try {
      signalAppLock(userId);
    } catch (error) {
      console.error('Could not synchronize app lock across tabs:', error);
    }
  }, [state.config, state.userId, userId]);

  useEffect(() => {
    if (!userId || status !== 'unlocked' || !config) return;

    let timer = window.setTimeout(lockNow, INACTIVITY_TIMEOUT);
    const recordActivity = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(lockNow, INACTIVITY_TIMEOUT);
    };
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') lockNow();
    };
    const activityEvents: (keyof WindowEventMap)[] = [
      'pointerdown',
      'pointermove',
      'keydown',
      'scroll',
      'touchstart',
    ];
    activityEvents.forEach((event) => window.addEventListener(event, recordActivity, { passive: true }));
    window.addEventListener('blur', lockNow);
    window.addEventListener('pagehide', lockNow);
    window.addEventListener('beforeunload', lockNow);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(timer);
      activityEvents.forEach((event) => window.removeEventListener(event, recordActivity));
      window.removeEventListener('blur', lockNow);
      window.removeEventListener('pagehide', lockNow);
      window.removeEventListener('beforeunload', lockNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [config, lockNow, status, userId]);

  useEffect(() => {
    if (!isLocked) return;
    document.documentElement.classList.add('app-lock-active');
    document.body.classList.add('app-lock-active');
    return () => {
      document.documentElement.classList.remove('app-lock-active');
      document.body.classList.remove('app-lock-active');
    };
  }, [isLocked]);

  const value = useMemo<AppLockContextValue>(() => ({
    config,
    status,
    isLocked,
    verifyCredential,
    unlock,
    configure,
    removeProtection,
    lockNow,
  }), [config, status, isLocked, verifyCredential, unlock, configure, removeProtection, lockNow]);

  return (
    <AppLockContext.Provider value={value}>
      <div inert={isLocked ? true : undefined} aria-hidden={isLocked || undefined}>
        {children}
      </div>
      {isLocked && (
        <AppLockScreen
          method={config?.method}
          error={state.userId === userId ? state.error : null}
          loading={status === 'loading'}
          hasInvalidStorage={status === 'error'}
          onUnlock={unlock}
          onRetry={() => userId && loadConfig(userId)}
          onLogout={signOut}
        />
      )}
    </AppLockContext.Provider>
  );
}

function AppLockScreen({
  method,
  error,
  loading,
  hasInvalidStorage,
  onUnlock,
  onRetry,
  onLogout,
}: {
  method?: AppLockMethod;
  error: string | null;
  loading: boolean;
  hasInvalidStorage: boolean;
  onUnlock: (credential: string) => Promise<boolean>;
  onRetry: () => void;
  onLogout: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [credential, setCredential] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const firstAction = dialogRef.current?.querySelector<HTMLElement>('input, button');
    (firstAction || dialogRef.current)?.focus();
  }, []);

  const handleLogout = async () => {
    setLogoutError(null);
    try {
      await onLogout();
    } catch (logoutFailure) {
      setLogoutError(logoutFailure instanceof Error ? logoutFailure.message : 'Could not log out.');
    }
  };

  const handleUnlock = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage(null);
    setIsSubmitting(true);
    try {
      if (await onUnlock(credential)) {
        setCredential('');
      } else {
        setCredential('');
        setMessage('That credential did not match. Please try again.');
      }
    } catch (unlockError) {
      setMessage(unlockError instanceof Error ? unlockError.message : 'Could not verify the credential.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-title"
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center overflow-y-auto bg-background px-4 py-6 text-foreground"
    >
      <div className="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-6 text-center shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 sm:p-8">
        <BrandLogo size="lg" showText={false} interactive={false} className="mb-5 justify-center" />
        <h1 id="app-lock-title" className="text-xl font-bold text-zinc-900 dark:text-white">
          {loading ? 'Checking app protection' : hasInvalidStorage ? 'App lock needs attention' : 'App locked'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
          {loading
            ? 'Checking this account’s protection settings on this device…'
            : hasInvalidStorage
              ? 'Protection settings could not be read. Retry or log out to return to the login page.'
              : 'Unlock to continue. Your protection applies only to this account on this device.'}
        </p>

        {loading ? (
          <div className="my-8 flex justify-center" aria-label="Loading">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          </div>
        ) : hasInvalidStorage ? (
          <div role="alert" className="mt-5 rounded-xl border border-rose-300 bg-rose-50 p-3 text-left text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        ) : method ? (
          <form onSubmit={handleUnlock} className="mt-6 space-y-4 text-left">
            <AppLockCredentialInput
              method={method}
              value={credential}
              onChange={setCredential}
              disabled={isSubmitting}
              id="app-lock-credential"
              autoComplete="current-password"
              autoFocus
            />
            {(message || error) && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
                {message || error}
              </p>
            )}
            <button
              type="submit"
              disabled={isSubmitting || !credential}
              className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? 'Checking…' : 'Unlock'}
            </button>
          </form>
        ) : null}

        <div className="mt-4 flex flex-col gap-2">
          {hasInvalidStorage && (
            <button
              type="button"
              onClick={() => {
                setMessage(null);
                setLogoutError(null);
                onRetry();
              }}
              className="min-h-11 w-full rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900"
            >
              Retry
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="min-h-11 w-full rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Log out and return to login
          </button>
        </div>
        {logoutError && (
          <p role="alert" className="mt-3 text-sm text-rose-600 dark:text-rose-400">
            {logoutError}
          </p>
        )}
      </div>
    </div>
  );
}

export function useAppLock(): AppLockContextValue {
  const context = useContext(AppLockContext);
  if (!context) throw new Error('useAppLock must be used within an AppLockProvider');
  return context;
}
