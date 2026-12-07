# Parse Judge with rusto, self-hosted

This fork (branch `survos-local`) runs [Parse Judge](https://github.com/reductoai/parsejudge) locally with one
extra parser: [rusto-server](https://github.com/byrizki/rusto-rs/tree/main/crates/rusto-server), the open-source
PP-OCRv6 engine behind a Mistral-compatible `POST /v1/ocr`.

## What it changes

- **`packages/core/src/plugins.ts`**: a `rusto` provider through the `#plugins` hook, with two presets,
  `rusto_ppocrv6_tiny` and `rusto_ppocrv6_small`. The page goes to rusto inline as a `data:` URI, so the server
  needs no `OCR_ALLOWED_HOSTS`. Reads `RUSTO_OCR_URL` (and `RUSTO_OCR_KEY` if the server sets `OCR_API_KEY`).
  Two more presets, `rusto_ppocrv6_tiny_reading` and `rusto_ppocrv6_small_reading`, send `"layout_reading": true`,
  which turns on rusto-core's column-aware line order (`OcrRunOptions::layout_reading`). Upstream rusto-server does
  not accept that field yet (it is ignored, so those presets match the plain ones); it needs a three-line server
  patch that passes it through to `detect_text`.
- **No public tunnel**: the Reducto adapter uploads the page bytes (`/upload`, then `reducto://`) and the Mistral
  adapter sends a `data:` URI, so no provider has to fetch from `PUBLIC_URL`. The upstream README's cloudflared step
  is not needed.
- **Plain OpenAI key**: when `OPENAI_API_KEY` is set, the judge uses it instead of OIDC workload identity.
- **Mistral** reads `MISTRAL_API_KEY` from `.dev.vars` like the hosted parsers, instead of asking per run.

The upstream behaviour is unchanged when those variables are not set, except the inline-image adapters.

## Run it

```sh
# rusto-server, from github.com/byrizki/rusto-rs
OCR_MODELS_DIR=/path/to/models OCR_LISTEN=127.0.0.1:8895 cargo run -p rusto-server --release   # models/tiny, models/small

# parse judge
pnpm install && pnpm --filter ./apps/web build
cd apps/api && cp .dev.vars.example .dev.vars
#   add: OPENAI_API_KEY, REDUCTO_API_KEY, MISTRAL_API_KEY, RUSTO_OCR_URL=http://127.0.0.1:8895,
#        BLOB_SIGNING_KEY, CREDENTIALS_KEY, AUTH_KEY (openssl rand -base64 32), AUTH_MODE=dev
npx wrangler d1 migrations apply parsejudge --local
npx wrangler dev
```

Upload with `POST /v1/documents?filename=x.pdf` (header `x-parsejudge-user: you@example.test`), then
`POST /v1/runs` with `documentIds` and `presetIds`.

PDFs over 5 MB are split in a container; under Podman that container does not start (`crun: cannot set memory
swappiness with cgroupv2`), so keep PDFs under 5 MB or use Docker Desktop.
