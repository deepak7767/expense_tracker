import { createClient } from '@supabase/supabase-js'

// Same project as your login page. The anon/publishable key is safe in the browser;
// security comes from the Row Level Security policies in supabase-schema.sql.
const URL = import.meta.env.VITE_SUPABASE_URL || 'https://vgiagguruiaycymxvnib.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_5aFPf_t-A-D1fRSONco1eg_oVH5zjQb'
export const supabase = createClient(URL, KEY)

export const LOGIN_PAGE = 'index.html'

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

export async function getRecentExpenses(limit = 5) {
  const { data, error } = await supabase.from('expenses').select('*')
    .order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(limit)
  if (error) throw error
  return data
}
