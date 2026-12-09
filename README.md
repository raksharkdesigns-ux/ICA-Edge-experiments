# Cake Faker

A browser-based, real-time party game for 4–8 players. One player is secretly the faker; everyone decorates the cake and votes on the impostor.

## Local development

**Requirements:** Node.js 18 or newer.

```bash
npm ci
npm start
```

Open `http://localhost:3000`. The server uses `PORT` when it is supplied by a host, and otherwise uses port `3000`.

Run the automated tests:

```bash
npm test
```

## Deploy on Render (no player GitHub accounts required)

Players only need the public Render URL in a browser; they do **not** need GitHub accounts, logins, or installs. The app uses same-origin Socket.IO connections, so multiplayer works from that URL.

### 1. Put this project in your own GitHub repository

From the project directory, authenticate with **your own** GitHub account, then:

```bash
git init
git add .
git commit -m "Prepare Cake Faker for Render"
git branch -M main
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/cake-faker.git
git push -u origin main
```

Create the empty repository on GitHub first. Do not commit `.env` files or other credentials.

### 2. Create the Render service

1. Sign in to [Render](https://render.com) with your own account and choose **New + → Blueprint**.
2. Connect GitHub if prompted, then select your `cake-faker` repository.
3. Render reads `render.yaml` and creates one Node web service with:
   - build command: `npm ci`
   - start command: `npm start`
   - health check: `/health`
   - automatic deploys: disabled (enable later if desired)
4. Review the service name/region/plan and click **Apply**. Render supplies `PORT` automatically.
5. When the deploy is live, open the generated `https://…onrender.com` URL and share it with players.

No environment variables are required for the current in-memory game. Rooms reset whenever the Render service restarts or is redeployed.

## Hosting notes

- `render.yaml` intentionally sets `autoDeploy: false`, so GitHub pushes do not publish changes without your action in Render.
- The server listens on `0.0.0.0` and `process.env.PORT`, as required by Render.
- Socket.IO is configured to accept browser connections and the client uses a same-origin connection (`io()`), which works on the public Render URL.
- The free Render plan may spin down after inactivity; the first visit afterward can take a short time.

## Health check

After deployment, verify:

```text
https://YOUR-SERVICE.onrender.com/health
```

It should return JSON similar to:

```json
{ "ok": true }
```
