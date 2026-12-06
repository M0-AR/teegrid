# Release guide

## What a release publishes

Pushing a tag such as `v1.0.0` runs `.github/workflows/release.yml` and publishes two multi-architecture images to GitHub Container Registry:

```text
ghcr.io/<owner>/<repo>/api:1.0.0
ghcr.io/<owner>/<repo>/api:1.0
ghcr.io/<owner>/<repo>/api:sha-<commit>
ghcr.io/<owner>/<repo>/web:1.0.0
ghcr.io/<owner>/<repo>/web:1.0
ghcr.io/<owner>/<repo>/web:sha-<commit>
```

Version tags also move `latest`. Each image is built for `linux/amd64` and `linux/arm64`, with build provenance and SBOM attestations attached. `workflow_dispatch` publishes `sha-*` tags without moving `latest`.

## Before the first release

1. Set the repository variable `NEXT_PUBLIC_API_URL` to the public API origin, for example `https://api.example.com`. The frontend bakes this value in at build time.
2. Ensure Actions has package write permission. The workflow uses the repository `GITHUB_TOKEN`; no extra registry secret is required.
3. Make the GHCR packages public if anonymous pulls are intended. New packages are private by default.
4. Confirm the repository license and the public-release scope. Do not publish internal gap reports, credentials, or customer data.

## Cut a release

```bash
git tag v1.0.0
git push origin v1.0.0
```

Or run the workflow manually from the Actions tab. The workflow can also be run with `gh`:

```bash
gh workflow run release.yml
```

## Verify an image

Check the manifest and both platforms:

```bash
docker buildx imagetools inspect ghcr.io/<owner>/<repo>/api:1.0.0
```

Verify the provenance attestation:

```bash
gh attestation verify oci://ghcr.io/<owner>/<repo>/api:1.0.0 --owner <owner>
```

The command prints the signing workflow, commit, and build inputs. The SBOM attestation is attached to the same digest and can be inspected with the GitHub attestation tooling or `cosign`.

## Deploy

A minimal runtime needs PostgreSQL 17, Redis 7, the API image, and the web image. Required API environment:

```text
NODE_ENV=production
PORT=4000
DATABASE_URL=postgres://<app-user>:<password>@<host>:5432/<database>
REDIS_URL=redis://<host>:6379
JWT_SECRET=<at least 32 random characters>
COOKIE_SECRET=<at least 32 random characters>
APP_ORIGIN=https://<web-origin>
METRICS_TOKEN=<optional bearer token for /metrics>
```

Run migrations with the admin database URL before starting the API:

```text
DATABASE_ADMIN_URL=postgres://<admin-user>:<password>@<host>:5432/<database>
APP_DB_PASSWORD=<runtime-role password>
```

The `api` image contains `dist/db/migrate.js` and `dist/db/seed.js`. Do not run the seed in production.

The `web` image serves Next.js standalone output on port 3000. It needs no runtime API URL variable if it was built with the correct `NEXT_PUBLIC_API_URL`; the build-time value is what the browser uses.

## Rollback

Deploy a previous digest or version tag. Migrations are forward-only; take a database backup before applying a release that changes the schema.
