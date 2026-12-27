import { supabase } from '../shared/db.js'

// Recent activity across the three modules, built from the rows that already exist.
// Row Level Security decides what the caller can see. Deletions leave no row, so they
// do not appear.
const DAYS = 30
const LIMIT = 100

export async function getActivity() {
  const since = new Date(Date.now() - DAYS * 86400000).toISOString()
  const recent = (table, columns, stamp) => supabase.from(table).select(columns)
    .gte(stamp, since).order(stamp, { ascending: false }).limit(LIMIT)

  const results = await Promise.all([
    recent('expenses', 'id,amount,paid_by,created_by,created_at,categories(name)', 'created_at'),
    recent('tasks', 'id,title,created_by,assignee_id,created_at', 'created_at'),
    recent('tasks', 'id,title,created_by,assignee_id,completed_at', 'completed_at'),
    recent('habits', 'id,title,owner_id,created_at', 'created_at'),
    recent('habit_logs', 'habit_id,member_id,log_date,value,updated_at,habits(title,kind,unit)', 'updated_at'),
    supabase.from('members').select('id,name'),
    supabase.rpc('habit_network_names'),
  ])
  const failed = results.find((result) => result.error)
  if (failed) throw failed.error
  const [expenses, added, completed, habits, logs, members, network] = results.map((result) => result.data || [])
  const names = new Map([...network, ...members].map((person) => [person.id, person.name]))

  const items = [
    ...expenses.map((row) => ({
      key: `e-${row.id}`, module: 'expenses', actor: row.created_by || row.paid_by, forId: row.paid_by, at: row.created_at,
      text: `added ₹${Number(row.amount).toLocaleString('en-IN')} · ${row.categories?.name || 'Expense'}`,
    })),
    ...added.map((row) => ({
      key: `t-${row.id}`, module: 'tasks', actor: row.created_by, forId: row.assignee_id, at: row.created_at,
      text: `added task “${row.title}”`,
    })),
    // The schema does not record who ticked a task, so the wording does not claim it.
    ...completed.map((row) => ({
      key: `td-${row.id}`, module: 'tasks', actor: null, at: row.completed_at,
      text: `Task completed: “${row.title}”`,
    })),
    ...habits.map((row) => ({
      key: `h-${row.id}`, module: 'habits', actor: row.owner_id, at: row.created_at,
      text: `started habit “${row.title}”`,
    })),
    ...logs.map((row) => ({
      key: `l-${row.habit_id}-${row.member_id}-${row.log_date}`, module: 'habits', actor: row.member_id, at: row.updated_at,
      text: row.habits?.kind === 'number'
        ? `logged ${Number(row.value)} ${row.habits.unit || ''} · ${row.habits.title}`
        : `${Number(row.value) > 0 ? 'checked in' : 'missed'} · ${row.habits?.title || 'Habit'}`,
    })),
  ]
  return items
    .map((item) => ({
      ...item,
      name: names.get(item.actor) || 'Someone',
      // Only set when the entry was added on someone else's behalf.
      forId: item.forId && item.forId !== item.actor ? item.forId : null,
      forName: names.get(item.forId) || 'Someone',
    }))
    .sort((a, b) => new Date(b.at) - new Date(a.at))
}
