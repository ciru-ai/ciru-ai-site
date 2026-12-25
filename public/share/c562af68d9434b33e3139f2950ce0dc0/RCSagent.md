# Ciru RCS — Agent & CLI Reference (`RCSagent.md`)

This guide gives coding agents, benchmarks, and automation scripts everything needed to discover, launch, query, and inspect **Ciru RCS** on Apple Silicon (M5 / M6, macOS 27.0+) without using the GUI.

> **Bundled location:** `/Applications/Ciru RCS.app/Contents/Resources/RCSagent.md`

---

### Changes in 0.2.0-beta.40

- **GLM-5.4 (`glm-5.4`, 750B MXFP8 Loop):** New multi-Mac model in both editions for 2 Macs (512 GB each) or 4 Macs (256 GB each) joined by Thunderbolt 5 RDMA. Ships with `balanced` (256K, low reasoning), `reasoning` (256K, max reasoning), and `long-context` (512K, low reasoning) presets, 8 concurrent slots, native MXFP8 weights with BF16 precision, built-in MTP + ContextCopy drafting, and optional DFlash2 drafting (`Inferact/GLM-5.4-DFlash2`, 3.8 GB, installed on all participating Macs from **Files → Install DSpark**).
- **DeepSeek-V4.1-Flash-1214 BOS Guard:** Turns on a non-BOS MoE expert guard by default on DeepSeek-V4.1-Flash-1214 (native and CVQ) to stop occasional doubled words around line breaks on short prompts. Toggle **BOS Guard** (On / Off) in the Models loader, pass `nonBosGuard` to API/MCP launch or placement calls, pass `--non-bos-guard` / `--no-non-bos-guard` to the headless launcher, or set `RCS_DSV41_NON_BOS_GUARD=0` / `1`. DeepSeek-V4.1-Flash (1017) keeps the guard off by default.
- **DeepSeek SSD-backed Engram by default:** Both editions now use SSD-backed Engram rows across all memory sizes and check peer compatibility before placing borrowed DeepSeek runs so missing lender support surfaces cleanly.
- **DeepSeek Harness one-click setup:** Adds the desktop app profile (`~/.dsh/profiles/desktop/cordis.patch.yml`), configures `maxRequestImages: 16` and `imageOffloadCountQuantum: 10` to match the server's 16-image per-request limit, and writes `input: [text, image]` when vision is enabled.
- **Sampling & tool-call fixes:** Exact GPU `top_k` + `top_p` sampling across all models, and a fix in Amazon Ergo tool calls so literal `#` and `@` characters (comments, decorators) are preserved cleanly.
- **Daily update check:** Quietly checks the signed update feed once a minute after launch and once a day thereafter (disable with `CIRU_RCS_NO_AUTO_UPDATE_CHECK=1`; never installs automatically).

### Changes in 0.2.0-beta.39

This is the first edition signed with a Developer ID and notarized by Apple. Automatic updates are signed from here on, and the app checks the signature before it installs one. The app looks for a new version a minute after it opens and then once a day: it fetches the public update feed from rcs.ciru.ai, sending only its version number, and installs nothing until you choose Update. Set `CIRU_RCS_NO_AUTO_UPDATE_CHECK=1` to turn the daily look off; the update button still works.

- **New Models view:** pick a model tile, choose the Macs under **Run on** (**On this Mac** when there is no cluster), pick a preset, optionally move **Context** to a shorter size, and press the one button (**Download & load** or **Load**). **Files** (**Files on your Macs** in a cluster) shows attached local folders and the copy each Mac holds.
- **Context per load:** a load can ask for a shorter context than its preset's. A shorter context takes less memory, because the KV pool shrinks in the same proportion. For a longer context, choose a longer preset. Agents pass `context` (section 4), headless launches pass `--max-ctx` (section 2).
- **1M presets:** Amazon Ergo has `long-context-1m`. In the Kimi edition, Kimi-K3.1-Pro has `long-context-1m` too.
- **Five new models** in both editions: **Mistral 5** (Nano, Flash and Flash CVQ), **Muse Glimmer 1.5 30B** (with its official DFlash2 companion drafter), and **Nemotron Cascade 3 30B**. Choose Download & load in Models, or attach a complete local folder.
- **Mistral 5:** Attach a folder with `params.json`, `tekken.json`, `consolidated.safetensors.index.json` and all indexed shards. The CVQ edition is self-contained. Leave sampling and output options unset to inherit temperature 1.0, top-p 1.0 and min-p 0.005. Balanced uses high reasoning (131,072 max output), Fast chat uses low reasoning (131,072), and Reasoning uses maximum effort (262,144). Nano and Flash presets turn the factory BF16 weights into 8-bit when the model loads, with nothing more to download, and keep the MXFP4 experts as they are; `pure-quality` runs Balanced on the exact factory weights. Empty assistant turns in multi-turn history are handled cleanly. See [the measurements](https://rcs.ciru.ai/mistral-5) for workload details.
- **Muse Glimmer 1.5 30B (`muse-glimmer-1-5-30b`):** Text-only inference (`--no-vision`, rejecting image/video requests with HTTP 400) with official DFlash2 companion drafter (`meta-models/Muse-Glimmer-1.5-30B-assistant`, auto-installed and auto-paired for local folders), ATEM reasoning (`low`, `medium`, `high`, `xhigh`, default `xhigh`; `enable_thinking=false` maps to `low`), tool calls, temperature 1.0, top-p 0.95, top-k 64, and 65,536 default output tokens across 256K (`balanced`) and 1M (`long-context`) presets, which run the factory BF16 weights as 8-bit, made when the model loads; `pure-quality` runs `balanced` on the exact BF16 weights.
- **Nemotron Cascade 3 30B (`nemotron-cascade-3-30b-a3b`):** Hybrid Mamba2 + MoE with 256K (`balanced`) and 1M (`long-context`) presets that run the factory BF16 weights as 8-bit + BF16, made when the model loads (`pure-quality` runs `balanced` on the exact BF16 weights), hybrid ContextCopy, thinking enabled by default, XML tool calls, temperature 1.0, top-p 0.95, top-k disabled (accepts `top_k: -1`), and 65,536 default output tokens.
- **Qwen4 loop adapter:** Qwen4-35B-A3B M5 Ultra W8 and Qwen4-35B-A3B CVQ download a 24.5 MB loop adapter with the model, or before the next load when the model is already on the Mac. The app fetches it from its publisher's repository, `sliderforthewin/Looped-Qwen4-35B-A3B` (folder `mlx/default_t3` at a pinned revision, MIT license), checks each file's SHA-256, and keeps it in `Qwen4-35B-A3B-LoopAdapter-mlx-t3-1574631b` beside the models. The app does not include the adapter; it stays under its publisher's license. With it, `reasoning_effort: "xhigh"` runs Qwen4's deeper looped reasoning, and every other effort runs as before. Macs with less than 256 GB neither download nor use it. Before a load it gets one try, and a stalled connection is given up after about ten seconds. If the download fails, the model still loads without it, a note says so, and XHigh then runs without the deeper looped reasoning (one pass, as on a Mac without the adapter).
- Universal `extra_body` unpacking promotes standard serving options (`enable_thinking`, `reasoning_effort`, `chat_template_kwargs`, sampling knobs) across all OpenAI-compatible clients. We tested the new models on a 512 GB M5 Ultra; smaller memory configurations are targets.

### Earlier fixes in 0.2.0-beta.38

- RCS retries interrupted downloads and resumes partial files on servers that support ranges. Cancelling a download also stops pending retries.
- Local Ergo folders inherit the catalog sampling defaults. RCS keeps the previous engine log for troubleshooting.
- Cluster selection adjusts when the number of Macs or the preset changes. Pi uses paths relative to the selected workspace.
- DeepSeek V4.1 fixes a GPU stall during generation. With vision enabled, the engine can reuse the unchanged part of a cached prompt in memory or on disk up to the first changed image.
- Long single-line prompts now tokenize off the main request loop so other streams can continue.
- DeepSeek and Ergo preserve literal tool markers in arguments. Kimi Edition also preserves literal Kimi markers in replies and arguments. Only act on complete calls.
- Kimi fixes an intermittent error when processing prompts in smaller chunks to fit available memory.

## 1. Quick Start — Connect to a Running Instance

Whenever a model is running in Ciru RCS (via the GUI or headless CLI), it exposes a standard OpenAI-compatible HTTP/SSE server on **`http://127.0.0.1:18753`** with model alias **`main`**.

### Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` (or `/healthz`) | Lightweight liveness check |
| `GET` | `/status` (or `/v1/status`, `/rcs/status`) | Live engine telemetry. The app always fills in `model_id`, `preset`, the active `max_ctx`, `max_slots`, `world_size`, `active_requests`, `active_slots`, `waiting`, `supports_multimodal`, `dspark_active` and `draining`; the engine adds its own figures, such as `rss_gib` and `kv_pages_total`, and DeepSeek’s `engram_mode`, `non_bos_guard`, `non_bos_guard_active` and `non_bos_guard_experts`, plus `rdma_rails`, `rdma_topo` and `rdma_mtu` on several Macs |
| `GET` | `/v1/models` | OpenAI model list (`"id": "main"` + active context metadata) |
| `POST` | `/v1/chat/completions` | Chat completions (streaming SSE and non-streaming, tool calls, reasoning, vision `image_url`) |
| `POST` | `/v1/messages` | Anthropic Messages API (streaming SSE and non-streaming, `tool_use`, `thinking` blocks) |
| `POST` | `/v1/completions` | Raw text completions |
| `GET` | `/metrics` | Speed in Prometheus text format, for every client together (Pi, harnesses, several agents at once): generation tok/s over the last second, requests in flight, PP and TG over the requests that finished in the last minute, the last finished request's PP / TG / time to first token, and counters for Prometheus `rate()`. Nothing is added per token. No API key needed from a program on this Mac; a web page in a browser, and any other device, needs the same key as `/v1/*` |

With an API key set, `/metrics` stays keyless only for a request from this Mac that has no `Origin` header and whose `Host` is `localhost` or `127.0.0.1` (what `curl http://127.0.0.1:18753/metrics` and the app send). Any other request without the key gets `401` "Invalid or missing API key. Pass Authorization: Bearer <key> or X-API-Key.". A key may hold characters beyond plain ASCII when the client sends it as UTF-8; a wrong key always gets `401`.

The server answers `431 Request Header Fields Too Large` (`{"error": {"message": "The request headers are too large. Send fewer or shorter headers.", "type": "invalid_request_error"}}`, in the Anthropic shape on `/v1/messages`) when a request has more than 100 header lines, more than 64 KiB of header lines in total, or a request line longer than 8 KiB. The request line and headers must arrive within 30 seconds in total, otherwise the connection is closed without an answer.

### Minimal Verification Commands

```bash
# 1. Check health and active configuration (context, slots, memory; RDMA rails on several Macs)
curl -s http://127.0.0.1:18753/status | python3 -m json.tool

# 2. See generation (TG) and prompt (PP) speed; run it during a request to see it live
curl -s http://127.0.0.1:18753/metrics | grep -v '^#'

# 3. Send a streaming chat completion
curl -sN http://127.0.0.1:18753/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "main",
    "messages": [{"role": "user", "content": "Say hello in five words."}],
    "max_tokens": 128,
    "temperature": 0.0,
    "stream": true
  }'
```

### Reasoning / Thinking Controls

Pass `reasoning_effort` (top-level or inside `chat_template_kwargs`) on models that support reasoning:

- `"reasoning_effort": "off" | "none" | "low" | "medium" | "high" | "max"` (normalized per model; invalid values return HTTP 400)
- `"chat_template_kwargs": {"enable_thinking": false}` to disable thinking on models that support non-thinking mode

---

### DeepSeek tool calls

Send a nonempty OpenAI `tools` array with each chat request that allows native calls.
Omitted or empty tools leave native markup in the answer. `tool_choice="none"`
disables calls. Required and named choices need declared tools. The client router
handles custom tags such as `<terminal>`. Treat reasoning as text only.

For a stream, group argument fragments by tool index. Wait for a successful
`tool_calls` finish before decoding and validating each JSON object against the
declared tool. Discard provisional calls on errors, disconnects or a length cutoff.

## 2. Headless CLI Launcher (No GUI Required)

The bundled launcher runs the OpenAI server and native inference worker directly from Terminal or a launchd service:

```bash
LAUNCH="/Applications/Ciru RCS.app/Contents/Resources/runtime/launch"
```

### CLI Flags

| Flag | Required | Default | Description |
| --- | --- | --- | --- |
| `--model-dir <PATH>` | Yes | — | Local path to the downloaded model directory (default app storage: `~/Library/Application Support/Ciru RCS/models/<model-id>`) |
| `--recipe <ID>` | Yes | — | Model recipe identifier (see table below) |
| `--preset <NAME>` | Yes | — | Preset name for that recipe (e.g. `balanced`, `long-context`, `reasoning`, `swarm`, `speed`) |
| `--host <ADDR>` | No | `127.0.0.1` | Bind address for the OpenAI HTTP server (use `0.0.0.0` or a LAN/Tailscale IP only on trusted networks) |
| `--port <PORT>` | No | `18753` | HTTP server port; only `18753` is accepted |
| `--workspace <PATH>` | No | auto | Working directory for runtime scratch/logs |
| `--dist-rank <R>` | No | `0` | This Mac's place in a multi-Mac run (`0` = Coordinator, `1..W-1` = Workers) |
| `--dist-world <W>` | No | `1` | Total number of Macs (`1`, `2`, or `4`, depending on model) |
| `--dist-master <HOST:PORT>` | Multi-node | `""` | Bootstrap TCP address of Rank 0 (e.g. `10.0.0.1:29500`) |
| `--dist-topo <PATH>` | No | `""` | Optional custom RDMA topology JSON path (normally auto-discovered) |
| `--dspark-dir <PATH>` | No | `""` | Optional path to local companion drafter weights (DSpark / DFlash2 for Kimi Edition, GLM-5.4, Ergo, Qwen4, or Muse Glimmer; pass `0` to disable) |
| `--shard-host-map <JSON>` | No | `""` | Optional JSON map for split-shard remote loading |
| `--model-alias <NAME>` | No | `main` | Custom OpenAI served model ID alias (defaults to `main`) |
| `--max-ctx <N>` | No | preset | Run with a shorter context than the preset's, in tokens: a multiple of `1024`, at least `32768` (or the preset's own size if that is smaller), and never above the preset's own. The app checks this; the headless launcher checks only that N is positive, so keep to the rule yourself. For a longer context choose a longer preset. Pass `--kv-pages` scaled by the same proportion (preset pages × N ÷ preset context, rounded up), as the app does; without it the KV pool keeps the preset's size |
| `--kv-pages <N>` | No | preset | Override paged KV cache pool size (64 tokens/page; e.g. `4096` = 256K pool) |
| `--max-slots <N>` | No | preset | Override maximum concurrent sequence slots |
| `--chunk <N>` | No | preset | Override prefill chunk size in tokens (used automatically across multi-Mac runs so every participating Mac uses the same chunk size) |
| `--lossless-prefill` | No | off | Run DeepSeek-V4.1-Flash prefill at full FP16/BF16 precision instead of INT8 (sets `RCS_PREFILL_INT8=0`; add `RCS_IDX_INT8=0` to turn off INT8 everywhere) |
| `--vision` / `--no-vision` | No | auto (on for one Mac) | Explicitly turn multimodal vision on or off on vision-capable models such as DeepSeek-V4.1-Flash (overrides `RCS_VISION`; single-Mac runs only) |
| `--non-bos-guard` / `--no-non-bos-guard` | No | auto (on for 1214) | Explicitly turn the DeepSeek-V4.1-Flash-1214 non-BOS MoE expert guard on or off (overrides `RCS_DSV41_NON_BOS_GUARD`; prevents occasional doubled words around line breaks on short prompts) |
| `--max-request-body-mb <MB>` | No | `64` / `256` | Override HTTP request body ceiling in MiB (default 64 MiB text / 256 MiB multimodal; HTTP 413 if exceeded) |
| `--model-spec <PATH>` | No | `""` | Path to a custom local model spec JSON (used automatically by **Add local…** so custom folders launch cleanly from read-only signed app bundles) |
| `--cvq-dir <PATH>` | No | `""` | Path to packed Inkling-2 CVQ directory (`codebook256.u8` + `L{i}_{w13,w2}.{vq4,g4}`) |
| `--cvq-mode <MODE>` | No | preset | Packed CVQ tier for Inkling-2-Mini (`cvq3` or `cvq4`) |
| `--loop-adapter-dir <PATH>` | No | `""` | Qwen4 loop adapter folder holding `loop_adapter_mlx.safetensors` and its `.json` (the app passes the one it downloaded and checked; `0` runs without one; empty looks beside the model folder). Used on Macs with 256 GB or more |

Example: Qwen4-35B-A3B M5 Ultra W8 `balanced` (256K, 8,192 pages) at 128K is `--max-ctx 131072 --kv-pages 4096`.

> **Tip:** Only one server can listen on port `18753` at a time. Stop the engine in the Ciru RCS GUI before launching headlessly.

---

## 3. Model Recipes, Presets & Node Requirements

Default download directory on macOS:
`~/Library/Application Support/Ciru RCS/models/<model-id>`

| Model | `--recipe` ID | Presets (`--preset`: context, slots) | Macs (`--dist-world`) | Memory per Mac (minimum) | Edition |
| --- | --- | --- | --- | --- | --- |
| **Liquid LFM3 1.7B** | `lfm3-1.7b-q4` | `speed` 64K, 1 slot; `context` 256K, 1 slot; `swarm` 64K, 2 slots | 1 | 8 GB (`speed`), 16 GB (`context`, `swarm`) | Both |
| **Mistral 5 Nano** | `mistral-5-nano` | `balanced` 1M, 8 slots; `fast-chat` 1M, 8 slots; `reasoning` 1M, 8 slots; `pure-quality` 1M, 8 slots | 1 | 128 GB | Both |
| **Mistral 5 Flash** | `mistral-5-flash` | `balanced` 1M, 8 slots; `fast-chat` 1M, 8 slots; `reasoning` 1M, 8 slots; `pure-quality` 1M, 8 slots | 1 | 512 GB | Both |
| **Mistral 5 Flash CVQ** | `mistral-5-flash-cvq` | `balanced` 512K, 8 slots; `fast-chat` 512K, 8 slots; `reasoning` 512K, 8 slots | 1 | 256 GB | Both |
| **Muse Glimmer 1.5 30B** | `muse-glimmer-1-5-30b` | `balanced` 256K, 8 slots; `long-context` 1M, 8 slots; `pure-quality` 256K, 8 slots | 1 | 96 GB (`balanced`, `pure-quality`), 192 GB (`long-context`) | Both |
| **Nemotron Cascade 3 30B** | `nemotron-cascade-3-30b-a3b` | `balanced` 256K, 8 slots; `long-context` 1M, 8 slots; `pure-quality` 256K, 8 slots | 1 | 96 GB (`balanced`, `pure-quality`), 128 GB (`long-context`) | Both |
| **Inkling-2-Mini** | `inkling-2-mini` | `balanced` 256K, 8 slots; `pure-quality` 256K, 8 slots; `long-context` 1M, 8 slots | 1 | 32 GB (`balanced`), 48 GB (`pure-quality`, `long-context`) | Both |
| **Inkling-2-Mini CVQ** | `inkling-2-mini-cvq` | `cvq3-balanced` 256K, 8 slots; `cvq3-1m` 1M, 8 slots; `cvq4-balanced` 256K, 8 slots; `cvq4-1m` 1M, 8 slots | 1 | 32 GB (`cvq3-balanced`), 48 GB (`cvq3-1m`, `cvq4-1m`), 36 GB (`cvq4-balanced`) | Both |
| **GLM-5.3-Flash CVQ** | `glm-5.3-flash-cvq` | `balanced` 256K, 8 slots; `long-context` 528K, 8 slots; `fast-chat` 256K, 8 slots | 1 | 256 GB | Both |
| **GLM-5.4** | `glm-5.4` | `balanced` 256K, 8 slots; `reasoning` 256K, 8 slots; `long-context` 512K, 8 slots | 2, 4 | 448 GB each on 2 Macs; 224 GB each on 4 Macs | Both |
| **Ling 3.2 Air** | `ling32-air-fp8` | `speed` 256K, 8 slots; `context` 256K, 8 slots; `swarm` 256K, 8 slots | 1 | 256 GB | Both |
| **DeepSeek-V4.1-Flash-1214** | `deepseek-v4.1-flash-1214` | `balanced` 1M, 32 slots; `reasoning` 1M, 32 slots; `swarm` 1M, 128 slots | 1, 2, 4 | 448 GB; 224 GB each on 2 Macs; 128 GB each on 4 Macs | Both |
| **DeepSeek-V4.1-Flash** | `deepseek-v4.1-flash-1017` | `balanced` 1M, 32 slots; `reasoning` 1M, 32 slots; `swarm` 1M, 128 slots | 1, 2, 4 | 448 GB; 224 GB each on 2 Macs; 128 GB each on 4 Macs | Both |
| **DeepSeek-V4.1-Flash-1214 CVQ** | `deepseek-v4.1-flash-cvq` | `balanced` 256K, 32 slots; `long-context` 512K, 32 slots; `reasoning` 256K, 32 slots; `ultra-context` 1M, 32 slots | 1, 2 | 224 GB (`balanced`, `reasoning`), 256 GB (`long-context`, `ultra-context`); 128 GB each on 2 Macs | Both |
| **Amazon Ergo 1.1T-A55B CVQ** | `ergo-cvq` | `balanced` 256K, 8 slots; `long-context` 512K, 8 slots; `long-context-1m` 1M, 8 slots | 1, 2 | 448 GB; 224 GB each on 2 Macs | Both |
| **Qwen4-35B-A3B M5 Ultra W8** | `qwen4-35b-a3b-m5-ultra-w8` | `balanced` 256K, 16 slots; `long-context` 1M, 16 slots | 1 | 96 GB (`balanced`), 128 GB (`long-context`) | Both |
| **Qwen4-35B-A3B CVQ** | `qwen4-35b-a3b-cvq` | `balanced` 256K, 16 slots; `long-context` 1M, 16 slots | 1 | 64 GB (`balanced`), 96 GB (`long-context`) | Both |
| **Qwen4-35B-A3B** | `qwen4-35b-a3b` | `balanced` 256K, 8 slots; `long-context` 1M, 8 slots | 1 | 96 GB (`balanced`), 128 GB (`long-context`) | Both |
| **ERNIE-5.5-Flash-Preview** | `ernie-5.5-flash-preview` | `balanced` 256K, 8 slots; `long-context` 256K, 8 slots | 1 | 192 GB (`balanced`), 256 GB (`long-context`) | Both |
| **Inkling-2-Small** | `inkling-2-small` | `balanced` 256K, 8 slots; `long-context` 512K, 8 slots | 1 | 448 GB | Both |
| **Inkling-2-Small CVQ** | `inkling-2-small-cvq` | `balanced` 256K, 4 slots; `long-context` 512K, 2 slots | 1 | 224 GB (`balanced`), 256 GB (`long-context`) | Both |
| **Kimi-K3.1-Pro** | `kimi-k3.1-pro-mxfp4` | `balanced` 256K, 16 slots; `long-context` 512K, 16 slots; `long-context-1m` 1M, 8 slots | 4 | 448 GB each on 4 Macs | Kimi edition only |

The memory figures are the smallest Mac each preset is admitted on; the app measures what a model really takes on your Mac after its first run. Ling 3.2 Air keeps older preset names: `speed` is shown as **Balanced (256K)**, `context` as **Long Context (512K KV)** and `swarm` as **Heavy Swarm**. Its `context` preset and ERNIE's `long-context` read up to 256K per request with a larger KV pool shared by the slots.

Speeds are not listed here: the Models view shows the measured speed where a model has been timed (it says so when it has not), and `GET /metrics` shows what your Mac does.

Interrupted model downloads retry automatically and resume partial transfers when the server supports it. You can cancel during a retry delay. If storage runs out, free space before retrying.

### What Download & load fetches

| Model | Downloads from | Size | Also downloads |
| --- | --- | --- | --- |
| **Liquid LFM3 1.7B** | `LiquidAI/LFM3-1.7B-MLX-4bit` | 1.0 GB | — |
| **Mistral 5 Nano** | `ciruai/M5-Ultra-128-MXFP4-Mistral-5-Nano` | 63.3 GB | — |
| **Mistral 5 Flash** | `ciruai/M5-Ultra-512-MXFP4-Mistral-5-Flash` | 258.3 GB | — |
| **Mistral 5 Flash CVQ** | `ciruai/M5-Ultra-256-CVQ-Mistral-5-Flash` | 193.9 GB | — |
| **Muse Glimmer 1.5 30B** | `meta-models/Muse-Glimmer-1.5-30B` | 59.6 GB | drafter `meta-models/Muse-Glimmer-1.5-30B-assistant` (5.5 GB) |
| **Nemotron Cascade 3 30B** | `nvidia/Nemotron-Labs-Cascade-3-30B-A3B` | 63.2 GB | — |
| **Inkling-2-Mini** | `thinkingmachines/Inkling-2-Mini` | 20.2 GB | — |
| **Inkling-2-Mini CVQ** | `ciruai/M5-Ultra-256-CVQ-Inkling-2-Mini` | 22.3 GB | the Inkling-2-Mini weights, `thinkingmachines/Inkling-2-Mini` (20.2 GB), if not on the Mac yet |
| **GLM-5.3-Flash CVQ** | `ciruai/M5-Ultra-256-CVQ-GLM-5.3-Flash` | 161.5 GB | — |
| **GLM-5.4** | `zai-org/GLM-5.4` | 780.3 GB | nothing at first (uses built-in MTP drafting); once installed, **Files** offers **Install DSpark** for the optional DFlash2 drafter `Inferact/GLM-5.4-DFlash2` (3.8 GB) across all participating Macs |
| **Ling 3.2 Air** | `inclusionAI/Ling-3.2-air` | 129.3 GB | — |
| **DeepSeek-V4.1-Flash-1214** | `deepseek-ai/DeepSeek-V4.1-Flash-1214` | 510.3 GB | — |
| **DeepSeek-V4.1-Flash** | `deepseek-ai/DeepSeek-V4.1-Flash-1017` | 510.3 GB | — |
| **DeepSeek-V4.1-Flash-1214 CVQ** | `ciruai/M5-Ultra-256-CVQ-DeepSeek-V4.1-Flash` | 396.6 GB | — |
| **Amazon Ergo 1.1T-A55B CVQ** | `ciruai/M5-Ultra-512-CVQ-Amazon-Ergo-1.1T` | 448.6 GB | drafter `Amazon-FMR/Ergo-dspark` (6.5 GB) |
| **Qwen4-35B-A3B M5 Ultra W8** | `ciruai/M5-Ultra-W8-Qwen4-35B-A3B` | 58.4 GB | drafter `RadixArk/Qwen4-35B-A3B-Dflash2` (0.8 GB); loop adapter `sliderforthewin/Looped-Qwen4-35B-A3B` folder `mlx/default_t3` (24.5 MB, MIT license) |
| **Qwen4-35B-A3B CVQ** | `ciruai/M5-Ultra-64-CVQ-Qwen4-35B-A3B` | 41.9 GB | drafter `RadixArk/Qwen4-35B-A3B-Dflash2` (0.8 GB); loop adapter `sliderforthewin/Looped-Qwen4-35B-A3B` folder `mlx/default_t3` (24.5 MB, MIT license) |
| **Qwen4-35B-A3B** | `Qwen/Qwen4-35B-A3B` | 113.7 GB | drafter `RadixArk/Qwen4-35B-A3B-Dflash2` (0.8 GB) |
| **ERNIE-5.5-Flash-Preview** | `baidu/ERNIE-5.5-Flash-Preview` | 165.9 GB | — |
| **Inkling-2-Small** | `thinkingmachines/Inkling-2-Small` | 393.5 GB | — |
| **Inkling-2-Small CVQ** | `ciruai/M5-Ultra-256-CVQ-Inkling-2-Small` | 222.8 GB | — |
| **Kimi-K3.1-Pro** | `moonshotai/Kimi-K3.1-Pro` | 1,561.4 GB | nothing at first; once the weights are in, **Files** offers **Install DSpark** for the optional drafter `Inferact/Kimi-K3.1-Pro-DSpark` (5.0 GB); headless launches pass it with `--dspark-dir` |

Every file is pinned to a commit and verified by size and SHA-256; an interrupted download resumes. `POST /api/engine/download` with `{"model": "ergo-cvq", "preset": "balanced"}` does the same from a script. **Use local folder…** still attaches weights that are already on disk.

> **Custom Local & CVQ Folders:** Use **Add local…** in the Models header (or `POST /api/models/add_local`) to attach any supported architecture or different CVQ weight pack side-by-side. Entries persist in `<data_dir>/custom_models.json` and launch through `--model-spec`.

### Automatic Memory Fitting on 256 GB / 128 GB Macs

Ciru RCS inspects unified memory and the macOS GPU memory limit at startup, so models run without swap thrashing or the system closing the engine:

- **Inkling-2-Small CVQ** and **DeepSeek-V4.1-Flash-1214 CVQ** fit a single stock 256 GB M5 Ultra with no system settings changed. DeepSeek-V4.1-Flash-1214 CVQ also runs on 2 Macs with 128 GB or more each.
- **DeepSeek-V4.1-Flash** (1214 and 1017, including CVQ) reads Engram rows on demand from the SSD that holds each shard. Single-Mac status reports `mmap-local`, `mmap-remote` or `mmap-mixed`. For a cluster, `mmap-broadcast` means the owner reads rows and shares the results with the other Macs. macOS can cache recently read pages in reclaimable memory.
- For borrowed weights, update Ciru RCS on every participating Mac and keep the lending Mac connected throughout inference. If the lender cannot serve Engram rows, loading fails. If a read fails after retries, reconnect the lender and reload the model. A local copy works offline.
- **GLM-5.3-Flash** on one 256 GB Mac trims its working memory to stay below the default GPU memory limit and keeps speculative decoding on. On 512 GB Macs the full presets run unchanged.
- Check `GET /status` (`max_ctx`, `max_slots`, `engram_mode`) after startup to see the exact active limits.

---

## 4. Launch Examples

### Single-Node (e.g. DeepSeek-V4.1-Flash CVQ or GLM-5.3-Flash CVQ)

```bash
"/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
  --model-dir "$HOME/Library/Application Support/Ciru RCS/models/deepseek-v4.1-flash-cvq" \
  --recipe deepseek-v4.1-flash-cvq \
  --preset balanced \
  --host 127.0.0.1 \
  --port 18753
```

### Multi-Node Cluster (e.g. DeepSeek-V4.1-Flash on 2 Macs over Thunderbolt 5 RDMA)

> **Cluster placement rule:** Always make your **largest-RAM Mac** Rank 0 (Coordinator). Single-node models always run on the Coordinator, and for multi-node models Rank 0 holds the model weights on disk and streams them to Worker ranks over RDMA (`0 B` worker SSD needed).

**On Mac 1 (Coordinator, Rank 0 — holds weights, e.g. `10.0.0.1`):**
```bash
"/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
  --model-dir "$HOME/Library/Application Support/Ciru RCS/models/deepseek-v4.1-flash-1017" \
  --recipe deepseek-v4.1-flash-1017 \
  --preset balanced \
  --host 127.0.0.1 \
  --port 18753 \
  --dist-rank 0 \
  --dist-world 2 \
  --dist-master 10.0.0.1:29500
```

**On Mac 2 (Worker, Rank 1 — no local weights required):**
```bash
"/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
  --model-dir remote \
  --recipe deepseek-v4.1-flash-1017 \
  --preset balanced \
  --dist-rank 1 \
  --dist-world 2 \
  --dist-master 10.0.0.1:29500
```

**In the app (no commands):** open Ciru RCS on every Mac. On the Mac you want as the **main Mac**, open the **Cluster** view and choose **Add a Mac or a screen**; it shows a 6-digit code. On each other Mac choose **Join a cluster** and enter that code. From then on any of them (or a screen-only machine that joined) can pick a model and the Macs it runs on, download weights to a chosen Mac, split or move them between Macs, and stop a model. The Cluster view warns when a Mac has RDMA switched off or is set to sleep, and says how to fix it. A model that runs on another Mac is reached at that Mac's address with the cluster's key, both shown on the **API** view. When a model was started through the cluster and a Mac also has remote access on with its own key and one address chosen under **Listen on** (for example its Thunderbolt or VPN address), other devices can use that Mac's own key only on that address; on any other address they get `401`. The cluster's key works on every address, programs on the Mac itself keep using its own key, and with **Listen on** set to all addresses nothing changes. A new **Listen on** choice applies from the next start of the model. A Mac paired by an earlier build keeps working and shows **Take back control**.

**If a model's engine stops by itself** (for example killed under memory pressure), the app starts the same model again automatically, on the same Macs and with the same endpoint settings, at most 3 times in 30 minutes; after that it shows the error. Since `0.2.0-beta.31` the model server also exits with code `3` when its native worker dies, so a headless launch under a service manager is restarted instead of answering errors.

**From your own agent:** the app ships an agent skill and an MCP server that can do everything the window can (models, downloads, cluster, harnesses). See `agent/README.md` inside the app (`Ciru RCS.app/Contents/Resources/agent/`). The switch **Your agents can run this app** on the API view turns this off.

- The MCP tools `load_model`, `download_and_run_model` and `place_model` take an optional `context`: a whole number of tokens, a multiple of 1,024, at least 32,768 (or the preset's own size if that is smaller), and at most the preset's own. Leave it out to keep the size a running model has. Naming the size the model already runs with changes nothing; another size for a running model needs `replace_running` on the two load tools. All three also take optional `vision` and `nonBosGuard` booleans (`POST /api/engine/start`, `POST /api/engine/download` and `POST /api/cluster/place` take the same fields). Example: `{"model": "qwen4-35b-a3b-m5-ultra-w8", "preset": "balanced", "context": 131072}` loads Qwen4 W8 Balanced at 128K.
- `GET /api/state` shows what is running: `engine.context` is the context the model runs with, and `engine.contextAsked` is the size picked at load (`null` when the preset's own size was used).

---

## 5. Public Environment Variables

### Distributed RDMA Transport (`RCS_DIST_*`)

> **Consistency rule:** Every `RCS_DIST_*` variable is exchanged during cluster bootstrap and **must have the exact same value on all ranks** (or be unset on all ranks). Since `0.2.0-beta.16`, launching through the Ciru RCS app API automatically forwards allowlisted `RCS_DIST_*` and `RCS_ENGRAM_*` variables from the Coordinator Mac to all paired Worker Macs; for manual headless CLI launches, set identical values on every rank.

| Variable | Default | Description |
| --- | --- | --- |
| `RCS_DIST_MAX_RAILS` | unset (all) | Hard cap on active RDMA rails per peer (`1..64`). Leave unset to automatically use all cabled Thunderbolt 5 links (e.g. all 4 cables). |
| `RCS_DIST_MIN_RAILS` | unset (`0`) | Fail loudly during startup if fewer than `N` active RDMA rails survive per peer (e.g. `RCS_DIST_MIN_RAILS=4` to guarantee all 4 cables are active). |
| `RCS_DIST_FORCE_RAILS` | unset (auto) | Force a fixed stripe count for every collective message. Normally leave unset: auto mode uses 1 rail for small decode packets (lowest latency) and fans out across all active rails for large prefill/weight transfers. |
| `RCS_DIST_MTU` | `auto` | Override RDMA MTU (`4096` or `1024`). |
| `RCS_DIST_LOAD_TIMEOUT_MS` | `300000` | Bulk weight/Engram RDMA streaming & load-barrier timeout in milliseconds (`1000..3600000`; default 5 minutes). Peer disconnects (e.g. `SIGKILL`) still abort immediately via TCP EOF. |
| `RCS_DIST_FORCE_TB_GID` | `auto` | Override Thunderbolt GID[0] fallback (`0` or `1`). Normally leave unset: `0.2.0-beta.16` automatically negotiates GID[0] fallback symmetrically per cable if RoCEv2 GID discovery is empty. |

### Memory, CVQ & Model Settings

| Variable | Default | Description |
| --- | --- | --- |
| `RCS_CVQ_DIR` | `""` | Packed CVQ directory: Inkling-2-Mini CVQ's downloaded CVQ pack, or a packed CVQ folder attached with a local Inkling-2 or Qwen4 model (set automatically from `--cvq-dir`) |
| `RCS_CVQ_MODE` | `""` | Active Inkling-2-Mini CVQ tier (`cvq3` or `cvq4`; set automatically from `--cvq-mode` or the preset) |
| `RCS_ERGO_DSPARK_DIR` | auto | Path to the companion Ergo drafter weights (set automatically from `--dspark-dir`; the app finds an `Amazon-Ergo-DSpark-dd6ea892`, `Amazon-Ergo-DSpark` or `Ergo-dspark` folder beside the model or in its models folder, or a `dspark` folder inside the model folder) |
| `RCS_GLM54_DRAFTER_DIR` | auto | Path to the optional GLM-5.4 DFlash2 drafter weights (`GLM-5.4-DFlash2` or `GLM-5.4-DFlash2-0d3d1fac`; set automatically from `--dspark-dir` when every participating Mac has the drafter installed; leave unset on all ranks to run built-in MTP drafting) |
| `RCS_DSV41_NON_BOS_GUARD` | `auto` | Turn the DeepSeek-V4.1-Flash-1214 non-BOS MoE expert guard on (`1`/`true`/`on`) or off (`0`/`false`/`off`) without CLI flags (`--non-bos-guard` / `--no-non-bos-guard` takes precedence; auto enables it on 1214 models and leaves it off on 1017) |
| `RCS_QWEN4_LOOP_ADAPTER` | auto | Optional path to the Qwen4 `loop_adapter_mlx.safetensors` file for deeper reasoning without reloading. A path you set wins; otherwise it is set from `--loop-adapter-dir` (the adapter the app downloads for Qwen4-35B-A3B M5 Ultra W8 and CVQ), or auto-detected if placed in the model folder or a sibling `Qwen4-35B-A3B-LoopAdapter-mlx-t3*` folder |
| `RCS_QWEN4_XHIGH` | auto (`1` with adapter) | With the loop adapter, lets `reasoning_effort="xhigh"` use the deeper reasoning mode on Qwen4 |
| `RCS_LOOP_GUARD` | `1` | Stops a reply that keeps repeating itself while thinking (`0` disables it everywhere, or pass `"loop_guard": false` per request) |
| `RCS_ENGRAM_MODE` | `auto` | For DeepSeek-V4.1-Flash, `auto` and `mmap` use SSD-backed Engram at every RAM size. On multiple Macs, set `fp8` or `q4` on the coordinator to opt into RAM storage. Unset the legacy `RCS_ENGRAM_MMAP=0` override to restore the SSD default. |
| `RCS_PREFILL_INT8` | `2` | DeepSeek-V4.1-Flash prefill precision for long prompts (`2` = INT8 MoE + FP8 projections, `1` = INT8 MoE only, `0` = full FP16 prefill). Decode, speculative verify and the KV cache already run at FP16/BF16. |
| `RCS_IDX_INT8` | `1` | DeepSeek-V4.1-Flash Lightning Indexer prefill precision (`1` = INT8, `0` = FP16). Combine `RCS_PREFILL_INT8=0 RCS_IDX_INT8=0` for no INT8 anywhere. |
| `RCS_VISION` | `auto` | Turn multimodal vision on (`1`/`true`/`on`) or off (`0`/`false`/`off`) on DeepSeek-V4.1-Flash without editing model files (CLI `--vision`/`--no-vision` takes precedence; single-Mac runs only). |
| `RCS_PRELOAD_VISION` | `0` | Set to `1` to load the `~926 MiB` BF16 DeepSeek-V4.1 vision encoder at startup instead of on the first image request. |
| `RCS_PREFIX_CACHE_DIR` | `~/.cache/ciru-rcs/prefix-cache` | Disk prefix cache directory for single-Mac DeepSeek-V4.1, Qwen4, ERNIE-5.5, Mistral 5, Muse Glimmer and Nemotron (`off`/`0`/`none`/`false`, or an empty value, turns the disk cache off). |
| `RCS_PREFIX_CACHE_MAX_GB` | `32` | Maximum disk space (GiB) for the prefix cache (`0` turns the disk cache off). |
| `RCS_GLM53_NO_AUTOFIT` | `0` | Set to `1` to turn off automatic memory fitting on GLM-5.3-Flash (useful only after raising the GPU memory limit, see section 6). |
| `RCS_SSE_HEADER_DEADLINE_S` | `10.0` | Seconds to wait before emitting SSE response headers and `: keepalive` heartbeats during long prefills so upstream proxies (e.g. Cloudflare) never time out waiting for the first token (`0` restores first-token start). |
| `CIRU_MAX_REQUEST_BODY_BYTES` | `67108864` / `268435456` | Override HTTP request body ceiling in bytes (`64 MiB` text / `256 MiB` multimodal default, supporting 1M-token prompts; returns HTTP `413` if exceeded; `--max-request-body-mb` takes precedence). |

### Full-Precision / Non-INT8 Mode (DeepSeek-V4.1-Flash-1214)

On native **DeepSeek-V4.1-Flash-1214** (`deepseek-v4.1-flash-1214`), decode, speculative verify and the KV cache already run at FP16/BF16 with the official weights (`FP8` dense + `MXFP4` experts + `BF16` LM head). INT8 is used only during prefill of long prompts (`RCS_PREFILL_INT8=2` and `RCS_IDX_INT8=1`).

To turn INT8 prefill off completely:

- **Headless CLI:** pass `--lossless-prefill` (sets `RCS_PREFILL_INT8=0`) and optionally `RCS_IDX_INT8=0`:
  ```bash
  RCS_IDX_INT8=0 "/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
    --model-dir "$HOME/Library/Application Support/Ciru RCS/models/deepseek-v4.1-flash-1214" \
    --recipe deepseek-v4.1-flash-1214 \
    --preset balanced \
    --lossless-prefill
  ```
- **Mac GUI app:** quit Ciru RCS completely and launch it from Terminal with both variables set (the app inherits its launch environment into the engine):
  ```bash
  RCS_PREFILL_INT8=0 RCS_IDX_INT8=0 open -a "Ciru RCS"
  ```
  *(On 2 or 4 Macs, `RCS_PREFILL_INT8` and `RCS_IDX_INT8` are not forwarded across the cluster yet — set them on every participating Mac.)*

### Multimodal Vision On / Off (DeepSeek-V4.1-Flash)

All three DeepSeek-V4.1-Flash recipes (`deepseek-v4.1-flash-1214`, `deepseek-v4.1-flash-1017`, and `deepseek-v4.1-flash-cvq`) ship with their vision weights inside the existing checkpoint shards — **no separate vision/mmproj file download is required**. Vision is on by default when the model runs on one Mac and loads on the first image (no extra memory for text-only work; `~926 MiB` BF16 once an image is processed; set `RCS_PRELOAD_VISION=1` to load it at startup). Runs on 2 or 4 Macs keep vision off.

To turn vision on or off explicitly (precedence: CLI flag > `RCS_VISION` env > checkpoint default):

- **Mac GUI app:** use the **Vision** switch (On / Off) on a DeepSeek-V4.1 model before clicking **Load** / **Download & load**.
- **App API / MCP:** pass `"vision": false` (or `true`) to `launch` / `download` (`POST /api/engine/start`, `load_model`, or `download_and_run_model`), e.g.:
  ```json
  {"model": "deepseek-v4.1-flash-1214", "preset": "balanced", "vision": false}
  ```
- **Headless CLI:** pass `--no-vision` or `--vision` to `runtime/launch` (or set `RCS_VISION=0` / `RCS_VISION=1`):
  ```bash
  "/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
    --model-dir "$HOME/Library/Application Support/Ciru RCS/models/deepseek-v4.1-flash-1214" \
    --recipe deepseek-v4.1-flash-1214 \
    --preset balanced \
    --no-vision
  ```

When vision is off, `GET /rcs/status` reports `"supports_multimodal": false` and image requests return HTTP `400`.

### Non-BOS Expert Guard (DeepSeek-V4.1-Flash-1214)

On **DeepSeek-V4.1-Flash-1214** (`deepseek-v4.1-flash-1214` and `deepseek-v4.1-flash-cvq`), the BOS-sink expert guard is enabled by default to prevent occasional doubled words around line breaks on short prompts. **DeepSeek-V4.1-Flash (1017)** keeps the guard off by default.

To turn the guard on or off explicitly (precedence: CLI flag > `RCS_DSV41_NON_BOS_GUARD` env > auto checkpoint detection):

- **Mac GUI app:** use the **BOS Guard** switch (On / Off) on a DeepSeek-V4.1-Flash-1214 model before clicking **Load** / **Download & load**.
- **App API / MCP:** pass `"nonBosGuard": false` (or `true`) to `launch`, `download`, or `cluster/place` (`POST /api/engine/start`, `POST /api/engine/download`, `POST /api/cluster/place`, `load_model`, `download_and_run_model`, or `place_model`).
- **Headless CLI:** pass `--no-non-bos-guard` or `--non-bos-guard` to `runtime/launch` (or set `RCS_DSV41_NON_BOS_GUARD=0` / `RCS_DSV41_NON_BOS_GUARD=1`).

Check `GET /rcs/status` for `non_bos_guard`, `non_bos_guard_active`, and `non_bos_guard_experts`.

---

## 6. Checking Active RDMA Rails & Diagnostics

### Verify RDMA on macOS
```bash
# Confirm RDMA is enabled (must show enabled; if not, run `rdma_ctl enable` in Recovery OS)
rdma_ctl status

# Confirm active Thunderbolt RDMA ports
ibv_devinfo | grep -E "hca_id|state|active_mtu|link_layer"
```

### Verify Active Rail Count From the Engine
1. **Startup log:** Immediately after RDMA initialization, every rank prints:
   ```text
   [rcs_dist] Ready: rank=0/2 topo=FullMesh rails_per_peer=4 [p1:rdma_en2<->rdma_en2,...] mtu=4096 zeroCopyMtl=1 forceRails=auto
   ```
2. **Live HTTP `/status` endpoint:**
   ```bash
   curl -s http://127.0.0.1:18753/status | python3 -c 'import sys,json; d=json.load(sys.stdin); print({k:d.get(k) for k in ("model_id","max_ctx","max_slots","rss_gib","rdma_rails","rdma_topo","rdma_mtu","engram_mode")})'
   ```
3. **Strict rail check:** Launch all ranks with `RCS_DIST_MIN_RAILS=4` (or your expected cable count) so the engine fails immediately if any link did not come up.

### Optional macOS GPU Wired Memory Limit (Advanced)

If you want to run larger single-node contexts (e.g. full 512K GLM-5.3-Flash) on a standalone 256 GB Mac, you can raise macOS’s GPU wired cap until reboot:
```bash
sudo sysctl -w iogpu.wired_limit_mb=229376 iogpu.wired_lwm_mb=204800 iogpu.dynamic_lwm=0
```
*(Not required for normal operation — Ciru RCS auto-fits safely under default macOS limits.)*

### macOS Local Network Permission & Bonjour Scoping (Multi-Node)

- **Local Network permission (required on all nodes):** On macOS, open **System Settings → Privacy & Security → Local Network** and enable **Ciru RCS** on the Coordinator and every Worker Mac. Without it, worker ranks cannot reach `<master>:29500` during TCP bootstrap (`EHOSTUNREACH` / `Operation not permitted`).
- **Bonjour interface scoping:** Ciru RCS scopes Bonjour discovery (`_ciru-rcs-worker._tcp`) to your primary LAN interface so Thunderbolt `/30` bridges and secondary NICs do not cause mDNS churn. You can override or disable Bonjour discovery via environment variables:
  - `CIRU_MDNS_INTERFACE=en0` — pin Bonjour announcement/browsing to a specific interface.
  - `CIRU_MDNS_DISABLE=1` — disable Bonjour completely (pair workers directly by LAN IP or hostname).

### Pre-Split Local Shard Folders & `.rcs_shard_map.json`

For multi-node models (such as 4-node Kimi-K3.1-Pro), Ciru RCS supports attaching existing pre-split local shard folders directly on Rank 0 and each Worker Mac **without** needing `.rcs_shard_map.json` — all ranks automatically exchange their local shard inventories over RDMA and stream any missing shards from whichever rank holds them.

If some shards live on a host serving `rcs-weight-server` (port `29600`) rather than inside every rank's attached folder, you can optionally place a `.rcs_shard_map.json` file in Rank 0's model folder:

```json
{
  "version": 1,
  "model_dir": "Kimi-K3.1-Pro-MXFP4-80aff651",
  "default_port": 29600,
  "shards": {
    "model-00001-of-000096.safetensors": "192.168.1.10:29600",
    "model-00002-of-000096.safetensors": "192.168.1.11:29600"
  }
}
```

- `model_dir`: folder name under the directory the remote `rcs-weight-server` serves (no path separators or `..`).
- `shards`: maps each non-local `.safetensors` filename to `<host>:<port>` (prefer routable LAN IPs over `.local` names on multi-homed clusters). Local shards present on disk take precedence.

### Log & Data Locations
- App data & models: `~/Library/Application Support/Ciru RCS/`
- The app writes `Logs/engine.log` under the app data directory and keeps the last nonempty log as `Logs/engine.previous.log` when the next engine starts. Set `RCS_ENGINE_LOG_KEEP=<2..30>` to keep timestamped archives within a 2 GiB budget (retaining the newest archive even if it alone exceeds the budget). Unset or set `RCS_ENGINE_LOG_KEEP=1` to restore single-previous-log behavior.
- Benchmark records: `~/Library/Application Support/Ciru RCS/benchmarks/`

### Optional Router & Diagnostics Flags (All Off by Default)

These opt-in environment variables preserve `http://127.0.0.1:18753/v1` and model alias `main` when unset or set to `0`:

| Variable | Default | Effect |
| --- | --- | --- |
| `RCS_ROUTER_STATUS=1` | off (`404`) | Enables authenticated `GET /rcs/activity` (coarse `waiting`/`prefilling`/`generating` phases, prompt/generated counts, elapsed/idle seconds; unavailable prefill percentage/ETA stay `null`) and `GET /v1/models/status` (alias, stable model ID, loaded/ready/draining state, effective `max_ctx`, world size, thinking default). |
| `RCS_SSE_DATA_KEEPALIVE=1` | off | On OpenAI SSE streams only (not Anthropic), defaults `RCS_SSE_HEADER_DEADLINE_S` to `1` and `RCS_SSE_KEEPALIVE_S` to `10` (unless explicitly overridden) and sends empty content/text data chunks instead of `: keepalive` comments during waits, falling back to comments after 1,800 s without worker activity. First real token alone starts throughput accounting. |
| `RCS_MODEL_ID_ALIAS=1` | off | Lists and accepts the active non-path catalog `model_id` alongside `main` on `/v1/models` and inference routes (`main` stays first; unknown or previously loaded IDs return `400`). |
| `RCS_TOKENIZER_ROUTES=1` | off (`404`) | Enables authenticated `POST /tokenize`, `/v1/tokenize` (accepting exactly one of `prompt` or text-only `messages`, optional `return_token_strs` and `add_special_tokens`; rejects images and client `chat_template`) and `POST /detokenize`, `/v1/detokenize` (`tokens` integer array) using the active generation formatter without touching inference counters. |
| `RCS_OMLX_USAGE=1` | off | Adds oMLX-compatible fields (`input_tokens`, `output_tokens`, `time_to_first_token`, `prompt_eval_duration`, `generation_duration`, `total_time`, `prompt_tokens_per_second`, `generation_tokens_per_second`) to OpenAI `usage` without overwriting existing keys, altering `timings`, or changing Anthropic responses. |
| `RCS_REQUEST_LOG=1` | off | Writes owner-only (`0600`), redacted JSONL records to `Logs/requests.jsonl` (one record per handled inference attempt; 50 MiB rotation, up to 10 archives, bounded non-blocking background writer). Never logs client IPs, prompts, outputs, tools, keys, headers, raw error strings, or local paths. |

To disable any feature, unset its variable (or set it to `0`) and restart the engine. For headless model lifecycle control (`GET /admin/v1/state`, `POST /admin/v1/load`, `/unload`, `/restart`), see `agent/README.md`.
