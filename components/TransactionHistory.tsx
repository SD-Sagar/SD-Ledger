'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useLedger } from '../context/LedgerContext';
import { Transaction } from '../lib/types';
import { formatINR, formatDisplayDate, formatDisplayDateTime, getTodayKolkata, getSixMonthsAgoKolkata } from '../lib/utils/formatters';
import { TRANSACTION_HISTORY_MONTHS_LIMIT } from '../lib/constants';
import {
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRightLeft,
  Edit2,
  Trash2,
  Eye,
  X,
  AlertTriangle,
  Building2,
  CloudCheck,
  CloudOff,
  Download,
  FileSpreadsheet,
} from 'lucide-react';

interface TransactionHistoryProps {
  onEditTransaction: (tx: Transaction) => void;
  onOpenMonthlyReport?: () => void;
}

type DateFilterPreset = 'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month' | 'custom';
type TypeFilter = 'ALL' | 'EXPENSE' | 'INCOME' | 'TRANSFER';

export function TransactionHistory({
  onEditTransaction,
  onOpenMonthlyReport,
}: TransactionHistoryProps) {
  const { transactions, accounts, deleteTransaction, exportCSV } = useLedger();

  // Search and Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('this_month');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [accountFilter, setAccountFilter] = useState<string>('ALL');

  // Modal states
  const [inspectTx, setInspectTx] = useState<Transaction | null>(null);
  const [deleteTargetTx, setDeleteTargetTx] = useState<Transaction | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Map of account id -> display name
  const accountMap = useMemo(() => {
    const map = new Map<string, string>();
    accounts.forEach((a) => map.set(a.id, a.display_name));
    return map;
  }, [accounts]);

  const [todayStr, setTodayStr] = useState('');
  const sixMonthsAgoStr = useMemo(() => getSixMonthsAgoKolkata(), []);

  useEffect(() => {
    setTodayStr(getTodayKolkata());
  }, []);

  // Compute date range based on preset (strictly bounded to max 6 months)
  const dateRangeBounds = useMemo(() => {
    if (!todayStr) return { start: sixMonthsAgoStr, end: '' };
    const parts = todayStr.split('-').map(Number);
    const today = new Date(parts[0], parts[1] - 1, parts[2]);

    const formatYMD = (d: Date) => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    switch (datePreset) {
      case 'today':
        return { start: todayStr, end: todayStr };

      case 'yesterday': {
        const yest = new Date(today);
        yest.setDate(yest.getDate() - 1);
        const yestStr = formatYMD(yest);
        return { start: yestStr, end: yestStr };
      }

      case 'this_week': {
        const dayOfWeek = today.getDay(); // 0 is Sunday
        const monday = new Date(today);
        const diff = (dayOfWeek === 0 ? -6 : 1) - dayOfWeek;
        monday.setDate(monday.getDate() + diff);
        return { start: formatYMD(monday), end: todayStr };
      }

      case 'this_month': {
        const firstDay = `${todayStr.substring(0, 7)}-01`;
        const lastDayMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
        return { start: firstDay, end: formatYMD(lastDayMonth) };
      }

      case 'last_month': {
        const prevMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        const lastDayPrevMonth = new Date(today.getFullYear(), today.getMonth(), 0);
        return {
          start: formatYMD(prevMonthDate),
          end: formatYMD(lastDayPrevMonth),
        };
      }

      case 'custom': {
        const effectiveStart = customStartDate && customStartDate > sixMonthsAgoStr ? customStartDate : sixMonthsAgoStr;
        return { start: effectiveStart, end: customEndDate };
      }

      case 'all':
      default:
        // Capped to the 6-month limit (from 6 months ago onwards)
        return { start: sixMonthsAgoStr, end: '' };
    }
  }, [datePreset, todayStr, sixMonthsAgoStr, customStartDate, customEndDate]);

  // Filter transactions
  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (t.is_deleted) return false;

      // 6-Month Hard Limit: entries older than 6 months are excluded
      if (t.transaction_date < sixMonthsAgoStr) return false;

      // Type filter
      if (typeFilter !== 'ALL' && t.type !== typeFilter) {
        return false;
      }

      // Account filter
      if (accountFilter !== 'ALL') {
        if (t.from_account_id !== accountFilter && t.to_account_id !== accountFilter) {
          return false;
        }
      }

      // Date range filter
      if (dateRangeBounds.start && t.transaction_date < dateRangeBounds.start) {
        return false;
      }
      if (dateRangeBounds.end && t.transaction_date > dateRangeBounds.end) {
        return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const fromName = t.from_account_id ? accountMap.get(t.from_account_id)?.toLowerCase() || '' : '';
        const toName = t.to_account_id ? accountMap.get(t.to_account_id)?.toLowerCase() || '' : '';
        const desc = (t.description || '').toLowerCase();
        const cat = (t.category || '').toLowerCase();
        const amtStr = t.amount.toString();

        if (
          !fromName.includes(query) &&
          !toName.includes(query) &&
          !desc.includes(query) &&
          !cat.includes(query) &&
          !amtStr.includes(query)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [transactions, typeFilter, accountFilter, dateRangeBounds, searchTerm, accountMap]);

  // Calculations for filtered range
  const filteredStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfers = 0;

    for (const t of filteredTransactions) {
      if (t.type === 'INCOME') income += t.amount;
      if (t.type === 'EXPENSE') expense += t.amount;
      if (t.type === 'TRANSFER') transfers += t.amount;
    }

    return { income, expense, transfers, count: filteredTransactions.length };
  }, [filteredTransactions]);

  // Handle Delete
  const handleConfirmDelete = async () => {
    if (!deleteTargetTx) return;
    setIsDeleting(true);
    await deleteTransaction(deleteTargetTx.id);
    setIsDeleting(false);
    setDeleteTargetTx(null);
  };

  return (
    <div className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 sm:p-6 shadow-xl dark:shadow-2xl text-zinc-900 dark:text-zinc-100 transition-colors duration-200">
      {/* Top Header & Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-100 dark:border-zinc-800">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
            <span>Transaction Ledger & History</span>
            <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-xs font-mono text-zinc-600 dark:text-zinc-300">
              {filteredStats.count} entries
            </span>
            <span className="rounded-full bg-teal-500/10 text-teal-700 dark:text-teal-400 border border-teal-500/20 px-2 py-0.5 text-[10px] font-semibold">
              Past 6 Months
            </span>
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Searchable history bounded to the past 6 months to maintain ultra-fast cloud synchronization
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          {onOpenMonthlyReport && (
            <button
              type="button"
              onClick={onOpenMonthlyReport}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-emerald-500/50 hover:bg-zinc-200 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-white transition-all shadow-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Monthly Report</span>
            </button>
          )}

          <button
            type="button"
            onClick={exportCSV}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-emerald-500/50 hover:bg-zinc-200 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-white transition-all shadow-xs"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="mt-4 space-y-3">
        {/* Row 1: Search Bar & Account Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-zinc-400 dark:text-zinc-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by note, category, account, or amount..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 py-2 pl-10 pr-4 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:border-emerald-500 focus:outline-none transition-colors"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-2.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div>
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 py-2 px-3 text-xs text-zinc-900 dark:text-white focus:border-emerald-500 focus:outline-none transition-colors"
            >
              <option value="ALL">All Accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.display_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Type Filter Chips & Date Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Type filters */}
          <div className="w-full sm:w-auto grid grid-cols-4 sm:flex items-center gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 p-1 border border-zinc-200 dark:border-zinc-800 text-xs font-medium">
            <button
              onClick={() => setTypeFilter('ALL')}
              className={`px-2 sm:px-3 py-1 rounded-lg text-center transition-colors ${
                typeFilter === 'ALL'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <span className="sm:hidden">All</span>
              <span className="hidden sm:inline">All Types</span>
            </button>
            <button
              onClick={() => setTypeFilter('EXPENSE')}
              className={`px-2 sm:px-3 py-1 rounded-lg transition-colors flex items-center justify-center gap-1 ${
                typeFilter === 'EXPENSE'
                  ? 'bg-rose-50 dark:bg-rose-600/30 text-rose-700 dark:text-rose-300 font-semibold border border-rose-200 dark:border-rose-500/30'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <ArrowUpRight className="h-3 w-3 text-rose-500 dark:text-rose-400 shrink-0" />
              <span className="sm:hidden">Expense</span>
              <span className="hidden sm:inline">Expenses</span>
            </button>
            <button
              onClick={() => setTypeFilter('INCOME')}
              className={`px-2 sm:px-3 py-1 rounded-lg transition-colors flex items-center justify-center gap-1 ${
                typeFilter === 'INCOME'
                  ? 'bg-emerald-50 dark:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-500/30'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <ArrowDownLeft className="h-3 w-3 text-emerald-500 dark:text-emerald-400 shrink-0" />
              <span>Income</span>
            </button>
            <button
              onClick={() => setTypeFilter('TRANSFER')}
              className={`px-2 sm:px-3 py-1 rounded-lg transition-colors flex items-center justify-center gap-1 ${
                typeFilter === 'TRANSFER'
                  ? 'bg-indigo-50 dark:bg-indigo-600/30 text-indigo-700 dark:text-indigo-300 font-semibold border border-indigo-200 dark:border-indigo-500/30'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <ArrowRightLeft className="h-3 w-3 text-indigo-500 dark:text-indigo-400 shrink-0" />
              <span className="sm:hidden">Transfer</span>
              <span className="hidden sm:inline">Transfers</span>
            </button>
          </div>

          {/* Date presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-500 hidden md:inline">Date:</span>
            {(
              [
                { id: 'this_month', label: 'This Month' },
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'this_week', label: 'This Week' },
                { id: 'last_month', label: 'Last Month' },
                { id: 'all', label: 'Last 6 Months' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                onClick={() => setDatePreset(p.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  datePreset === p.id
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/30 font-semibold'
                    : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Date Range Row */}
        {datePreset === 'custom' && (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">From (Min 6M):</span>
              <input
                type="date"
                min={sixMonthsAgoStr}
                max={todayStr}
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1 text-xs text-zinc-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">To:</span>
              <input
                type="date"
                min={sixMonthsAgoStr}
                max={todayStr}
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1 text-xs text-zinc-900 dark:text-white"
              />
            </div>
          </div>
        )}

        {/* Filter Summary Stats Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/40 border border-zinc-200 dark:border-zinc-800/80 text-xs">
          <div className="flex items-center gap-4">
            <div>
              <span className="text-zinc-500 text-[11px] block">Period Expenses</span>
              <span className="text-rose-600 dark:text-rose-400 font-bold font-mono">
                {formatINR(filteredStats.expense)}
              </span>
            </div>
            <div className="border-l border-zinc-200 dark:border-zinc-800 pl-4">
              <span className="text-zinc-500 text-[11px] block">Period Income</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold font-mono">
                {formatINR(filteredStats.income)}
              </span>
            </div>
            <div className="border-l border-zinc-200 dark:border-zinc-800 pl-4">
              <span className="text-zinc-500 text-[11px] block">Transfers</span>
              <span className="text-indigo-600 dark:text-indigo-400 font-bold font-mono">
                {formatINR(filteredStats.transfers)}
              </span>
            </div>
          </div>

          <div className="text-right">
            <span className="text-zinc-500 text-[11px] block">Net Period Flow</span>
            <span
              className={`font-bold font-mono ${
                filteredStats.income - filteredStats.expense >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatINR(filteredStats.income - filteredStats.expense, true)}
            </span>
          </div>
        </div>
      </div>

      {/* Transactions List */}
      <div className="mt-5 max-h-[60vh] sm:max-h-[540px] overflow-y-auto overscroll-contain pr-1.5 space-y-2.5 print:max-h-none print:overflow-visible">
        {filteredTransactions.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/20 py-16 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-500 mb-3">
              <Filter className="h-6 w-6" />
            </div>
            <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              No transactions found
            </h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              No records match your selected filters or search query. Try expanding your date range or clearing search.
            </p>
          </div>
        ) : (
          filteredTransactions.map((tx) => {
            const fromName = tx.from_account_id ? accountMap.get(tx.from_account_id) || 'Account' : '';
            const toName = tx.to_account_id ? accountMap.get(tx.to_account_id) || 'Account' : '';

            return (
              <div
                key={tx.id}
                className="group relative flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-zinc-950 p-4 transition-all hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-md"
              >
                {/* Left: Type Icon & Details */}
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  {/* Type Icon */}
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl p-2.5 transition-transform group-hover:scale-105 ${
                      tx.type === 'EXPENSE'
                        ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/30'
                        : tx.type === 'INCOME'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/30'
                        : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 ring-1 ring-indigo-500/30'
                    }`}
                  >
                    {tx.type === 'EXPENSE' && <ArrowUpRight className="h-5 w-5 stroke-[2.5]" />}
                    {tx.type === 'INCOME' && <ArrowDownLeft className="h-5 w-5 stroke-[2.5]" />}
                    {tx.type === 'TRANSFER' && <ArrowRightLeft className="h-5 w-5 stroke-[2.5]" />}
                  </div>

                  {/* Info Column */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                        {tx.type === 'TRANSFER' ? 'Account Transfer' : tx.category}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider border ${
                          tx.type === 'EXPENSE'
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60'
                            : tx.type === 'INCOME'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                            : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900/60'
                        }`}
                      >
                        {tx.type}
                      </span>
                    </div>

                    {/* Account Relationship Badges */}
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 mt-1 flex-wrap">
                      <Building2 className="h-3 w-3 text-zinc-400 shrink-0" />
                      {tx.type === 'EXPENSE' && (
                        <span>
                          From <span className="font-semibold text-zinc-800 dark:text-zinc-200 rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[11px] border border-zinc-200/80 dark:border-zinc-800">{fromName}</span>
                        </span>
                      )}
                      {tx.type === 'INCOME' && (
                        <span>
                          Into <span className="font-semibold text-zinc-800 dark:text-zinc-200 rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[11px] border border-zinc-200/80 dark:border-zinc-800">{toName}</span>
                        </span>
                      )}
                      {tx.type === 'TRANSFER' && (
                        <span className="flex items-center gap-1">
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200 rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[11px] border border-zinc-200/80 dark:border-zinc-800">{fromName}</span>
                          <span className="text-zinc-400">&rarr;</span>
                          <span className="font-semibold text-zinc-800 dark:text-zinc-200 rounded-md bg-zinc-100 dark:bg-zinc-900 px-1.5 py-0.5 text-[11px] border border-zinc-200/80 dark:border-zinc-800">{toName}</span>
                        </span>
                      )}
                    </div>

                    {/* Date and Description */}
                    <div className="flex items-center gap-2.5 text-[11px] text-zinc-400 dark:text-zinc-500 mt-1">
                      <span>{formatDisplayDate(tx.transaction_date)} {tx.transaction_time || ''}</span>
                      {tx.description && (
                        <span className="truncate max-w-[180px] sm:max-w-xs text-zinc-600 dark:text-zinc-300 italic">
                          &ldquo;{tx.description}&rdquo;
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Amount & Actions */}
                <div className="flex items-center justify-between sm:justify-end gap-3.5 border-t sm:border-t-0 pt-2.5 sm:pt-0 border-zinc-100 dark:border-zinc-900">
                  <div className="text-left sm:text-right">
                    <span
                      className={`text-lg sm:text-xl font-extrabold font-mono tracking-tight ${
                        tx.type === 'EXPENSE'
                          ? 'text-rose-600 dark:text-rose-400'
                          : tx.type === 'INCOME'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      {tx.type === 'EXPENSE' && '- '}
                      {tx.type === 'INCOME' && '+ '}
                      {formatINR(tx.amount)}
                    </span>
                    <div className="flex items-center gap-1 justify-start sm:justify-end text-[10px]">
                      {tx.sync_status === 'pending' ? (
                        <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1 font-medium">
                          <CloudOff className="h-3 w-3" /> Offline Cached
                        </span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                          <CloudCheck className="h-3 w-3" /> Cloud Synced
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions (Inspect, Edit, Delete) */}
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setInspectTx(tx)}
                      title="Inspect Entry"
                      className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-white transition-colors"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onEditTransaction(tx)}
                      title="Edit Entry"
                      className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTargetTx(tx)}
                      title="Delete Entry"
                      className="rounded-lg p-2 text-zinc-400 hover:bg-rose-50 dark:hover:bg-zinc-800 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* INSPECT DETAILS MODAL */}
      {inspectTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-md rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 shadow-2xl space-y-4 text-zinc-900 dark:text-zinc-100">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
                <Eye className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Transaction Inspection
              </h3>
              <button
                onClick={() => setInspectTx(null)}
                className="rounded-lg p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                <span className="text-zinc-500">Transaction ID (UUID):</span>
                <span className="font-mono text-zinc-700 dark:text-zinc-300 text-[11px]">{inspectTx.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                <span className="text-zinc-500">Type:</span>
                <span className="font-bold text-zinc-900 dark:text-white">{inspectTx.type}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                <span className="text-zinc-500">Amount:</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatINR(inspectTx.amount)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                <span className="text-zinc-500">Category / Source:</span>
                <span className="text-zinc-900 dark:text-white">{inspectTx.category}</span>
              </div>
              {inspectTx.from_account_id && (
                <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                  <span className="text-zinc-500">Deducted From:</span>
                  <span className="text-zinc-900 dark:text-white font-medium">{accountMap.get(inspectTx.from_account_id)}</span>
                </div>
              )}
              {inspectTx.to_account_id && (
                <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                  <span className="text-zinc-500">Deposited To:</span>
                  <span className="text-zinc-900 dark:text-white font-medium">{accountMap.get(inspectTx.to_account_id)}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                <span className="text-zinc-500">Transaction Date:</span>
                <span className="text-zinc-900 dark:text-white">{formatDisplayDate(inspectTx.transaction_date)} at {inspectTx.transaction_time}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-100 dark:border-zinc-900">
                <span className="text-zinc-500">Entry Created At:</span>
                <span className="text-zinc-900 dark:text-white">{formatDisplayDateTime(inspectTx.created_at)}</span>
              </div>
              {inspectTx.description && (
                <div className="py-1">
                  <span className="text-zinc-500 block mb-1">Description:</span>
                  <p className="rounded-lg bg-zinc-50 dark:bg-zinc-900 p-2.5 text-zinc-700 dark:text-zinc-300 italic">
                    &ldquo;{inspectTx.description}&rdquo;
                  </p>
                </div>
              )}
            </div>

            <button
              onClick={() => setInspectTx(null)}
              className="w-full rounded-xl bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-white transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE MODAL */}
      {deleteTargetTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-sm rounded-3xl border border-rose-300 dark:border-rose-900/60 bg-white dark:bg-zinc-950 p-6 shadow-2xl space-y-4 text-zinc-900 dark:text-zinc-100">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900/80">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-white">Delete Transaction?</h3>
                <p className="text-xs text-rose-600 dark:text-rose-300/80">This action cannot be undone.</p>
              </div>
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              Are you sure you want to delete this {deleteTargetTx.type.toLowerCase()} of{' '}
              <strong className="text-zinc-900 dark:text-white font-mono">{formatINR(deleteTargetTx.amount)}</strong>?
              Calculated balances for affected accounts will be atomically updated.
            </p>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white shadow-md hover:bg-rose-500 transition-colors disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTargetTx(null)}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
