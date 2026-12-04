// Módulo de autenticação isolado
// ⚠️ ESTA É A VERSÃO DE TESTE - Substituir por Supabase Auth na produção
// Não usar em produção: senha única, sem hash, sem RLS, filtro apenas visual

import { TEST_PASSWORD } from './shared/constants';
import { isLocalMode, supabase } from './supabase/client';
import type { Account } from './supabase/types';

const STORAGE_KEY = 'studio_current_account';

function getLoginSlug(loginName: string): string {
  return loginName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

export interface AuthAccount extends Account {
  // Campos extras para UI
  isCurrentUser?: boolean;
}

/**
 * Autentica uma conta com a senha de teste
 */
export async function signIn(accountId: string, password: string): Promise<AuthAccount | null> {
  if (!isLocalMode) {
    const loginSlug = getLoginSlug(accountId);
    if (!loginSlug || loginSlug.length > 60) return null;
    const email = `${loginSlug}@login.powerstudio.app`;
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (authError || !authData.user) return null;

    const { data, error } = await supabase
      .from('accounts')
      .select('*')
      .eq('user_id', authData.user.id)
      .maybeSingle();
    if (error || !data) {
      await supabase.auth.signOut();
      return null;
    }

    const account: AuthAccount = {
      ...data,
      isCurrentUser: true,
    };
    setCurrentAccount(account);
    return account;
  }

  if (password !== TEST_PASSWORD) {
    return null;
  }

  const { data, error } = await supabase
    .from('accounts')
    .select('*')
    .eq('id', accountId)
    .single();

  if (error || !data) {
    return null;
  }

  const account: AuthAccount = {
    id: data.id,
    name: data.name,
    role: data.role,
    modality: data.modality ?? null,
    commission_pct: data.commission_pct,
    created_at: data.created_at,
    updated_at: data.updated_at,
    isCurrentUser: true,
  };

  setCurrentAccount(account);
  return account;
}

/**
 * Lista todas as contas (apenas Admin vê todas)
 */
export async function listAccounts(): Promise<Account[]> {
  const { data, error } = await supabase
    .from('accounts')
    .select('*')
    .order('role', { ascending: false }) // admin primeiro
    .order('name');

  if (error) {
    console.error('Erro ao listar contas:', error);
    return [];
  }

  return data || [];
}

/**
 * Cria nova conta de funcionário (apenas Admin)
 */
export async function createAccount(name: string, commissionPct: number, modality: 'pilates' | 'kick' = 'pilates'): Promise<Account | null> {
  const { data, error } = await supabase
    .from('accounts')
    .insert({
      name: name.trim(),
      role: 'employee',
      modality,
      commission_pct: commissionPct,
    })
    .select()
    .single();

  if (error) {
    console.error('Erro ao criar conta:', error);
    return null;
  }

  return data;
}

/**
 * Atualiza conta existente (apenas Admin)
 */
export async function updateAccount(id: string, updates: Partial<Pick<Account, 'name' | 'commission_pct' | 'modality'>>): Promise<Account | null> {
  const { data, error } = await supabase
    .from('accounts')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('Erro ao atualizar conta:', error);
    return null;
  }

  // Se for a conta atual, atualiza no localStorage
  const current = getCurrentAccount();
  if (current?.id === id && data) {
    setCurrentAccount({ ...current, ...data });
  }

  return data;
}

/**
 * Remove conta de funcionário (apenas Admin)
 */
export async function deleteAccount(id: string): Promise<boolean> {
  // Não permitir deletar a si mesmo
  const current = getCurrentAccount();
  if (current?.id === id) {
    return false;
  }

  const { error } = await supabase
    .from('accounts')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Erro ao deletar conta:', error);
    return false;
  }

  return true;
}

/**
 * Obtém a conta atual do localStorage
 */
export function getCurrentAccount(): AuthAccount | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch {
    // Ignora erro de parse
  }
  return null;
}

/**
 * Define a conta atual no localStorage
 */
export function setCurrentAccount(account: AuthAccount | null): void {
  if (account) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(account));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

/**
 * Faz logout
 */
export function signOut(): void {
  setCurrentAccount(null);
  if (!isLocalMode) {
    void supabase.auth.signOut();
  }
}

/**
 * Verifica se a conta atual é Admin
 */
export function isAdmin(): boolean {
  const account = getCurrentAccount();
  return account?.role === 'admin';
}

/**
 * Verifica se pode acessar dados de uma conta específica
 * Admin vê tudo; funcionário vê só o próprio
 */
export function canAccess(targetAccountId: string): boolean {
  const current = getCurrentAccount();
  if (!current) return false;
  if (current.role === 'admin') return true;
  return current.id === targetAccountId;
}

/**
 * Obtém o ID da conta atual para filtros de query
 */
export function getCurrentAccountId(): string | null {
  return getCurrentAccount()?.id ?? null;
}

/**
 * Obtém a % de comissão da conta atual
 */
export function getCurrentCommissionPct(): number {
  return getCurrentAccount()?.commission_pct ?? 0;
}