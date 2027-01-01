'use client';

import React, { useState } from 'react';
import { CheckCircle2, LockKeyhole, ShieldCheck, X } from 'lucide-react';
import { AppLockMethod, validateAppLockCredential } from '../lib/appLock';
import { useAppLock } from '../context/AppLockContext';
import { AppLockCredentialInput } from './AppLockCredentialInput';

type SettingsStep = 'idle' | 'verify-change' | 'verify-remove' | 'setup' | 'confirm' | 'confirm-remove';

export function AppLockSettings() {
  const { config, status, verifyCredential, configure, removeProtection, lockNow } = useAppLock();
  const [step, setStep] = useState<SettingsStep>('idle');
  const [method, setMethod] = useState<AppLockMethod>('pin');
  const [credential, setCredential] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const reset = () => {
    setStep('idle');
    setCredential('');
    setConfirmation('');
    setError(null);
    setNotice(null);
    setIsBusy(false);
  };

  const verifyCurrent = async (nextStep: 'setup' | 'confirm-remove') => {
    setError(null);
    setIsBusy(true);
    try {
      if (!await verifyCredential(credential)) {
        setError('That credential did not match. Please try again.');
        setCredential('');
        return;
      }

      setCredential('');
      if (nextStep === 'setup') {
        setMethod(config?.method || 'pin');
        setStep('setup');
      } else {
        setStep('confirm-remove');
      }
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : 'Could not verify the current credential.');
    } finally {
      setIsBusy(false);
    }
  };

  const continueSetup = () => {
    const validationError = validateAppLockCredential(method, credential);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setConfirmation('');
    setStep('confirm');
  };

  const saveSetup = async () => {
    if (credential !== confirmation) {
      setError('The entries do not match. Please enter them again.');
      setCredential('');
      setConfirmation('');
      setStep('setup');
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      await configure(method, credential);
      reset();
      setNotice('App lock is set up for this account on this device.');
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : 'Could not save app-lock settings.');
    } finally {
      setIsBusy(false);
    }
  };

  const confirmRemoval = () => {
    try {
      removeProtection();
      reset();
      setNotice('App lock was removed from this device for this account.');
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Could not remove app-lock settings.');
    }
  };

  return (
    <section aria-labelledby="app-lock-settings-title" className="mt-6 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 id="app-lock-settings-title" className="font-semibold text-zinc-900 dark:text-white">App lock</h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Separate from UPI settings. Stored only on this device for the current account; never synced.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${config ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'}`}>
              {config ? `On · ${config.method}` : status === 'error' ? 'Settings need attention' : 'Off on this device'}
            </span>
            {config && (
              <span className="text-[11px] text-zinc-500">Locks after 3 minutes of inactivity or when you leave the app.</span>
            )}
          </div>
        </div>
      </div>

      {notice && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />{notice}
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {step === 'idle' ? (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {!config ? (
            <button
              type="button"
              onClick={() => {
                setMethod('pin');
                setStep('setup');
                setError(null);
                setNotice(null);
              }}
              className="min-h-11 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              Set up app lock
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setStep('verify-change');
                  setError(null);
                  setNotice(null);
                }}
                className="min-h-11 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900"
              >
                Change protection
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('verify-remove');
                  setError(null);
                  setNotice(null);
                }}
                className="min-h-11 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                Remove protection
              </button>
              <button
                type="button"
                onClick={lockNow}
                className="min-h-11 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900"
              >
                <span className="inline-flex items-center gap-2"><LockKeyhole className="h-4 w-4" /> Lock now</span>
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          {(step === 'verify-change' || step === 'verify-remove') && config && (
            <>
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {step === 'verify-change' ? 'Verify before changing protection' : 'Verify before removing protection'}
                </h4>
                <p className="mt-1 text-xs text-zinc-500">Enter your current {config.method} to continue.</p>
              </div>
              <AppLockCredentialInput
                id="app-lock-current"
                method={config.method}
                value={credential}
                onChange={setCredential}
                autoComplete="current-password"
                disabled={isBusy}
              />
              <button
                type="button"
                disabled={isBusy || !credential}
                onClick={() => void verifyCurrent(step === 'verify-change' ? 'setup' : 'confirm-remove')}
                className="min-h-11 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {isBusy ? 'Verifying…' : 'Verify and continue'}
              </button>
            </>
          )}

          {step === 'setup' && (
            <>
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {config ? 'Choose your new protection' : 'Create app protection'}
                </h4>
                <p className="mt-1 text-xs text-zinc-500">You’ll enter it a second time to confirm.</p>
              </div>
              <label htmlFor="app-lock-method" className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Unlock method
              </label>
              <select
                id="app-lock-method"
                value={method}
                onChange={(event) => {
                  const selectedMethod = event.target.value;
                  if (
                    selectedMethod === 'pin' ||
                    selectedMethod === 'password' ||
                    selectedMethod === 'pattern'
                  ) {
                    setMethod(selectedMethod);
                  }
                  setCredential('');
                  setError(null);
                }}
                className="min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              >
                <option value="pin">PIN</option>
                <option value="password">Password</option>
                <option value="pattern">Pattern</option>
              </select>
              <AppLockCredentialInput
                id="app-lock-new"
                method={method}
                value={credential}
                onChange={setCredential}
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={continueSetup}
                className="min-h-11 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Continue to confirmation
              </button>
            </>
          )}

          {step === 'confirm' && (
            <>
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-white">Confirm your {method}</h4>
                <p className="mt-1 text-xs text-zinc-500">Enter or draw it again to make sure it’s correct.</p>
              </div>
              <AppLockCredentialInput
                id="app-lock-confirm"
                method={method}
                value={confirmation}
                onChange={setConfirmation}
                autoComplete="new-password"
                disabled={isBusy}
              />
              <button
                type="button"
                disabled={isBusy || !confirmation}
                onClick={() => void saveSetup()}
                className="min-h-11 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {isBusy ? 'Saving…' : 'Confirm and save protection'}
              </button>
            </>
          )}

          {step === 'confirm-remove' && (
            <>
              <div>
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-white">Remove app protection?</h4>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  Your credential was verified. Confirm removal to turn off locking for this account on this device. Other devices are unchanged.
                </p>
              </div>
              <button
                type="button"
                onClick={confirmRemoval}
                className="min-h-11 w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500"
              >
                Confirm and remove protection
              </button>
            </>
          )}

          <button
            type="button"
            onClick={reset}
            className="min-h-10 w-full rounded-xl px-4 py-2 text-sm font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}

export function AppLockSettingsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { isLocked } = useAppLock();
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-lock-modal-title"
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-3xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-zinc-100 pb-4 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="app-lock-modal-title" className="font-bold">App lock</h2>
              <p className="text-xs text-zinc-500">Account-specific · This device only</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close app-lock settings"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <AppLockSettings key={isLocked ? 'locked' : 'unlocked'} />
      </div>
    </div>
  );
}
