import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders })
  }

  const authorization = request.headers.get('Authorization')
  if (!authorization) {
    return Response.json({ error: 'Sign in to delete your account.' }, { status: 401, headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Account deletion function is missing Supabase environment variables.')
    return Response.json({ error: 'Account deletion is not configured.' }, { status: 500, headers: corsHeaders })
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user }, error: authError } = await callerClient.auth.getUser()
  if (authError || !user) {
    return Response.json({ error: 'Your session is invalid. Sign in again and retry.' }, { status: 401, headers: corsHeaders })
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { error: expensesError } = await adminClient.from('expenses').delete()
    .or(`created_by.eq.${user.id},paid_by.eq.${user.id}`)
  if (expensesError) {
    console.error('Could not delete account expenses:', expensesError)
    return Response.json({ error: 'Could not delete account expenses. No account data was deleted.' }, { status: 500, headers: corsHeaders })
  }

  const { error: tasksError } = await adminClient.from('tasks').delete()
    .or(`created_by.eq.${user.id},assignee_id.eq.${user.id}`)
  if (tasksError) {
    console.error('Could not delete account tasks:', tasksError)
    return Response.json({ error: 'Could not delete account tasks. Some expenses may already have been deleted.' }, { status: 500, headers: corsHeaders })
  }

  const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(user.id)
  if (deleteUserError) {
    console.error('Could not delete auth user:', deleteUserError)
    return Response.json({ error: 'Could not finish deleting the account. Some account data may already have been deleted.' }, { status: 500, headers: corsHeaders })
  }

  return Response.json({ success: true }, { headers: corsHeaders })
})
