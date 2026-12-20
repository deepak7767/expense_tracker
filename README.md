# Habits

- `index.html`      your login page
- `dashboard.html`  React app: expense dashboards, shared tasks, goals and transaction history
- `supabase-schema.sql`  database setup (run once in Supabase)

## Run locally
    npm install
    npm run dev        # open http://localhost:5173/

## Supabase next steps (project: vgiagguruiaycymxvnib)
1. Run the schema: Dashboard > SQL Editor > New query > paste `supabase-schema.sql` > Run.
   Creates categories, banks, personal category color preferences, members, expenses, goals, task categories and tasks,
   invite connections, the sign-up trigger, access rules and starter data.
   For an existing project, also apply `alter table public.tasks add column if not exists due_time time;`
   and `alter table public.tasks add column if not exists sort_order integer not null default 0;`.
2. Check it worked: Table Editor shows categories, banks, category_color_preferences, members, expenses, goals,
   task_categories, tasks, member_connections and member_invites tables. `members` has a row per existing user.
3. Authentication > URL Configuration:
   - Site URL: your deployed URL (or http://localhost:5173 while testing)
   - Redirect URLs: add http://localhost:5173/** and your deployed URL/**
   Needed for Google sign-in, email confirmation and password reset links.
4. Authentication > Providers > Email: for quick testing turn OFF "Confirm email";
   turn it back on before sharing widely.
5. (Optional) Google sign-in: Authentication > Providers > Google. Create an OAuth client in
   Google Cloud Console and paste the client ID and secret. Use the callback URL Supabase shows.
6. Create accounts through the Sign up tab. Each appears automatically in "Paid by".
7. Re-run this schema after updating an existing project. It replaces global expense/member access
   with direct, accepted invite connections. Existing expenses remain visible to their creator or
   payer, then are shared with a connected person according to the new access rules.
8. To invite someone, select "Invite member" in the dashboard, choose how many people can accept a
   new link (1, 3, 5, 10, or unlimited), and share it. Each signed-in person who accepts becomes
   directly connected to you. You can each see your own expenses and shared tasks, as well as those
   of people directly connected by an accepted invite, and add expenses for one another.
   Connections are not transitive: your invitee's invitees are not visible to you. Unaccepted
   invite links expire after 7 days, can be revoked from the invite dialog (existing connections
   remain), and are limited to 5 creations per user every 24 hours. The invite dialog also lets you
   remove a connected person; this stops future sharing without deleting existing expenses. Either
   person can reconnect by accepting a new invite.
9. Invited users must sign up while Supabase allows new users. After they accept the invite, refresh
   the Paid by list to select them. Each account can use a particular invite link only once.
10. Test: sign in > Add expense > Save > check Table Editor > expenses. Then sign out and sign in
    with a separate account that has not accepted an invite; confirm it cannot see the test expense.
    If it can, verify the schema was applied and RLS is enabled on `expenses` before sharing the app.
11. History supports note, amount, bank, category and date filters, plus CSV export. Results are
   fetched in pages; CSV export includes every matching transaction. Dashboard totals and the
   expense logging streak are calculated by PostgreSQL rather than by downloading transaction
   history. A day breakdown links to that day's History entries; adding or editing an expense that crosses
   80% of a category goal shows an in-app alert.
12. Use the bottom Expenses and Tasks navigation to switch modules. The + button offers Add
   expense or Add task. Expense categories and banks show the three most-used options first;
   use More to reveal the rest. Notes stay collapsed until opened from the button beside the sheet
   title; their toolbar supports bullets, numbered lists, checklists, bold, italic, underline, and
   strikethrough. Tasks can be personal or visible to all directly connected members, have an
   optional deadline, time, and category, and can be edited or marked complete.
   Reorder tasks within a due date by long-pressing and dragging the left handle.
   Starter expense categories and banks are shared read-only lookups. Custom expense categories
   and banks belong to their creator; connected members can see them only when sharing expenses or tasks
   is enabled. Each user can rename or delete their own custom entries; entries referenced by expenses or goals cannot be
   deleted. Long-press your custom categories to rename them, choose a personal chart color, or delete them. Long-press a task category to rename it. Swipe
   across the task list
   to switch between To do, All and Completed. Add task categories as needed.
13. Set monthly spending limits with Goals in the Spent this month section. Goals can cover all monthly expenses
   or a category, and can be personal or shared with directly connected members. Connected members
   can edit shared goals; only the owner can edit personal goals or delete goals.
14. Deploy to GitHub Pages: push to `main`, then set Settings > Pages > Build and deployment >
   Source to "GitHub Actions". The workflow builds the app and deploys `dist/` on every push.
   For Netlify, Vercel or Cloudflare Pages, run `npm run build` and deploy `dist/`.
15. After applying an updated schema, deploy the account deletion function from this repository
   with the Supabase CLI: `supabase functions deploy delete-account`. The function verifies the
   signed-in user and uses Supabase's server-side service role key to delete that account and its
   expenses, tasks, goals, invites and connections. Never expose the service role key in the app.

16. **Habits module.** It is included in `supabase-schema.sql`, so run that single file once in the
   SQL Editor. It is safe to re-run. Habits use the general People connections, so one invite
   manages access across Expenses, Tasks and Habits. Design, rules and screens
   are in `docs/HABITS.md`. People are managed through the app's general People dialog; Habits
   uses those connections for group members. To check the database rules locally, run
   `supabase/tests/run-habits-tests.sh` against a local Postgres (tested on 16).

## Install as an app
After deploying over HTTPS, open the site in Chrome and choose **Install app** in the Chrome
menu (or the install icon in the address bar). The app opens without browser navigation controls
and updates automatically. On mobile Chrome, use **Add to Home screen** if no install prompt appears.

### iPhone and iPad
Chrome and Safari on iOS use Apple's **Add to Home Screen** flow. Open the site in Safari or
Chrome, choose **Share** → **Add to Home Screen**, then open it from the home screen. iOS does
not provide Chrome Desktop's install button or native Play-style app packaging.
