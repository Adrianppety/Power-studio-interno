// Hook e Context para gerenciamento de estado de autenticação
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { getCurrentAccount, signOut as authSignOut, signIn as authSignIn, type AuthAccount } from '../../auth';
import { isLocalMode, supabase } from '../../supabase/client';

interface AuthContextType {
  account: AuthAccount | null;
  isLoading: boolean;
  signIn: (accountId: string, password: string) => Promise<AuthAccount | null>;
  signOut: () => void;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AuthAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Carregar conta do localStorage na inicialização
  useEffect(() => {
    const stored = getCurrentAccount();
    setAccount(stored);
    setIsLoading(false);

    if (isLocalMode) return;

    void supabase.auth.getSession().then(async ({ data }: { data: { session: { user: { id: string } } | null } }) => {
      const userId = data.session?.user.id;
      if (!userId) {
        setAccount(null);
        setIsLoading(false);
        return;
      }
      const { data: accountData, error } = await supabase
        .from('accounts')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (!error && accountData) {
        const authAccount: AuthAccount = { ...accountData, isCurrentUser: true };
        setAccount(authAccount);
        localStorage.setItem('studio_current_account', JSON.stringify(authAccount));
      } else {
        setAccount(null);
      }
      setIsLoading(false);
    });

    const { data } = supabase.auth.onAuthStateChange((event: string) => {
      if (event === 'SIGNED_OUT') {
        authSignOut();
        setAccount(null);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signIn = async (accountId: string, password: string) => {
    const loggedAccount = await authSignIn(accountId, password);
    if (loggedAccount) {
      setAccount(loggedAccount);
    }
    return loggedAccount;
  };

  const signOut = () => {
    authSignOut();
    setAccount(null);
  };

  const refreshAccount = async () => {
    const stored = getCurrentAccount();
    setAccount(stored);
  };

  return (
    <AuthContext.Provider value={{ account, isLoading, signIn, signOut, refreshAccount }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider');
  }
  return context;
}

// Hook para verificar permissão de Admin
export function useIsAdmin(): boolean {
  const { account } = useAuth();
  return account?.role === 'admin';
}

// Hook para obter ID da conta atual
export function useCurrentAccountId(): string | null {
  const { account } = useAuth();
  return account?.id ?? null;
}