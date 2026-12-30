-- ==============================================================================
-- SD-Ledger: Production Database Schema with Row-Level Security (RLS)
-- Copy and run this script in your Supabase SQL Editor:
-- Dashboard -> SQL Editor -> New Query -> Paste & Run
-- ==============================================================================

-- 1. Enable UUID Extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. ACCOUNTS TABLE (Multiple personal bank accounts per user)
CREATE TABLE IF NOT EXISTS public.accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    opening_balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    opening_date DATE NOT NULL DEFAULT CURRENT_DATE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    account_index SMALLINT NOT NULL DEFAULT 1,
    bank_color TEXT DEFAULT '#059669',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. TRANSACTIONS TABLE (Atomic transfers, expenses, and incomes)
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('EXPENSE', 'INCOME', 'TRANSFER')),
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    transaction_date DATE NOT NULL,
    transaction_time TEXT NOT NULL DEFAULT '00:00',
    from_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
    to_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
    category TEXT NOT NULL,
    description TEXT,
    is_deleted BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. RECONCILIATIONS TABLE (Bank statement reconciliation check-ins)
CREATE TABLE IF NOT EXISTS public.reconciliations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    reconciled_date DATE NOT NULL DEFAULT CURRENT_DATE,
    actual_bank_balance NUMERIC(14, 2) NOT NULL,
    calculated_balance NUMERIC(14, 2) NOT NULL,
    difference NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. AUDIT LOGS TABLE (Full transaction audit trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. FINANCIAL NOTES TABLE (Smart sticky notes, friend dues, reminders)
CREATE TABLE IF NOT EXISTS public.financial_notes (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL DEFAULT 'REMINDER',
    amount NUMERIC(12, 2),
    original_amount NUMERIC(12, 2),
    payment_history JSONB DEFAULT '[]'::jsonb,
    phone_number TEXT,
    due_date DATE,
    card_color TEXT NOT NULL DEFAULT 'yellow',
    is_pinned BOOLEAN NOT NULL DEFAULT false,
    is_resolved BOOLEAN NOT NULL DEFAULT false,
    is_written_off BOOLEAN NOT NULL DEFAULT false,
    written_off_amount NUMERIC(12, 2),
    written_off_reason TEXT,
    resolved_at TIMESTAMPTZ,
    resolved_transaction_id TEXT,
    linked_transaction_id TEXT,
    is_deleted BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe migrations for existing financial_notes tables (partial settlements, linked transactions, soft deletes & WhatsApp contact):
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS original_amount NUMERIC(12, 2);
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS payment_history JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS linked_transaction_id TEXT;
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS is_written_off BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS written_off_amount NUMERIC(12, 2);
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS written_off_reason TEXT;

-- ------------------------------------------------------------------------------
-- INDEXES FOR MAXIMUM QUERY PERFORMANCE & INTEGRITY
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_accounts_user ON public.accounts(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_user_display_name_unique ON public.accounts(user_id, lower(trim(display_name))) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON public.transactions(user_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_from_acc ON public.transactions(from_account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_to_acc ON public.transactions(to_account_id);
CREATE INDEX IF NOT EXISTS idx_reconciliations_user_acc ON public.reconciliations(user_id, account_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON public.audit_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_financial_notes_user ON public.financial_notes(user_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- ENABLE ROW LEVEL SECURITY (RLS) ON ALL TABLES
-- Guarantees users can NEVER access another user's records under any circumstance
-- ------------------------------------------------------------------------------
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_notes ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- RLS POLICIES FOR ACCOUNTS
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own accounts" ON public.accounts;
CREATE POLICY "Users can view their own accounts"
    ON public.accounts FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own accounts" ON public.accounts;
CREATE POLICY "Users can create their own accounts"
    ON public.accounts FOR INSERT
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own accounts" ON public.accounts;
CREATE POLICY "Users can update their own accounts"
    ON public.accounts FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own accounts" ON public.accounts;
CREATE POLICY "Users can delete their own accounts"
    ON public.accounts FOR DELETE
    USING (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- RLS POLICIES FOR TRANSACTIONS
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own transactions" ON public.transactions;
CREATE POLICY "Users can view their own transactions"
    ON public.transactions FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own transactions" ON public.transactions;
CREATE POLICY "Users can create their own transactions"
    ON public.transactions FOR INSERT
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own transactions" ON public.transactions;
CREATE POLICY "Users can update their own transactions"
    ON public.transactions FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own transactions" ON public.transactions;
CREATE POLICY "Users can delete their own transactions"
    ON public.transactions FOR DELETE
    USING (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- RLS POLICIES FOR RECONCILIATIONS
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own reconciliations" ON public.reconciliations;
CREATE POLICY "Users can view their own reconciliations"
    ON public.reconciliations FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own reconciliations" ON public.reconciliations;
CREATE POLICY "Users can create their own reconciliations"
    ON public.reconciliations FOR INSERT
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own reconciliations" ON public.reconciliations;
CREATE POLICY "Users can update their own reconciliations"
    ON public.reconciliations FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own reconciliations" ON public.reconciliations;
CREATE POLICY "Users can delete their own reconciliations"
    ON public.reconciliations FOR DELETE
    USING (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- RLS POLICIES FOR AUDIT LOGS
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own audit logs" ON public.audit_logs;
CREATE POLICY "Users can view their own audit logs"
    ON public.audit_logs FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own audit logs" ON public.audit_logs;
CREATE POLICY "Users can insert their own audit logs"
    ON public.audit_logs FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- RLS POLICIES FOR FINANCIAL NOTES
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own financial notes" ON public.financial_notes;
CREATE POLICY "Users can view their own financial notes"
    ON public.financial_notes FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own financial notes" ON public.financial_notes;
CREATE POLICY "Users can create their own financial notes"
    ON public.financial_notes FOR INSERT
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own financial notes" ON public.financial_notes;
CREATE POLICY "Users can update their own financial notes"
    ON public.financial_notes FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own financial notes" ON public.financial_notes;
CREATE POLICY "Users can delete their own financial notes"
    ON public.financial_notes FOR DELETE
    USING (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- AUTO-UPDATE UPDATED_AT TRIGGER
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_accounts_updated_at ON public.accounts;
CREATE TRIGGER tr_accounts_updated_at
    BEFORE UPDATE ON public.accounts
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_transactions_updated_at ON public.transactions;
CREATE TRIGGER tr_transactions_updated_at
    BEFORE UPDATE ON public.transactions
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS tr_financial_notes_updated_at ON public.financial_notes;
CREATE TRIGGER tr_financial_notes_updated_at
    BEFORE UPDATE ON public.financial_notes
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- STORAGE OPTIMIZATION & AUTO-CLEANUP STRATEGIES
-- ------------------------------------------------------------------------------

-- 1. AUTOMATIC AUDIT TRAIL LIMIT (Capped to latest 50 events per user)
CREATE OR REPLACE FUNCTION public.prune_user_audit_logs()
RETURNS TRIGGER AS $$
BEGIN
    DELETE FROM public.audit_logs
    WHERE id IN (
        SELECT id FROM public.audit_logs
        WHERE user_id = NEW.user_id
        ORDER BY created_at DESC
        OFFSET 50
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_prune_audit_logs ON public.audit_logs;
CREATE TRIGGER tr_prune_audit_logs
    AFTER INSERT ON public.audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.prune_user_audit_logs();

-- 2. MAINTENANCE PROCEDURE: CLEAN UP COMPLETED NOTES (5-Day Retention Timeline)
CREATE OR REPLACE FUNCTION public.cleanup_expired_resolved_notes()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.financial_notes
    WHERE is_resolved = true
      AND COALESCE(is_written_off, false) = false
      AND (
        (resolved_at IS NOT NULL AND resolved_at < NOW() - INTERVAL '5 days')
        OR (resolved_at IS NULL AND updated_at < NOW() - INTERVAL '5 days')
      );
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- 3. MAINTENANCE PROCEDURE: PURGE TRANSACTIONS OLDER THAN 6 MONTHS
CREATE OR REPLACE FUNCTION public.cleanup_transactions_older_than_6_months()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.transactions
    WHERE transaction_date < (CURRENT_DATE - INTERVAL '6 months');
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- 4. MAINTENANCE PROCEDURE: PURGE SOFT-DELETED TOMBSTONES OLDER THAN 30 DAYS
CREATE OR REPLACE FUNCTION public.cleanup_soft_deleted_transactions()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.transactions
    WHERE is_deleted = true
      AND updated_at < (NOW() - INTERVAL '30 days');
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- ==============================================================================
-- 5. USER PROFILES & ROLE-BASED ACCESS (ADMIN CONTROL)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    role TEXT NOT NULL DEFAULT 'user',
    is_blocked BOOLEAN NOT NULL DEFAULT false,
    upi_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Extended columns on financial_notes for WhatsApp reminders & partial settlements
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS original_amount NUMERIC(15,2);
ALTER TABLE public.financial_notes ADD COLUMN IF NOT EXISTS payment_history JSONB;

-- Extended columns on user_profiles for UPI and contacts
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS upi_id TEXT;
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS saved_contacts JSONB;

-- ==============================================================================
-- 6. USER SAVED CONTACTS (CROSS-DEVICE CLOUD SYNC)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_contacts (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.user_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own contacts" ON public.user_contacts;
CREATE POLICY "Users can manage own contacts"
ON public.user_contacts
FOR ALL
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);


ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- Allow users to read their own profile, admin deysagar1999@gmail.com can read all profiles
DROP POLICY IF EXISTS "Users can read own profile or admin can read all" ON public.user_profiles;
CREATE POLICY "Users can read own profile or admin can read all"
ON public.user_profiles
FOR SELECT
USING (
    auth.uid() = id
    OR (auth.jwt() ->> 'email') = 'deysagar1999@gmail.com'
);

-- Admin deysagar1999@gmail.com can manage all profiles
DROP POLICY IF EXISTS "Admin full control on user profiles" ON public.user_profiles;
CREATE POLICY "Admin full control on user profiles"
ON public.user_profiles
FOR ALL
USING (
    (auth.jwt() ->> 'email') = 'deysagar1999@gmail.com'
    OR auth.uid() = id
);

-- Automatically create or update public.user_profiles whenever an auth.users record is created
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.user_profiles (id, email, full_name, role, is_blocked)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        CASE WHEN lower(NEW.email) = 'deysagar1999@gmail.com' THEN 'admin' ELSE 'user' END,
        COALESCE((NEW.raw_user_meta_data->>'is_blocked')::boolean, false)
    )
    ON CONFLICT (id) DO UPDATE
    SET
        email = EXCLUDED.email,
        full_name = EXCLUDED.full_name,
        updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


