# Deploying ZeroDue

One small server runs everything: Postgres, the API, the web app and Caddy (which gets HTTPS certificates by itself). A VPS with 1 GB of memory and some swap is enough for one person.

> The images are built by CI on every push, but this exact stack has not been started end to end by the author yet. Expect to read a log or two the first time.

## 1. Before you start

- A server with Docker and the Compose plugin (`sudo apt install docker.io docker-compose-v2`, then `sudo usermod -aG docker $USER` and log in again). 1 GB of memory works if the server has swap (check with `free -h`).
- Ports 80 and 443 open **in two places** on Oracle Cloud: the instance's security list or network security group in the Oracle console (ingress TCP 80 and 443 from 0.0.0.0/0), and the server's own firewall:
  ```bash
  sudo iptables -I INPUT 5 -p tcp --dport 80 -j ACCEPT
  sudo iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT
  sudo apt install -y iptables-persistent && sudo netfilter-persistent save
  ```
  Open nothing else; the database stays private inside Docker.
- Two DNS **A records** pointing at the server's public IP: `zerodue.ashontech.in` (the app) and `zerodue-api.ashontech.in` (the API). Both sit under one domain so the sign-in cookie stays same-site.
- The server does not build anything. CI builds the two images on every push to `main` and publishes them to the GitHub container registry. After the first publish, open GitHub → your profile → **Packages**, and for both `zerodue-api` and `zerodue-web` choose **Package settings → Change visibility → Public** so the server can pull them without a login. They contain no secrets (passwords and keys are given to the server at run time).

## 2. Set it up

```bash
git clone https://github.com/Ashwin-Selvaraj/zerodue.git
cd zerodue/deploy
cp .env.example .env
```

Edit `.env`:

| Setting                                   | What to put                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| `WEB_DOMAIN`, `API_DOMAIN`                | already set to your two names                                                               |
| `POSTGRES_PASSWORD`                       | `openssl rand -hex 24` (letters and digits only, so it is safe inside the database address) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | two different values from `openssl rand -base64 48`; the API refuses placeholders           |
| `VAPID_*` (optional)                      | `npx web-push generate-vapid-keys`; without them reminders show in the app but not as push  |

The web image has the API address baked in when CI builds it (`https://zerodue-api.ashontech.in`). If you ever change the API name, set a repository variable `API_URL` in GitHub (**Settings → Secrets and variables → Actions → Variables**) and push again. For push notifications also set a variable `VAPID_PUBLIC_KEY` there.

Then start it:

```bash
docker compose -f docker-compose.prod.yml --env-file .env up -d --pull always
docker compose -f docker-compose.prod.yml ps        # everything should be "running" / "healthy"
curl https://zerodue-api.ashontech.in/health        # {"service":"ZeroDue API","status":"ok"}
```

The API applies database migrations every time it starts. Caddy fetches the HTTPS certificates on its own once both names point at the server and ports 80 and 443 are open.

### If the server already has Caddy (or another web server) on ports 80 and 443

Our own Caddy would clash with it, so switch ours off and let the existing one pass the two names on:

```bash
docker compose -f docker-compose.prod.yml -f docker-compose.shared.yml --env-file .env up -d --pull always
sudo nano /etc/caddy/Caddyfile      # add the two entries from Caddyfile.shared at the bottom
sudo systemctl reload caddy
```

The app then listens on `127.0.0.1:3100` and the API on `127.0.0.1:4100`, reachable only from the server itself. Use the same `-f` pair whenever you update. Create the two DNS records first, or the certificates cannot be issued.

## 3. First use

1. Open `https://zerodue.ashontech.in`, create your account.
2. Set `ALLOW_SIGNUP=false` in `.env` and run the `up -d` command again, so nobody else can register.
3. In the app, install it (browser menu → Install, or Add to Home Screen on iPhone). Notifications need this on iPhone.

## 4. Back up the database

The app has an encrypted backup (**More → Your data**). Keep that too, but also copy the database off the server regularly. A nightly dump:

```bash
# crontab -e
15 2 * * * cd /path/to/zerodue/deploy && docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U zerodue zerodue | gzip > /var/backups/zerodue-$(date +\%F).sql.gz
```

Copy those files somewhere that is not this server. To restore into an empty database:

```bash
gunzip -c zerodue-2026-11-05.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U zerodue zerodue
```

Try a restore once before you need it.

## 5. Update

```bash
# wait until the CI run for your push has finished (the "Docker images" job publishes the new images)
cd zerodue && git pull
cd deploy && docker compose -f docker-compose.prod.yml --env-file .env up -d --pull always
```

Migrations run on start. Take a dump first if the update touches the database (check the commit messages for `prisma`).

## 6. The Android app

Every push builds an APK in GitHub Actions (**Actions → the latest run → Artifacts**).

- `zerodue-debug-apk` is for trying things. It also allows plain `http`, so it can talk to a server on your home network.
- `zerodue-release-apk` appears once you add the signing secrets below. It only talks to `https`, so use it with the deployment above.

Install either by copying the file to the phone and allowing installs from that source. In the app: **More → Phone capture → Pair a phone** on the web shows a QR code; tap **Scan QR code** on the phone (it asks for the camera). You can also type the API address (`https://zerodue-api.ashontech.in`) and the code.

### Signing the release APK with your own key

Do this once and keep the key forever: Android will not update an app that was signed with a different key.

```bash
keytool -genkeypair -v -keystore zerodue-release.keystore -alias zerodue \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -i zerodue-release.keystore | pbcopy   # macOS; on Linux: base64 -w0 zerodue-release.keystore
```

In the GitHub repository, **Settings → Secrets and variables → Actions**, add:

| Secret                      | Value                           |
| --------------------------- | ------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | the base64 text you just copied |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password you chose |
| `ANDROID_KEY_ALIAS`         | `zerodue`                       |
| `ANDROID_KEY_PASSWORD`      | the key password you chose      |

Store the keystore file and both passwords in your password manager. Then re-run the workflow. Anyone with read access to a public repository can download its artifacts, but the APK holds no secrets: your server address and data only go in after you pair.

## Notes

- **One API instance.** The reminder and due-date jobs run inside the API. If you ever run a second instance, set `SCHEDULER=false` on it.
- **Reverse proxy.** `TRUST_PROXY=true` is already set in the compose file, which tells the API to read the client address from Caddy. Leave it off if you put the API directly on the internet.
- **Logs.** `docker compose -f docker-compose.prod.yml logs -f api`. The API's own log lines carry no amounts or message text.
