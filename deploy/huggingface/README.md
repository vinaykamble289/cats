---
title: HireFlow
emoji: 💼
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# HireFlow

Recruitment platform. This Space only holds a one-line `Dockerfile` that pulls the prebuilt image.

## Deploying (free, no card needed)

1. **Build and push the image** from the project root (Docker Hub free account):
   ```sh
   docker login
   docker build -f Dockerfile.allinone \
     --build-arg VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co \
     --build-arg VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY \
     --build-arg VITE_COMPANY_NAME="Your Company" \
     -t <dockerhub-user>/hireflow:latest .
   docker push <dockerhub-user>/hireflow:latest
   ```
2. **Create a Space** on huggingface.co: New Space → SDK **Docker** → Blank → visibility **Public**.
3. **Copy this folder** (`README.md` and `Dockerfile`) into the Space repo, set your Docker Hub user in `Dockerfile`, then commit and push (or upload both files in the web UI).
4. **Space Settings → Variables and secrets**. Add each one as a *Secret*:
   | Name | Value |
   |---|---|
   | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` | from Supabase |
   | `DATABASE_URL` | Supabase session pooler URL |
   | `INTERNAL_API_KEY` | long random string |
   | `APP_URL`, `CORS_ORIGINS` | `https://<hf-user>-<space-name>.hf.space` |
   | `COMPANY_NAME`, `DEFAULT_CURRENCY`, `STORAGE_BUCKET` | as in `.env` |
   | `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_FAST_MODEL` | AI |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | email |
   | `IMAP_*` | optional |

   Do **not** set `PORT`, `GATEWAY_PORT`, `*_URL` or `REDIS_URL`. The image already sets them for a single container.
5. **Supabase → Authentication → URL Configuration**: set the Site URL and add a redirect URL with the Space URL.
6. To update, push a new image, then use **Factory rebuild** in the Space settings.

## Notes
- Free Spaces sleep after about 48 h without visits, and the first visit after that takes about a minute.
- If emails fail to send, the host may block SMTP ports. Use a free SMTP relay such as Brevo (`smtp-relay.brevo.com`, port 587 or 2525).
