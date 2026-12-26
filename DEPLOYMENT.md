# MindMapper — Personal Deployment Guide

MindMapper is built specifically as a **private, single-user PWA** that runs in true-black AMOLED on both your laptop and phone, works completely offline out of the box, and syncs privately through your own free **Supabase** project.

---

## 1. Run Locally (5 seconds)

```bash
npm install
npm run dev
```

Open `http://localhost:5173` on your laptop. All changes save automatically to your browser right away.

---

## 2. Set Up Private Cloud Sync (Free Supabase — ~3 minutes)

1. Go to [supabase.com](https://supabase.com) → **New project** (free tier is more than enough for personal mind maps).
2. Open **SQL Editor → New query**, paste the full contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - This creates your `nodes` table, enables **Row Level Security** so **only your account** can read/write, and turns on **Realtime** live sync.
3. Lock it down to **just you**:
   - Go to **Authentication → Providers → Email** → turn **OFF** *"Allow new users to sign up"* (or **Authentication → Sign In / Providers** → disable signups).
   - Go to **Authentication → Users → Add user → Create new user** → enter your personal email + a strong password (check **Auto Confirm User**).
4. Copy your project keys from **Project Settings → API**:
   - **Project URL** (looks like `https://xxxxxx.supabase.co`)
   - **anon public** key

> You can either enter those directly inside the app's **Sync & Backup** popup (`Local` pill in the top-right bar), **or** bake them into your deploy via environment variables (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`) so every device connects automatically!

---

## 3. Deploy Privately (Free HTTPS — ~2 minutes)

### Option A: Vercel (Easiest)
1. Push this folder to a **private** GitHub repository.
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your private repo.
3. Framework preset auto-detects **Vite** (`npm run build`, output: `dist`).
4. Under **Environment Variables**, add:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase anon public key
5. Click **Deploy**. You'll get a permanent HTTPS URL (e.g. `https://my-mindmapper.vercel.app`).

### Option B: Cloudflare Pages
1. Connect the same private GitHub repo at [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages**.
2. Build command: `npm run build` · Output directory: `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Environment variables**.
4. Deploy!

---

## 4. Install on Laptop & Phone (Like a Native App)

- **Laptop (Chrome / Edge):** Visit your deployed URL → click the **Install icon** in the right side of the address bar → **Install**. It opens in its own standalone AMOLED window.
- **Android (Chrome):** Open your URL → tap **`⋮` → Add to Home screen / Install app**.
- **iPhone / iPad (Safari):** Open your URL → tap **Share → Add to Home Screen**.

Sign in **once** on your laptop and **once** on your phone using your private Supabase account. From then on:
- Edits sync live across both devices in real time.
- Changes made offline save immediately and auto-merge when you reconnect.
- Your **expand/collapse** view state stays per-device (so expanding a huge branch on your laptop won't clutter your phone).
- You can also export a **JSON backup** anytime from the Sync modal.

---

## Keyboard Shortcuts (Laptop)

| Key | Action |
| --- | --- |
| `Ctrl` / `Cmd` + `K` | Search all mind maps |
| `C` | Center on current Hub |
| `Space` | Expand / collapse selected node |
| `F` | Focus (zoom into) selected node |
| `Delete` / `Backspace` | Delete selected node (with Undo) |
| `Ctrl` / `Cmd` + `Z` | Undo last delete |
| `Ctrl` / `Cmd` + Scroll | Zoom in / out |
