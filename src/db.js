import { createClient } from '@supabase/supabase-js'

// Same project as your login page. The anon/publishable key is safe in the browser;
// security comes from the Row Level Security policies in supabase-schema.sql.
const URL = import.meta.env.VITE_SUPABASE_URL || 'https://vgiagguruiaycymxvnib.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_5aFPf_t-A-D1fRSONco1eg_oVH5zjQb'
export const supabase = createClient(URL, KEY)

export const LOGIN_PAGE = 'index.html'

export async function createMemberInvite(inviterId, maxUses = 1) {
  const { data, error } = await supabase.from('member_invites')
    .insert({ inviter_id: inviterId, max_uses: maxUses })
    .select('token')
    .single()
  if (error) throw error
  return data.token
}

export async function getMemberInvites(inviterId) {
  const { data, error } = await supabase.from('member_invites')
    .select('token,created_at,expires_at,max_uses,accepted_count')
    .eq('inviter_id', inviterId)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
  if (error) throw error
  return data.filter((invite) => invite.max_uses === null || invite.accepted_count < invite.max_uses)
}

export async function revokeMemberInvite(token) {
  const { error } = await supabase.rpc('revoke_member_invite', { invite_token: token })
  if (error) throw error
}

export async function removeMemberConnection(memberId) {
  const { error } = await supabase.rpc('remove_member_connection', { target_member: memberId })
  if (error) throw error
}

export async function acceptMemberInvite(token) {
  const { error } = await supabase.rpc('accept_member_invite', { invite_token: token })
  if (error) throw error
}

export async function updateMemberName(memberId, name) {
  const { error } = await supabase.from('members').update({ name }).eq('id', memberId)
  if (error) throw error
}

export async function deleteAccount() {
  const { error } = await supabase.functions.invoke('delete-account', { body: {} })
  if (error) throw error
}

export async function getLookups() {
  const [c, b, m] = await Promise.all([
    supabase.from('categories').select('id,name').order('name'),
    supabase.from('banks').select('id,name').order('name'),
    supabase.from('members').select('id,name').order('name'),
  ])
  const err = c.error || b.error || m.error
  if (err) throw err
  return { categories: c.data, banks: b.data, members: m.data }
}

export async function addLookup(table, name) {
  const { data, error } = await supabase.from(table).insert({ name: name.trim() }).select('id,name').single()
  if (error) {
    if (error.code === '23505') { // already exists: reuse it
      const { data: hit } = await supabase.from(table).select('id,name').ilike('name', name.trim()).single()
      if (hit) return hit
    }
    throw error
  }
  return data
}

export async function addExpense(e) {
  const { data, error } = await supabase.from('expenses').insert(e).select().single()
  if (error) throw error
  return data
}

export async function updateExpense(id, e) {
  const { data, error } = await supabase.from('expenses').update(e).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteExpense(id) {
  const { error } = await supabase.from('expenses').delete().eq('id', id)
  if (error) throw error
}

export async function getExpenses({ startDate, endDate } = {}) {
  const expenses = []
  for (let offset = 0; ; offset += 1000) {
    let query = supabase.from('expenses').select('*')
    if (startDate) query = query.gte('spent_on', startDate)
    if (endDate) query = query.lte('spent_on', endDate)
    const { data, error } = await query
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + 999)
    if (error) throw error
    expenses.push(...data)
    if (data.length < 1000) return expenses
  }
}

export async function getExpenseLoggingStreak(userId, today) {
  const dateFor = (value) => {
    const date = new Date(value)
    const offset = date.getTimezoneOffset()
    return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10)
  }
  const shiftDate = (value, amount) => {
    const date = new Date(`${value}T00:00:00`)
    date.setDate(date.getDate() + amount)
    return dateFor(date)
  }
  const loggedDays = new Set()
  let offset = 0

  while (true) {
    const { data, error } = await supabase.from('expenses').select('created_at')
      .eq('created_by', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + 999)
    if (error) throw error

    for (const { created_at: createdAt } of data) {
      if (createdAt) loggedDays.add(dateFor(createdAt))
    }

    const dates = [...loggedDays].filter((date) => date <= today).sort().reverse()
    let expectedDate = loggedDays.has(today) ? today : shiftDate(today, -1)
    let streak = 0
    let foundGap = false
    for (const date of dates) {
      if (date > expectedDate) continue
      if (date < expectedDate) {
        foundGap = true
        break
      }
      streak += 1
      expectedDate = shiftDate(expectedDate, -1)
    }

    if (foundGap || data.length < 1000) return streak
    offset += 1000
  }
}

export async function getRecentExpenses(limit = 5) {
  const { data, error } = await supabase.from('expenses').select('*')
    .order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(limit)
  if (error) throw error
  return data
}

export async function getGoals() {
  const { data, error } = await supabase.from('goals').select('*').order('created_at', { ascending: true })
  if (error) throw error
  return data
}

export async function saveGoal(goal, id) {
  const query = id
    ? supabase.from('goals').update(goal).eq('id', id)
    : supabase.from('goals').insert(goal)
  const { error } = await query
  if (error) throw error
}

export async function deleteGoal(id) {
  const { error } = await supabase.from('goals').delete().eq('id', id)
  if (error) throw error
}

export async function getTaskCategories() {
  const { data, error } = await supabase.from('task_categories').select('id,name').order('name')
  if (error) throw error
  return data
}

export async function addTask(task) {
  const { data, error } = await supabase.from('tasks').insert(task).select().single()
  if (error) throw error
  return data
}

export async function getTasks() {
  const { data, error } = await supabase.from('tasks').select('*')
    .order('due_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function getHiddenTaskIds(userId) {
  const { data, error } = await supabase.from('task_hides').select('task_id').eq('user_id', userId)
  if (error) throw error
  return data.map(({ task_id }) => task_id)
}

export async function hideTask(taskId, userId) {
  const { error } = await supabase.from('task_hides').insert({ task_id: taskId, user_id: userId })
  if (error && error.code !== '23505') throw error
}

export async function unhideTask(taskId, userId) {
  const { error } = await supabase.from('task_hides').delete().eq('task_id', taskId).eq('user_id', userId)
  if (error) throw error
}

export async function updateTask(id, values) {
  const { data, error } = await supabase.from('tasks').update(values).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteTask(id) {
  const { error } = await supabase.from('tasks').delete().eq('id', id)
  if (error) throw error
}
