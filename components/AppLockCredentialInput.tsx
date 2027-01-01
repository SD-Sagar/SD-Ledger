'use client';

import React, { useEffect, useRef } from 'react';
import { AppLockMethod } from '../lib/appLock';

interface AppLockCredentialInputProps {
  method: AppLockMethod;
  value: string;
  onChange: (value: string) => void;
  id: string;
  autoComplete?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

export function AppLockCredentialInput({
  method,
  value,
  onChange,
  id,
  autoComplete,
  autoFocus = false,
  disabled = false,
}: AppLockCredentialInputProps) {
  if (method !== 'pattern') {
    return (
      <div>
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {method === 'pin' ? 'PIN' : 'Password'}
        </label>
        <input
          id={id}
          type="password"
          autoFocus={autoFocus}
          inputMode={method === 'pin' ? 'numeric' : 'text'}
          autoComplete={autoComplete}
          value={value}
          maxLength={method === 'pin' ? 12 : 128}
          disabled={disabled}
          onChange={(event) => onChange(method === 'pin' ? event.target.value.replace(/\D/g, '') : event.target.value)}
          className="min-h-12 w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/25 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
        />
        <p className="mt-1 text-xs text-zinc-500">
          {method === 'pin' ? 'Enter 4 to 12 digits.' : 'Enter 8 to 128 characters.'}
        </p>
      </div>
    );
  }

  return <PatternInput value={value} onChange={onChange} id={id} disabled={disabled} autoFocus={autoFocus} />;
}

function PatternInput({
  value,
  onChange,
  id,
  disabled,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  id: string;
  disabled: boolean;
  autoFocus: boolean;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const points = value.split('').map(Number).filter((point) => point >= 1 && point <= 9);
  const sequenceRef = useRef<number[]>(points);
  const pointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (pointerIdRef.current === null) {
      sequenceRef.current = value.split('').map(Number).filter((point) => point >= 1 && point <= 9);
    }
  }, [value]);

  const appendPoint = (point: number) => {
    if (sequenceRef.current.includes(point)) return;
    const next = [...sequenceRef.current, point];
    sequenceRef.current = next;
    onChange(next.join(''));
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    pointerIdRef.current = event.pointerId;
    sequenceRef.current = [];
    onChange('');
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointAtPosition(event.clientX, event.clientY);
    if (point !== null) appendPoint(point);
  };

  const pointAtPosition = (clientX: number, clientY: number): number | null => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    const column = Math.min(2, Math.floor(((clientX - rect.left) / rect.width) * 3));
    const row = Math.min(2, Math.floor(((clientY - rect.top) / rect.height) * 3));
    return row * 3 + column + 1;
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;
    const point = pointAtPosition(event.clientX, event.clientY);
    if (point !== null) appendPoint(point);
  };

  const finishPattern = (event: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== event.pointerId) return;
    pointerIdRef.current = null;
    onChange(sequenceRef.current.join(''));
  };

  const clearPattern = () => {
    sequenceRef.current = [];
    onChange('');
  };

  return (
    <div>
      <p id={`${id}-label`} className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
        Draw your pattern
      </p>
      <div
        ref={gridRef}
        role="group"
        aria-labelledby={`${id}-label`}
        className="relative mx-auto aspect-square w-full max-w-[17rem] touch-none select-none rounded-2xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPattern}
        onPointerCancel={finishPattern}
      >
        <svg aria-hidden="true" viewBox="0 0 300 300" className="pointer-events-none absolute inset-3 h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)]">
          {points.length > 1 && (
            <polyline
              points={points.map((point) => {
                const index = point - 1;
                return `${50 + (index % 3) * 100},${50 + Math.floor(index / 3) * 100}`;
              }).join(' ')}
              fill="none"
              stroke="currentColor"
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-emerald-500"
            />
          )}
        </svg>
        <div className="relative grid h-full grid-cols-3 grid-rows-3">
          {Array.from({ length: 9 }, (_, index) => {
            const point = index + 1;
            const selected = points.includes(point);
            return (
              <button
                key={point}
                type="button"
                aria-label={`Pattern point ${point}`}
                aria-pressed={selected}
                autoFocus={autoFocus && point === 1}
                disabled={disabled}
                onClick={(event) => {
                  if (event.detail === 0) {
                    appendPoint(point);
                  }
                }}
                className="z-10 flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-60"
              >
                <span className={`h-5 w-5 rounded-full border-2 transition-colors ${selected ? 'border-emerald-500 bg-emerald-500' : 'border-zinc-400 bg-white dark:border-zinc-500 dark:bg-zinc-800'}`} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-xs text-zinc-500">Connect at least 4 different points, or use the points with a keyboard.</p>
        <button
          type="button"
          onClick={clearPattern}
          disabled={disabled || !points.length}
          className="min-h-10 shrink-0 rounded-lg px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
