import { supabase } from '../shared/db.js'
import { announceActivity } from '../shared/dayActivity.js'

// Data access for the Habits module. Security lives in supabase-schema.sql (Row Level
// Security plus RPCs); nothing here is trusted to enforce who can see what.

const fail = (error) => { if (error) throw error }

// Groups -------------------------------------------------------------------------------------
export async function getHabitGroups() {
  const { data, error } = await supabase.from('habit_groups')
    .select('id,name,kind,created_by,created_at,habit_group_members(member_id)')
    .order('created_at')
  fail(error)
  return (data || []).map(({ habit_group_members: members, ...group }) => ({
    ...group,
    member_ids: (members || []).map((member) => member.member_id),
  }))
}

export async function getHabitNetwork() {
  const { data, error } = await supabase.rpc('habit_network_names')
  fail(error)
  return data || []
}

export async function createHabitGroup(name) {
  const { data, error } = await supabase.from('habit_groups')
    .insert({ name: name.trim(), kind: 'friends' })
    .select('id')
    .single()
  fail(error)
  return data.id
}

export async function renameHabitGroup(groupId, name) {
  fail((await supabase.from('habit_groups').update({ name: name.trim() }).eq('id', groupId)).error)
}

export async function deleteHabitGroup(groupId) {
  fail((await supabase.from('habit_groups').delete().eq('id', groupId)).error)
}

export async function getHabitGroupInvites(groupId) {
  const { data, error } = await supabase.from('habit_group_invites')
    .select('token,created_at,expires_at,accepted_count')
    .eq('group_id', groupId)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
  fail(error)
  return data || []
}

export async function createHabitGroupInvite(groupId) {
  const { data, error } = await supabase.from('habit_group_invites')
    .insert({ group_id: groupId })
    .select('token')
    .single()
  fail(error)
  return data.token
}

export async function revokeHabitGroupInvite(token) {
  const { error } = await supabase.rpc('revoke_habit_group_invite', { p_token: token })
  fail(error)
}

export async function acceptHabitGroupInvite(token) {
  const { error } = await supabase.rpc('accept_habit_group_invite', { p_token: token })
  fail(error)
}

export async function removeHabitGroupMember(groupId, memberId) {
  fail((await supabase.rpc('remove_habit_group_member', { p_group: groupId, p_member: memberId })).error)
}

// Habits ---------------------------------------------------------------------------------------
export async function getHabits() {
  const { data, error } = await supabase.from('habits')
    .select('id,owner_id,group_id,title,emoji,kind,target,goal,unit,created_at')
    .order('created_at')
  fail(error)
  return (data || []).map((habit) => ({ ...habit, target: Number(habit.target) }))
}

export async function createHabit({ title, emoji, kind, target, goal, unit, groupId }) {
  const { error } = await supabase.from('habits').insert({
    title: title.trim(),
    emoji: emoji || null,
    kind,
    target: kind === 'check' ? 1 : target,
    goal: kind === 'number' ? goal : 'at_least',
    unit: kind === 'number' ? (unit || '').trim() || null : null,
    group_id: groupId || null,
  })
  fail(error)
}

export async function updateHabit(habitId, { title, emoji, target, goal, unit }) {
  const values = { title: title.trim(), emoji: emoji || null }
  if (target !== undefined) values.target = target
  if (goal !== undefined) values.goal = goal
  if (unit !== undefined) values.unit = (unit || '').trim() || null
  fail((await supabase.from('habits').update(values).eq('id', habitId)).error)
}

export async function deleteHabit(habitId) {
  fail((await supabase.from('habits').delete().eq('id', habitId)).error)
}

// Logs ---------------------------------------------------------------------------------------------
// Pass memberId to limit to one person's logs; omit it for everyone the caller may see.
export async function getHabitLogs({ since, habitId, memberId }) {
  let query = supabase.from('habit_logs').select('habit_id,member_id,log_date,value').gte('log_date', since)
  if (habitId) query = query.eq('habit_id', habitId)
  if (memberId) query = query.eq('member_id', memberId)
  const { data, error } = await query.limit(5000)
  fail(error)
  return (data || []).map((log) => ({ ...log, value: Number(log.value) }))
}

export async function saveHabitLog(habitId, memberId, date, value) {
  const { error } = await supabase.from('habit_logs').upsert(
    { habit_id: habitId, member_id: memberId, log_date: date, value },
    { onConflict: 'habit_id,member_id,log_date' },
  )
  fail(error)
  announceActivity()
}

export async function clearHabitLog(habitId, memberId, date) {
  fail((await supabase.from('habit_logs').delete()
    .eq('habit_id', habitId).eq('member_id', memberId).eq('log_date', date)).error)
  announceActivity()
}

export async function getHabitStats(today) {
  const { data, error } = await supabase.rpc('habit_stats_all', { p_today: today })
  fail(error)
  return (data || []).map((row) => ({ ...row, total_value: Number(row.total_value), today_value: Number(row.today_value) }))
}
