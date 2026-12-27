import { announceActivity } from './dayActivity.js'
import { createClient } from '@supabase/supabase-js'

// Same project as your login page. The anon/publishable key is safe in the browser;
// security comes from the Row Level Security policies in supabase-schema.sql.
const URL = import.meta.env.VITE_SUPABASE_URL || 'https://vgiagguruiaycymxvnib.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_5aFPf_t-A-D1fRSONco1eg_oVH5zjQb'
export const supabase = createClient(URL, KEY)

export const LOGIN_PAGE = 'index.html'

let lookupCache = null
let lookupCacheExpiresAt = 0
let lookupCacheRequest = null
let lookupCacheUserId = ''
let lookupCacheVersion = 0

function invalidateLookupCache() {
  lookupCacheVersion += 1
  lookupCache = null
  lookupCacheExpiresAt = 0
  lookupCacheRequest = null
  lookupCacheUserId = ''
}

export async function createMemberInvite(inviterId, maxUses = 1, shareExpenses = true, shareTasks = true) {
  const { data, error } = await supabase.from('member_invites')
    .insert({
      inviter_id: inviterId,
      max_uses: maxUses,
      share_expenses: shareExpenses,
      share_tasks: shareTasks,
    })
    .select('token')
    .single()
  if (error) throw error
  return data.token
}

export async function getMemberInvites(inviterId) {
  const { data, error } = await supabase.from('member_invites')
    .select('token,created_at,expires_at,max_uses,accepted_count,share_expenses,share_tasks')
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
  invalidateLookupCache()
}

export async function acceptMemberInvite(token) {
  const { error } = await supabase.rpc('accept_member_invite', { invite_token: token })
  if (error) throw error
  invalidateLookupCache()
}

export async function updateMemberName(memberId, name) {
  const { error } = await supabase.from('members').update({ name }).eq('id', memberId)
  if (error) throw error
}

export async function deleteAccount() {
  const { error } = await supabase.functions.invoke('delete-account', { body: {} })
  if (error) throw error
}

export async function getLookups(userId) {
  if (lookupCacheUserId !== userId) {
    invalidateLookupCache()
    lookupCacheUserId = userId
  }
  if (!lookupCache || Date.now() >= lookupCacheExpiresAt) {
    if (!lookupCacheRequest) {
      const version = lookupCacheVersion
      const request = Promise.all([
        supabase.from('categories').select('id,name,owner_id').order('name'),
        supabase.from('banks').select('id,name,owner_id').order('name'),
        supabase.from('category_color_preferences').select('category_id,color,emoji').eq('user_id', userId),
        supabase.from('hidden_categories').select('category_id').eq('user_id', userId),
        supabase.from('hidden_banks').select('bank_id').eq('user_id', userId),
      ]).then(([categories, banks, preferences, hiddenCategories, hiddenBanks]) => {
        if (categories.error) throw categories.error
        if (banks.error) throw banks.error
        if (preferences.error) throw preferences.error
        if (hiddenCategories.error) throw hiddenCategories.error
        if (hiddenBanks.error) throw hiddenBanks.error
        const preferencesByCategory = new Map(preferences.data.map((preference) => [preference.category_id, preference]))
        const hiddenCategoryIds = new Set(hiddenCategories.data.map((item) => item.category_id))
        const hiddenBankIds = new Set(hiddenBanks.data.map((item) => item.bank_id))
        const result = {
          categories: categories.data.map((category) => ({
            ...category,
            personal_color: preferencesByCategory.get(category.id)?.color ?? null,
            personal_emoji: preferencesByCategory.get(category.id)?.emoji ?? null,
            hidden: hiddenCategoryIds.has(category.id),
          })),
          banks: banks.data.map((bank) => ({ ...bank, hidden: hiddenBankIds.has(bank.id) })),
        }
        if (version === lookupCacheVersion) {
          lookupCache = result
          lookupCacheExpiresAt = Date.now() + 5 * 60 * 1000
        }
        return result
      })
      lookupCacheRequest = request
      request.then(
        () => { if (lookupCacheRequest === request) lookupCacheRequest = null },
        () => { if (lookupCacheRequest === request) lookupCacheRequest = null },
      )
    }
    await lookupCacheRequest
    if (!lookupCache || lookupCacheUserId !== userId) return getLookups(userId)
  }
  const { data: members, error } = await supabase.from('members').select('id,name').order('name')
  if (error) throw error
  return { ...lookupCache, members }
}

export async function addLookup(table, name, ownerId) {
  const isUserOwned = table === 'categories' || table === 'banks'
  if (isUserOwned && !ownerId) throw new Error('A signed-in user is required to add a custom lookup')
  const values = { name: name.trim(), ...(isUserOwned ? { owner_id: ownerId } : {}) }
  const columns = isUserOwned ? 'id,name,owner_id' : 'id,name'
  let existingQuery = supabase.from(table).select(columns).ilike('name', name.trim()).limit(1)
  if (isUserOwned) existingQuery = existingQuery.or(`owner_id.is.null,owner_id.eq.${ownerId}`)
  const { data: existingRows, error: existingError } = await existingQuery
  if (existingError) throw existingError
  if (existingRows?.[0]) return existingRows[0]

  const { data, error } = await supabase.from(table).insert(values).select(columns).single()
  if (error) {
    if (error.code === '23505') { // already exists: reuse it
      let query = supabase.from(table).select(columns).ilike('name', name.trim()).limit(1)
      if (isUserOwned) query = query.or(`owner_id.is.null,owner_id.eq.${ownerId}`)
      const { data: hits, error: lookupError } = await query
      if (lookupError) throw lookupError
      if (hits?.[0]) return hits[0]
    }
    throw error
  }
  if (isUserOwned) invalidateLookupCache()
  return data
}

export async function updateLookup(table, id, name) {
  const columns = table === 'categories' || table === 'banks' ? 'id,name,owner_id' : 'id,name'
  const { data, error } = await supabase.from(table).update({ name: name.trim() }).eq('id', id).select(columns).single()
  if (error) throw error
  if (table === 'categories' || table === 'banks') invalidateLookupCache()
  return data
}

export async function updateCategoryAppearance(categoryId, userId, color, emoji) {
  if (!userId || !/^#[0-9a-f]{6}$/i.test(color) || !emoji || [...emoji].length > 8) {
    throw new Error('Choose a valid category color and emoji')
  }
  const { error } = await supabase.from('category_color_preferences').upsert(
    { user_id: userId, category_id: categoryId, color, emoji },
    { onConflict: 'user_id,category_id' },
  )
  if (error) throw error
  invalidateLookupCache()
}

export async function deleteLookup(table, id, ownerId) {
  if ((table !== 'categories' && table !== 'banks') || !ownerId) {
    throw new Error('A signed-in user and a custom category or bank are required')
  }
  const { data, error } = await supabase.from(table)
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This item is no longer available to delete')
  invalidateLookupCache()
}

export async function hideLookup(table, id, userId) {
  if (!userId || (table !== 'categories' && table !== 'banks')) {
    throw new Error('A signed-in user and a default category or bank are required')
  }
  const { data: lookup, error: lookupError } = await supabase.from(table)
    .select('id')
    .eq('id', id)
    .is('owner_id', null)
    .maybeSingle()
  if (lookupError) throw lookupError
  if (!lookup) throw new Error('Only default categories and banks can be hidden')

  const preferenceTable = table === 'categories' ? 'hidden_categories' : 'hidden_banks'
  const lookupColumn = table === 'categories' ? 'category_id' : 'bank_id'
  const { error } = await supabase.from(preferenceTable).upsert(
    { user_id: userId, [lookupColumn]: id },
    { onConflict: `user_id,${lookupColumn}` },
  )
  if (error) throw error
  invalidateLookupCache()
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

function applyExpenseFilters(query, {
  startDate,
  endDate,
  categoryId,
  bankId,
  paidById,
  minimumAmount,
  maximumAmount,
  search,
} = {}) {
  if (startDate) query = query.gte('spent_on', startDate)
  if (endDate) query = query.lte('spent_on', endDate)
  if (categoryId) query = query.eq('category_id', categoryId)
  if (bankId) query = query.eq('bank_id', bankId)
  if (paidById) query = query.eq('paid_by', paidById)
  if (minimumAmount !== '' && minimumAmount != null) query = query.gte('amount', minimumAmount)
  if (maximumAmount !== '' && maximumAmount != null) query = query.lte('amount', maximumAmount)
  if (search?.trim()) {
    const literalSearch = search.trim().replace(/[\\%_]/g, '\\$&')
    query = query.ilike('note', `%${literalSearch}%`)
  }
  return query
}

function orderedExpensesQuery(filters) {
  return applyExpenseFilters(supabase.from('expenses').select('*'), filters)
    .order('spent_on', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
}

export async function getExpensePage(filters = {}, offset = 0, limit = 50) {
  const { data, error, count } = await applyExpenseFilters(
    supabase.from('expenses').select('*', { count: 'exact' }),
    filters,
  )
    .order('spent_on', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(offset, offset + limit - 1)
  if (error) throw error
  return { expenses: data, count }
}

export async function getExpenses(filters = {}) {
  const expenses = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await orderedExpensesQuery(filters).range(offset, offset + 999)
    if (error) throw error
    expenses.push(...data)
    if (data.length < 1000) return expenses
  }
}

export async function getExpenseLoggingStreak(today) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const { data, error } = await supabase.rpc('get_expense_logging_streak', {
    p_today: today,
    p_timezone: timezone,
  })
  if (error) throw error
  return data
}

export async function getDashboardExpenseSummary(startDate, endDate) {
  const { data, error } = await supabase.rpc('get_dashboard_expense_summary', {
    p_start: startDate,
    p_end: endDate,
  })
  if (error) throw error
  return data
}

export async function getLookupUsage(startDate, endDate) {
  const { data, error } = await supabase.rpc('get_lookup_usage', {
    p_start: startDate,
    p_end: endDate,
  })
  if (error) throw error
  return data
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
  announceActivity()
  return data
}

export async function getTasks() {
  const { data, error } = await supabase.from('tasks').select('*')
    .order('due_on', { ascending: true, nullsFirst: false })
    .order('sort_order', { ascending: true })
    .order('due_time', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
}

export async function updateTask(id, values) {
  const { data, error } = await supabase.from('tasks').update(values).eq('id', id).select().single()
  if (error) throw error
  announceActivity()
  return data
}

export async function reorderTasks(taskIds) {
  const { data, error } = await supabase.rpc('reorder_tasks', { task_ids: taskIds })
  if (error) throw error
  announceActivity()
  return data
}

export async function deleteTask(id) {
  const { error } = await supabase.from('tasks').delete().eq('id', id)
  if (error) throw error
  announceActivity()
}
