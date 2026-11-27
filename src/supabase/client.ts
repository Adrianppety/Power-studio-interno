// Cliente Supabase singleton com fallback para localStorage (modo offline)
// Se VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY não estiverem definidos, usa localClient.ts

import { createClient } from '@supabase/supabase-js';
import { localSupabase, seedIfEmpty, seedNovember2026Simulation } from './localClient';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const USE_LOCAL = !supabaseUrl || !supabaseAnonKey;

if (USE_LOCAL) {
  console.log('🔧 Modo OFFLINE ativado — usando localStorage (localClient.ts)');
  seedIfEmpty(); // Garante seed inicial
  if (import.meta.env.DEV) seedNovember2026Simulation();
} else {
  console.log('☁️ Modo ONLINE — conectando ao Supabase');
}

// Cliente unificado: usa Supabase real se configurado, senão localStorage
// Tipado como `any` para evitar conflitos de tipos entre as duas implementações
export const supabase = (USE_LOCAL
  ? localSupabase
  : createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })) as any;

// Helper para erros padronizados
export function handleSupabaseError(error: Error | null, context: string): never {
  if (error) {
    console.error(`[Supabase Error] ${context}:`, error);
    throw new Error(`${context}: ${error.message}`);
  }
  throw new Error(`${context}: Erro desconhecido`);
}

// Helpers de query comuns
export const from = supabase.from.bind(supabase);

// Flag para saber se está em modo local
export const isLocalMode = USE_LOCAL;