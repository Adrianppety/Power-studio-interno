import { useState, useEffect } from 'react';
import { useAuth } from '../../shared/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { listAccounts } from '../../auth';
import { Button, Card, Input } from '../../shared/components';
import { TEST_PASSWORD } from '../../shared/constants';
import { AlertTriangle, Shield, Users, Key } from 'lucide-react';
import { isLocalMode } from '../../supabase/client';

export function LoginPage() {
  const { account, isLoading, signIn } = useAuth();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [error, setError] = useState('');
  const [loadingAccountId, setLoadingAccountId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (isLoading) return;
    if (account?.role === 'admin') {
      navigate('/admin/dashboard', { replace: true });
    } else if (account) {
      navigate('/employee/schedule', { replace: true });
    }
  }, [account, isLoading, navigate]);

  // Carregar contas ao montar
  useEffect(() => {
    if (!isLocalMode) return;
    const loadAccounts = async () => {
      try {
        const data = await listAccounts();
        setAccounts(data);
      } catch (err) {
        console.error('Erro ao carregar contas:', err);
        setError('Erro ao carregar contas. Recarregue a página.');
      }
    };
    loadAccounts();
  }, []);

  const handleLogin = async (accountId: string, accountName: string) => {
    setError('');
    setLoadingAccountId(accountId);

    try {
      const account = await signIn(accountId, TEST_PASSWORD);
      if (!account) {
        setError(`Falha ao entrar na conta "${accountName}"`);
      } else {
        console.log('✅ Login OK, redirecionando...', account);
        // Redirecionar baseado no role
        if (account.role === 'admin') {
          navigate('/admin/dashboard');
        } else {
          navigate('/employee/schedule');
        }
      }
    } catch (err) {
      console.error('Erro no login:', err);
      setError('Erro inesperado. Tente novamente.');
    } finally {
      setLoadingAccountId(null);
    }
  };

  const handleSupabaseLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoadingAccountId('supabase');
    try {
      const loggedAccount = await signIn(email, password);
      if (!loggedAccount) {
        setError('E-mail ou senha inválidos.');
      } else if (loggedAccount.role === 'admin') {
        navigate('/admin/dashboard');
      } else {
        navigate('/employee/overview');
      }
    } finally {
      setLoadingAccountId(null);
    }
  };

  return (
    <div className="min-h-screen bg-surface-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {isLocalMode && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5 flex-shrink-0" />
              <div className="text-sm text-amber-800">
                <p className="font-medium">Modo offline</p>
                <p className="mt-1">Senha de teste única: <code className="bg-amber-100 px-1 rounded">{TEST_PASSWORD}</code></p>
              </div>
            </div>
          </div>
        )}

        <Card className="shadow-lg">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary-100 text-primary-600 mb-4">
              <Shield className="h-8 w-8" />
            </div>
            <h1 className="text-2xl font-bold text-surface-900">Studio Manager</h1>
            <p className="text-surface-500 mt-1">Pilates • Fisio • Karatê • Kickbox</p>
          </div>

          {error && (
            <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              {error}
            </div>
          )}

          {isLocalMode ? (
            <div className="space-y-3">
              {accounts.length === 0 ? (
                <div className="text-center py-8 text-surface-500">
                  <Users className="h-12 w-12 mx-auto mb-3 text-surface-300" />
                  <p>Nenhuma conta encontrada</p>
                </div>
              ) : (
                accounts.map((acc) => (
                  <Button
                    key={acc.id}
                    variant={acc.role === 'admin' ? 'primary' : 'secondary'}
                    className="w-full justify-start gap-3 text-left"
                    size="lg"
                    loading={loadingAccountId === acc.id}
                    onClick={() => handleLogin(acc.id, acc.name)}
                    disabled={loadingAccountId !== null && loadingAccountId !== acc.id}
                  >
                    <div className="flex-1 text-left">
                      <p className="font-medium">{acc.name}</p>
                      <p className="text-xs text-surface-500">
                        {acc.role === 'admin' ? 'Administrador (acesso total)' : 'Professor'}
                      </p>
                    </div>
                    <Key className="h-5 w-5 text-surface-400" />
                  </Button>
                ))
              )}
            </div>
          ) : (
            <form onSubmit={handleSupabaseLogin} className="space-y-4">
              <Input
                label="E-mail"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
                autoFocus
              />
              <Input
                label="Senha"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
              <Button type="submit" className="w-full" loading={loadingAccountId === 'supabase'}>
                Entrar
              </Button>
            </form>
          )}

          <div className="mt-6 pt-6 border-t border-surface-200 text-center text-xs text-surface-500">
            <p>{isLocalMode ? 'Dados salvos neste navegador (modo offline)' : 'Acesso protegido pelo Supabase Auth'}</p>
          </div>
        </Card>
      </div>
    </div>
  );
}