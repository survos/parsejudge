import { Effect, Schema } from "effect";
import { HttpClientRequest } from "effect/http";
import { decodeBody, sendJson } from "./http.ts";
import { joinNonEmpty } from "./json.ts";
import type { Plugin } from "./plugin.ts";
import { credential, done, type ProviderAdapter } from "./provider.ts";

/**
 * Local build: rusto-server (github.com/byrizki/rusto-rs, crates/rusto-server), the open-source PP-OCRv6 engine
 * behind a Mistral-compatible POST /v1/ocr. The page goes inline as a data: URI, so the server needs no host allowlist.
 * RUSTO_OCR_URL is the server's base URL; RUSTO_OCR_KEY is optional (only when the server sets OCR_API_KEY).
 */
const Ocr = Schema.Struct({ pages: Schema.Array(Schema.Struct({ markdown: Schema.String })) });

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const rusto: ProviderAdapter = {
  id: "rusto",
  credentialKeys: ["RUSTO_OCR_URL", "RUSTO_OCR_KEY"],
  // One engine per model by default: keep a small server from queueing a whole run at once.
  maxConcurrency: 2,
  submit: Effect.fn("rusto.submit")(function* (page, config, credentials) {
    const url = yield* credential("rusto", credentials, "RUSTO_OCR_URL");
    const key = credentials.RUSTO_OCR_KEY;
    const image = yield* page.image;
    let request = HttpClientRequest.post(`${url.replace(/\/+$/, "")}/v1/ocr`).pipe(
      HttpClientRequest.bodyJsonUnsafe({
        ...config,
        document: { type: "image_url", image_url: `data:image/png;base64,${toBase64(image)}` },
      }),
    );
    if (key) request = request.pipe(HttpClientRequest.bearerToken(key));
    const response = yield* sendJson("rusto", request);
    const { pages } = yield* decodeBody("rusto", Ocr, response.body);
    return done({ markdown: joinNonEmpty(pages.map((p) => p.markdown)), raw: response.body });
  }),
};

/** The public build has none. Self-hosted builds alias `#plugins` to their own module with the same export. */
export const plugins: ReadonlyArray<Plugin> = [
  {
    providers: [rusto],
    presets: [
      { id: "rusto_ppocrv6_tiny", provider: "rusto", label: "rusto PP-OCRv6 tiny", mode: "tiny", config: { model: "tiny" }, listPriceUsdPerPage: 0, hosted: true },
      { id: "rusto_ppocrv6_small", provider: "rusto", label: "rusto PP-OCRv6 small", mode: "small", config: { model: "small" }, listPriceUsdPerPage: 0, hosted: true },
      // layout_reading: rusto-core's column-aware line order (OcrRunOptions::layout_reading), no layout model.
      { id: "rusto_ppocrv6_tiny_reading", provider: "rusto", label: "rusto PP-OCRv6 tiny + reading order", mode: "tiny", config: { model: "tiny", layout_reading: true }, listPriceUsdPerPage: 0, hosted: true },
      { id: "rusto_ppocrv6_small_reading", provider: "rusto", label: "rusto PP-OCRv6 small + reading order", mode: "small", config: { model: "small", layout_reading: true }, listPriceUsdPerPage: 0, hosted: true },
    ],
  },
];
