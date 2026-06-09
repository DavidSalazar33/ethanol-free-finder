# Deploying & installing on Android

This app is ready to deploy to **Render** (free tier) and install on your phone as a PWA.
Everything is already committed to a local git repo — you just need to push it to GitHub
and connect Render.

## 1. Put the code on GitHub

1. Create a free account at https://github.com (skip if you have one).
2. Click **+ → New repository**. Name it `ethanol-free-finder`, leave it **empty**
   (do NOT add a README/.gitignore), set it Public or Private, click **Create repository**.
3. GitHub shows a URL like `https://github.com/<you>/ethanol-free-finder.git`. Copy it.
4. In a terminal in this project folder, run (replace the URL):

   ```powershell
   git remote add origin https://github.com/<you>/ethanol-free-finder.git
   git push -u origin main
   ```

   The first push opens a browser window to log in to GitHub — approve it.

## 2. Deploy on Render

1. Create a free account at https://render.com (sign in with GitHub — easiest).
2. Click **New + → Blueprint**.
3. Pick your `ethanol-free-finder` repo. Render reads `render.yaml` automatically and
   fills in everything (build: `npm install`, start: `npm start`, free plan).
4. Click **Apply**. First build takes ~2–3 minutes.
5. When it finishes you get a URL like `https://ethanol-free-finder.onrender.com`.
   That URL is HTTPS, so the **Use my location** button works on your phone.

> Free-tier note: the server "sleeps" after ~15 min idle and cold-starts on the next
> visit (first load may take ~30–60s). The 24h station cache resets when it sleeps —
> harmless, it just re-downloads on the next request.

## 3. Install on your Android phone

1. Open the Render URL in **Chrome** on your phone.
2. Tap the **⋮** menu → **Add to Home screen** / **Install app**.
   (Chrome may also pop up an "Install" banner on its own.)
3. It lands on your home screen with the fuel-pump icon and opens full-screen,
   like a native app.

## Updating later

Make changes, then:

```powershell
git add -A
git commit -m "describe your change"
git push
```

Render auto-redeploys on every push to `main`.
