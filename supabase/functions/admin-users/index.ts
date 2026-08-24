// Edge Function `admin-users` — alta de usuarios por invitación.
//
// Crear cuentas de auth exige la service_role key, que NUNCA debe estar en el
// front. Por eso vive aquí: la función comprueba el JWT de quien llama, exige
// que su perfil tenga rol `super_admin` y sólo entonces usa la service_role
// para invitar.
//
// Desplegar:
//   supabase functions deploy admin-users --project-ref <REF>
// Secrets que necesita (ya vienen inyectados por Supabase, no hay que ponerlos):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
// Opcional:
//   supabase secrets set SITE_URL=https://tu-dominio  (destino del enlace de invitación)
//
// Si la función no está desplegada, la pantalla de usuarios lo detecta y
// explica que el alta se hace por registro normal — no se rompe nada.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ROLES = ['client', 'preparer', 'admin', 'super_admin'];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' }
  });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const siteUrl = Deno.env.get('SITE_URL') ?? '';

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Missing bearer token' }, 401);
  }

  // 1. ¿Quién llama?
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } }
  });
  const { data: userData, error: userErr } = await asCaller.auth.getUser();
  if (userErr || !userData?.user) {
    return json({ error: 'Invalid session' }, 401);
  }

  // 2. ¿Es super admin? Se consulta con service_role para no depender de RLS.
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: profile, error: profErr } = await admin
    .from('profiles')
    .select('role')
    .eq('id', userData.user.id)
    .single();
  if (profErr || profile?.role !== 'super_admin') {
    return json({ error: 'Solo un super_admin puede gestionar usuarios' }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const action = String(body.action ?? '');
  const email = String(body.email ?? '').trim().toLowerCase();
  const role = String(body.role ?? 'client');
  const fullName = String(body.full_name ?? '').trim();

  if (!ALLOWED_ROLES.includes(role)) {
    return json({ error: 'Rol no válido' }, 400);
  }

  if (action === 'invite') {
    if (!email) {
      return json({ error: 'Falta el correo' }, 400);
    }
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo: siteUrl ? `${siteUrl}/auth/login` : undefined
    });
    if (error) {
      return json({ error: error.message }, 400);
    }
    // El trigger handle_new_user crea el perfil con rol 'client'; lo ajustamos.
    if (data?.user?.id && role !== 'client') {
      await admin.from('profiles').update({ role, full_name: fullName }).eq('id', data.user.id);
    }
    return json({ ok: true, message: `Invitación enviada a ${email}` });
  }

  if (action === 'delete') {
    const userId = String(body.user_id ?? '');
    if (!userId) {
      return json({ error: 'Falta user_id' }, 400);
    }
    if (userId === userData.user.id) {
      return json({ error: 'No puedes borrar tu propia cuenta' }, 400);
    }
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) {
      return json({ error: error.message }, 400);
    }
    return json({ ok: true, message: 'Usuario eliminado' });
  }

  return json({ error: 'Acción no reconocida' }, 400);
});
