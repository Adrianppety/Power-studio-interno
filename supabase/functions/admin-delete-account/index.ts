import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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
    const { data: callerAccount } = await admin
      .from('accounts')
      .select('role')
      .eq('user_id', callerUser.user.id)
      .single();
    if (callerAccount?.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Apenas administradores podem excluir contas.' }), { status: 403, headers: corsHeaders });
    }

    const body = await request.json();
    const accountId = String(body.account_id ?? '');
    if (!accountId) {
      return new Response(JSON.stringify({ error: 'Conta inválida.' }), { status: 400, headers: corsHeaders });
    }

    const { data: account } = await admin
      .from('accounts')
      .select('user_id')
      .eq('id', accountId)
      .maybeSingle();
    if (!account) {
      return new Response(JSON.stringify({ error: 'Conta não encontrada.' }), { status: 404, headers: corsHeaders });
    }
    if (account.user_id === callerUser.user.id) {
      return new Response(JSON.stringify({ error: 'Não é possível excluir sua própria conta.' }), { status: 400, headers: corsHeaders });
    }

    const { error: deleteAccountError } = await admin.from('accounts').delete().eq('id', accountId);
    if (deleteAccountError) {
      return new Response(JSON.stringify({ error: deleteAccountError.message }), { status: 400, headers: corsHeaders });
    }
    if (account.user_id) {
      await admin.auth.admin.deleteUser(account.user_id);
    }

    return new Response(JSON.stringify({ success: true }), {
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
