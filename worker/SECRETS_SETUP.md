# Worker secrets setup

## Secret names used by the deploy workflow

The workflow reads these GitHub Actions secrets:

- `CLOUDFLARE_API_TOKEN` — required to deploy.
- `CLOUDFLARE_ACCOUNT_ID` — required to deploy.
- `GITHUB_TOKEN` — GitHub's workflow token; GitHub provides it automatically.
- `BUILDER_PASSCODE` — synced to the Worker when set.
- `MARLEY_WEBHOOK_URL` — optional; synced to the Worker when set.

The workflow skips deployment with a notice if either required Cloudflare secret is missing. It syncs `GITHUB_TOKEN`, `BUILDER_PASSCODE`, and `MARLEY_WEBHOOK_URL` only when their values are available.

## Add the Cloudflare secrets

1. In the repository, open **Settings → Secrets and variables → Actions → New repository secret**.
2. For `CLOUDFLARE_API_TOKEN`, create a token in Cloudflare at **My Profile → API Tokens**. Use the **Edit Cloudflare Workers** template, then paste the generated token as the secret value in GitHub.
3. For `CLOUDFLARE_ACCOUNT_ID`, open **Workers & Pages** in Cloudflare and copy the **Account ID** from the overview sidebar. Paste it as the secret value in GitHub.
4. Save each secret with the exact name shown above.

## Add Worker-specific values if needed

Use the same **Settings → Secrets and variables → Actions → New repository secret** page to add `BUILDER_PASSCODE` with the passcode used by the Worker, and `MARLEY_WEBHOOK_URL` with the webhook URL if that integration is enabled. These values are not provided by Cloudflare. Do not create or paste a `GITHUB_TOKEN`; GitHub Actions supplies it for the workflow.