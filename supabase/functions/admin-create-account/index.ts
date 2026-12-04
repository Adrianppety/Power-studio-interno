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
    const { data: callerUser } = await caller.auth.getUser();
    if (!callerUser.user) {
      return new Response(JSON.stringify({ error: 'Não autenticado.' }), { status: 401, headers: corsHeaders });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerAccount, error: callerError } = await admin
      .from('accounts')
      .select('role')
      .eq('user_id', callerUser.user.id)
      .single();
    if (callerError || callerAccount?.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Apenas administradores podem criar contas.' }), { status: 403, headers: corsHeaders });
    }

    const body = await request.json();
    const name = String(body.name ?? '').trim();
    const loginName = getLoginSlug(String(body.login_name ?? ''));
    const email = `${loginName}@login.powerstudio.app`;
    const password = String(body.password ?? '');
    const modality = String(body.modality ?? '');
    if (!name || !loginName || loginName.length > 60 || password.length < 6 || !['pilates', 'karate', 'kick'].includes(modality)) {
      return new Response(JSON.stringify({ error: 'Dados de conta inválidos.' }), { status: 400, headers: corsHeaders });
    }

    const { data: existingLogin, error: existingLoginError } = await admin
      .from('accounts')
      .select('id')
      .eq('login_name', loginName)
      .maybeSingle();
    if (existingLoginError) {
      return new Response(JSON.stringify({ error: existingLoginError.message }), { status: 400, headers: corsHeaders });
    }
    if (existingLogin) {
      return new Response(JSON.stringify({ error: 'Este nome de acesso já está em uso.' }), { status: 409, headers: corsHeaders });
    }

    const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name, login_name: loginName, modality, role: 'employee' },
    });
    if (createUserError || !createdUser.user) {
      return new Response(JSON.stringify({ error: createUserError?.message ?? 'Não foi possível criar o usuário.' }), { status: 400, headers: corsHeaders });
    }

    const { data: account, error: accountError } = await admin
      .from('accounts')
      .insert({
        name,
        login_name: loginName,
        email,
        user_id: createdUser.user.id,
        role: 'employee',
        modality,
        commission_pct: Number(body.commission_pct ?? 50),
      })
      .select()
      .single();

    if (accountError) {
      await admin.auth.admin.deleteUser(createdUser.user.id);
      return new Response(JSON.stringify({ error: accountError.message }), { status: 400, headers: corsHeaders });
    }

    return new Response(JSON.stringify({ account }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Erro inesperado.' }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
