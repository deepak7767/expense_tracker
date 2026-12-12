# Shared Expenses

- `index.html`      your login page (unchanged)
- `dashboard.html`  React app: home page + Add expense button
- `supabase-schema.sql`  database setup (run once in Supabase)

## Run locally
    npm install
    npm run dev        # open http://localhost:5173/

## Supabase next steps (project: vgiagguruiaycymxvnib)
1. Run the schema: Dashboard > SQL Editor > New query > paste `supabase-schema.sql` > Run.
   Creates categories, banks, members, expenses, the sign-up trigger, security rules and starter data.
2. Check it worked: Table Editor shows 4 tables; `members` has a row per existing user.
3. Authentication > URL Configuration:
   - Site URL: your deployed URL (or http://localhost:5173 while testing)
   - Redirect URLs: add http://localhost:5173/** and your deployed URL/**
   Needed for Google sign-in, email confirmation and password reset links.
4. Authentication > Providers > Email: for quick testing turn OFF "Confirm email";
   turn it back on before sharing widely.
5. (Optional) Google sign-in: Authentication > Providers > Google. Create an OAuth client in
   Google Cloud Console and paste the client ID and secret. Use the callback URL Supabase shows.
6. Create both accounts (you and your wife) through the Sign up tab. Each appears automatically
   in "Paid by".
7. Optional lockdown: once both accounts exist, turn off new sign-ups
   (Authentication > Sign In / Providers > "Allow new users to sign up") so nobody else can join.
8. Test: sign in > Add expense > Save > check Table Editor > expenses.
9. Deploy to GitHub Pages: push to `main`, then set Settings > Pages > Build and deployment >
   Source to "GitHub Actions". The workflow builds the app and deploys `dist/` on every push.
   For Netlify, Vercel or Cloudflare Pages, run `npm run build` and deploy `dist/`.
