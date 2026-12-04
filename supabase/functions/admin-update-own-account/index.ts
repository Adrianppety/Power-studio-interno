import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function getLoginSlug(loginName: string): string {
  return loginName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const authorization = request.headers.get('Authorization') ?? '';
    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: callerUser, error: callerAuthError } = await caller.auth.getUser();
    if (callerAuthError || !callerUser.user) {
      return new Response(JSON.stringify({ error: 'Não autenticado.' }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: account, error: accountError } = await admin
      .from('accounts')
      .select('id,name,login_name,email,role')
      .eq('user_id', callerUser.user.id)
      .single();
    if (accountError || account?.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Apenas a administradora pode alterar as próprias credenciais.' }), {
        status: 403,
        headers: corsHeaders,
      });
    }

    const body = await request.json();
    const name = String(body.name ?? '').trim();
    const loginName = getLoginSlug(String(body.login_name ?? ''));
    const password = typeof body.password === 'string' ? body.password : '';
    if (!name || !loginName || loginName.length > 60 || (password && password.length < 6)) {
      return new Response(JSON.stringify({ error: 'Informe um nome válido e uma nova senha com pelo menos 6 caracteres.' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const { data: conflictingAccount, error: conflictError } = await admin
      .from('accounts')
      .select('id')
      .eq('login_name', loginName)
      .neq('id', account.id)
      .maybeSingle();
    if (conflictError) {
      return new Response(JSON.stringify({ error: conflictError.message }), {
        status: 400,
        headers: corsHeaders,
      });
    }
    if (conflictingAccount) {
      return new Response(JSON.stringify({ error: 'Esse nome de acesso já está em uso.' }), {
        status: 409,
        headers: corsHeaders,
      });
    }

    const email = `${loginName}@login.powerstudio.app`;
    const { data: updatedAccount, error: updateAccountError } = await admin
      .from('accounts')
      .update({
        name,
        login_name: loginName,
        email,
        updated_at: new Date().toISOString(),
      })
      .eq('id', account.id)
      .select()
      .single();
    if (updateAccountError) {
      return new Response(JSON.stringify({ error: updateAccountError.message }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const authUpdates: { email: string; email_confirm: boolean; password?: string } = {
      email,
      email_confirm: true,
    };
    if (password) authUpdates.password = password;

    const { error: authUpdateError } = await admin.auth.admin.updateUserById(
      callerUser.user.id,
      authUpdates,
    );
    if (authUpdateError) {
      const { error: rollbackError } = await admin
        .from('accounts')
        .update({
          name: account.name,
          login_name: account.login_name,
          email: account.email,
          updated_at: new Date().toISOString(),
        })
        .eq('id', account.id);
      const message = rollbackError
        ? `${authUpdateError.message}. Não foi possível restaurar a conta: ${rollbackError.message}`
        : authUpdateError.message;
      return new Response(JSON.stringify({ error: message }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    return new Response(JSON.stringify({ account: updatedAccount }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : 'Erro inesperado.',
    }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
