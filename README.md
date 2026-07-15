# Budget

A simple monthly budget tracker. Set your income, pick your situation to get
suggested category goals, adjust everything to taste, log expenses, and track an
emergency fund. Each person's data is saved on their own device.

## Run it locally

You'll need Node.js 18 or newer (https://nodejs.org).

```bash
npm install
npm run dev
```

Open the URL it prints (usually http://localhost:5173).

## Build for production

```bash
npm run build
```

This creates a `dist/` folder — the static files you deploy.

## Deploy so people can use it

### Option A — Vercel (recommended, updates automatically)

1. Put this project on GitHub: create a repository and push this folder to it.
2. Go to vercel.com and sign in with GitHub.
3. Click "Add New… → Project," import the repository.
4. Vercel detects Vite on its own — just click Deploy.
5. You get a public URL. Every time you `git push`, it redeploys automatically.

### Option B — Netlify drag-and-drop (fastest, manual updates)

1. Run `npm run build`.
2. Go to https://app.netlify.com/drop and drag the `dist/` folder onto the page.
3. You get a public URL. To update later, build again and re-drop `dist/`.

## On phones

Open the link in the phone's browser, then use the browser menu to
"Add to Home Screen." It gets an icon and opens full-screen like a real app —
no app store needed. When you push a change, testers get it on their next open.

## Where the data lives

Each person's budget is stored in their browser on their own device
(localStorage). Nothing is sent to a server, and you won't be able to see their
data. If someone clears their browser data or switches to a different device or
browser, their budget resets.

When you're ready for accounts and cross-device sync, that's a backend step
(for example Supabase or Firebase) — a bigger build that comes with real
security responsibilities, since you'd then be storing people's financial data.

To reset your own data during testing, clear this site's data in your browser,
or open the browser console and run: `localStorage.removeItem("budget-app-v1")`.

## Project structure

- `src/App.jsx` — the entire app
- `src/main.jsx` — entry point
- `src/index.css` — base page styles
- `public/` — icons and the web app manifest
- `index.html` — the HTML shell (icons, manifest, title)
