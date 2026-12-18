# Ciru RCS — Agent & CLI Reference (`RCSagent.md`)

This guide gives coding agents, benchmarks, and automation scripts everything needed to discover, launch, query, and inspect **Ciru RCS** on Apple Silicon (M5 / M6, macOS 27.0+) without using the GUI.

> **Bundled location:** `/Applications/Ciru RCS.app/Contents/Resources/RCSagent.md`

---

### Changes in 0.2.0-beta.38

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
| `GET` | `/status` (or `/v1/status`, `/rcs/status`) | Live engine telemetry: active `max_ctx`, `max_slots`, `kv_pages_total`, `rss_gib`, `active_requests`, `rdma_rails`, `rdma_topo`, `rdma_mtu`, `engram_mode` |
| `GET` | `/v1/models` | OpenAI model list (`"id": "main"` + active context metadata) |
| `POST` | `/v1/chat/completions` | Chat completions (streaming SSE and non-streaming, tool calls, reasoning, vision `image_url`) |
| `POST` | `/v1/messages` | Anthropic Messages API (streaming SSE and non-streaming, `tool_use`, `thinking` blocks) |
| `POST` | `/v1/completions` | Raw text completions |
| `GET` | `/metrics` | Speed in Prometheus text format, for every client together (Pi, harnesses, several agents at once): generation tok/s over the last second, requests in flight, PP and TG over the requests that finished in the last minute, the last finished request's PP / TG / time to first token, and counters for Prometheus `rate()`. Nothing is added per token. No API key needed on this Mac; from another device it takes the same key as `/v1/*` |

### Minimal Verification Commands

```bash
# 1. Check health and active configuration (context, slots, RDMA rails, memory mode)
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
| `--port <PORT>` | No | `18753` | HTTP server port (`18753`) |
| `--workspace <PATH>` | No | auto | Working directory for runtime scratch/logs |
| `--dist-rank <R>` | No | `0` | Distributed tensor-parallel rank (`0` = Coordinator, `1..W-1` = Workers) |
| `--dist-world <W>` | No | `1` | Total number of nodes (`1`, `2`, or `4`, depending on model) |
| `--dist-master <HOST:PORT>` | Multi-node | `""` | Bootstrap TCP address of Rank 0 (e.g. `10.10.10.1:29500`) |
| `--dist-topo <PATH>` | No | `""` | Optional custom RDMA topology JSON path (normally auto-discovered) |
| `--dspark-dir <PATH>` | No | `""` | Optional path to local DSpark drafter weights (for Kimi Edition) |
| `--shard-host-map <JSON>` | No | `""` | Optional JSON map for split-shard remote loading |
| `--model-alias <NAME>` | No | `main` | Custom OpenAI served model ID alias (defaults to `main`) |
| `--kv-pages <N>` | No | preset | Override paged KV cache pool size (64 tokens/page; e.g. `4096` = 256K pool) |
| `--max-slots <N>` | No | preset | Override maximum concurrent sequence slots |
| `--lossless-prefill` | No | off | Force pure FP16-NAX prefill (`RCS_PREFILL_INT8=0`) on DeepSeek-V4.1-Flash (add `RCS_IDX_INT8=0` to also disable INT8 in the Lightning Indexer for zero INT8 anywhere) |
| `--vision` / `--no-vision` | No | auto (on for `TP=1`) | Explicitly turn multimodal vision on or off on vision-capable models such as DeepSeek-V4.1-Flash (overrides `RCS_VISION`; single-Mac `TP=1` only) |
| `--max-request-body-mb <MB>` | No | `64` / `256` | Override HTTP request body ceiling in MiB (default 64 MiB text / 256 MiB multimodal; HTTP 413 if exceeded) |
| `--model-spec <PATH>` | No | `""` | Path to a custom local model spec JSON (used automatically by `+ Add local model / CVQ folder…` so custom folders launch cleanly from read-only signed app bundles) |
| `--cvq-dir <PATH>` | No | `""` | Path to packed Inkling-2 CVQ directory (`codebook256.u8` + `L{i}_{w13,w2}.{vq4,g4}`) |
| `--cvq-mode <MODE>` | No | preset | Packed CVQ tier for Inkling-2-Mini (`cvq3` or `cvq4`) |

> **Tip:** Only one server can listen on port `18753` at a time. Stop the engine in the Ciru RCS GUI before launching headlessly.

---

## 3. Model Recipes, Presets & Node Requirements

Default download directory on macOS:
`~/Library/Application Support/Ciru RCS/models/<model-id>`

| Model | `--recipe` ID | Presets (`--preset`) | Nodes (`--dist-world`) | Min RAM / Node | Edition |
| --- | --- | --- | --- | --- | --- |
| **DeepSeek-V4.1-Flash-1214** | `deepseek-v4.1-flash-1214` | `balanced` (1M), `reasoning` (1M), `swarm` (1M) | `1`, `2`, `4` | 448 GB (`1`), 224 GB (`2`), 128 GB (`4`) | Standard & Kimi |
| **DeepSeek-V4.1-Flash** | `deepseek-v4.1-flash-1017` | `balanced` (1M), `reasoning` (1M), `swarm` (1M) | `1`, `2`, `4` | 448 GB (`1`), 224 GB (`2`), 128 GB (`4`) | Standard & Kimi |
| **DeepSeek-V4.1-Flash-1214 CVQ** | `deepseek-v4.1-flash-cvq` | `balanced` (256K), `long-context` (512K), `reasoning` (256K), `ultra-context` (1M) | `1`, `2` | 224 GB (`1`), 128 GB (`2`) | Standard & Kimi |
| **GLM-5.3-Flash CVQ** | `glm-5.3-flash-cvq` | `balanced` (256K), `long-context` (528K), `fast-chat` (256K) | `1` | 256 GB | Standard & Kimi |
| **Inkling-2-Mini** | `inkling-2-mini` | `balanced` (256K), `long-context` (1M) | `1` | 32 GB (256K), 48 GB (1M) | Standard & Kimi |
| **Ling 3.2 Air** | `ling32-air-fp8` | `speed` (64K), `context` (256K), `swarm` (64K) | `1` | 256 GB | Standard & Kimi |
| **Liquid LFM3 1.7B** | `lfm3-1.7b-q4` | `speed` (64K), `context` (256K), `swarm` (64K) | `1` | 8 GB / 16 GB | Standard & Kimi |
| **Amazon Ergo 1.1T-A55B CVQ** | `ergo-cvq` | `balanced` (256K), `long-context` (512K). Custom local folders also default to thinking on, temperature 1.0 and top_p 0.99 unless overridden. | `1`, `2` | 448 GB (`1`), 224 GB (`2`) | Standard & Kimi |
| **Inkling-2-Mini CVQ** | `inkling-2-mini-cvq` | `cvq3-balanced` (256K), `cvq3-1m` (1M), `cvq4-balanced` (256K), `cvq4-1m` (1M) | `1` | 32–36 GB (256K), 48 GB (1M) | Standard & Kimi |
| **Qwen4-35B-A3B M5 Ultra W8** | `qwen4-35b-a3b-m5-ultra-w8` | `balanced` (256K), `long-context` (1M) | `1` | 96 GB (256K), 128 GB (1M) | Standard & Kimi |
| **Qwen4-35B-A3B CVQ** | `qwen4-35b-a3b-cvq` | `balanced` (256K), `long-context` (1M) | `1` | 64 GB (256K), 96 GB (1M) | Standard & Kimi |
| **Qwen4-35B-A3B** | `qwen4-35b-a3b` | `balanced` (256K), `long-context` (1M) | `1` | 96 GB (256K), 128 GB (1M) | Standard & Kimi |
| **ERNIE-5.5-Flash-Preview** | `ernie-5.5-flash-preview` | `balanced` (256K), `long-context` (512K KV) | `1` | 192 GB (256K) | Standard & Kimi |
| **Inkling-2-Small** | `inkling-2-small` | `balanced` (256K), `long-context` (512K) | `1` | 448 GB (256K / 512K) | Standard & Kimi |
| **Inkling-2-Small CVQ** | `inkling-2-small-cvq` | `balanced` (256K), `long-context` (512K) | `1` | 224 GB (256K), 256 GB (512K) | Standard & Kimi |
| **Kimi-K3.1-Pro** | `kimi-k3.1-pro-mxfp4` | `balanced` (256K), `long-context` (512K) | `4` | 448 GB (4× 512 GB) | Kimi only |

Interrupted model downloads retry automatically and resume partial transfers when the server supports it. You can cancel during a retry delay. If storage runs out, free space before retrying.

> **CVQ & new-model downloads:** **Download & load** on the **Qwen4-35B-A3B M5 Ultra W8** card (`qwen4-35b-a3b-m5-ultra-w8`) fetches the pre-packed true W8 Flagship checkpoint from `ciruai/M5-Ultra-W8-Qwen4-35B-A3B` (`54.35 GiB`, pair-interleaved MoE + 48K SLC shortlist + 8-shard Q8 UMA PLE + lazy BF16 ViT multimodal vision + upgraded `mtp-1207` MTP-3, BF16 parity `-0.20%` PPL / `100%` Top-10, cliff-free `16.0K–17.2K` 4K–8K prefill, `9.39K` tok/s 1M cold prefill in `106.5 s` / `61.4 GiB` RSS, `20.6 ms` 1M warm TTFT, warm-prefix MTP-3 intact, up to 384 concurrent slots with `224` streams passing `<2 s p95 / >15 tok/s` SLO at `3,953 tok/s` and `4,374 tok/s` peak at `c=328`, plus clean OpenAI + Anthropic `/v1/messages` XML tool-calling and `image_url` vision). **Download & load** on the **Qwen4-35B-A3B CVQ** card (`qwen4-35b-a3b-cvq`) fetches the compact 64 GiB-ready `CVQ-G4-H64` checkpoint from `ciruai/M5-Ultra-64-CVQ-Qwen4-35B-A3B` (`38.97 GiB`, `38.69 GiB` base RSS / `56.52 GiB` @ 1M native context, `200 tok/s` plain / up to `381 tok/s` DFlash2 `c=1` / `982 tok/s` `c=16` @ `263 ms` TTFT p95). **Download & load** on the **Inkling-2-Small CVQ** card (`inkling-2-small-cvq`) fetches the self-contained **CVQ-v2.3 Slab-128 H512** checkpoint from `ciruai/M5-Ultra-256-CVQ-Inkling-2-Small` (`thinkingmachines/Inkling-2-Small-MXFP8`, `207.46 GiB`, `2.80` actual / `3.25` traffic-weighted bpw + lossless W8 non-MoE + bundled DSpark depth-7, `0.02242` 65K KL / `95.94%` Top-1, fitting a single stock `256 GiB` M5 Ultra at `223.1 GiB` wired for 256K context alongside the retained `512 GiB` W8+BF16 `inkling-2-small` card). **Download & load** on the **Amazon Ergo 1.1T-A55B CVQ** card (`ergo-cvq`) fetches the **CVQ-v2.3 Slab-128 H1024** direct BF16-sourced weights from `ciruai/M5-Ultra-512-CVQ-Amazon-Ergo-1.1T` (`Amazon-FMR/Ergo-bf16`, 417.80 GiB, 3.120 expert bpw + lossless W8 dense, `0.01743` 65K KL beating Ergo-SiOQ by 15.5% and CVQ-v1 by 57%) and the drafter from `Amazon-FMR/Ergo-dspark` (6.5 GB, stored in `Models/Ergo-dspark`). **Download & load** on the **DeepSeek-V4.1-Flash-1214 CVQ** card (`deepseek-v4.1-flash-cvq`) fetches the **CVQ-v2.3 Slab-128 H1024** 2.58-bpw trellis + lossless W8 `lm_head` checkpoint from `ciruai/M5-Ultra-256-CVQ-DeepSeek-V4.1-Flash` (`369.35 GiB` on disk / `172.2 GiB` wired weights + `0 GiB` wired disk-mmap Engram on SSD, fitting a single stock `256 GiB` Mac at `183.5 GiB` pinned / `196.6 GiB` RSS for 256K, `198.2 GiB` RSS for 512K, or up to `1M` via `SwaWinPool`, and scaling to `2× 256 GiB TP=2` TB5 RDMA at `~95 GiB/Mac` with zero weight repacking, alongside the new first-class native 512 GB `deepseek-v4.1-flash-1214` card (`deepseek-ai/DeepSeek-V4.1-Flash-1214`, reading 1214's native `encoding/encoding.py` & literal control-token spans directly from the model folder) and the retained `deepseek-v4.1-flash-1017` card). **Download & load** on the **GLM-5.3-Flash CVQ** card (`glm-5.3-flash-cvq`, replacing legacy `oQ4e-mtp` in the catalog) fetches the direct BF16-sourced 3.88-bpw mixed CVQ weights + 100% G4 MTP-0 drafter from `ciruai/M5-Ultra-256-CVQ-GLM-5.3-Flash` (`zai-org/GLM-5.3-Flash-BF16`, 150.43 GiB, stock 256 GiB Mac ready at 528K context with `autoFit=0`). **Qwen4-35B-A3B** fetches `Qwen/Qwen4-35B-A3B` (113.7 GB) together with the `RadixArk/Qwen4-35B-A3B-Dflash2` drafter (0.79 GB), **ERNIE-5.5-Flash-Preview** fetches `baidu/ERNIE-5.5-Flash-Preview` (165.9 GB native FP8+MXFP4), and **Inkling-2-Small** fetches `thinkingmachines/Inkling-2-Small` (393.5 GB). On the **Inkling-2-Mini CVQ** card it fetches the CVQ pack from `ciruai/M5-Ultra-256-CVQ-Inkling-2-Mini` (22.3 GB, stored in `Models/M5-Ultra-256-CVQ-Inkling-2-Mini`) and, when it is not on the Mac yet, the original `thinkingmachines/Inkling-2-Mini` checkpoint (20.2 GB), which the **Inkling-2-Mini** card shares. Every file is pinned to a commit and verified by size and SHA-256; an interrupted download resumes. `POST /api/engine/download` with `{"model": "ergo-cvq", "preset": "balanced"}` does the same from a script. **Use local folder…** still attaches weights that are already on disk.
>
> **Custom Local & CVQ Folders:** Use **+ Add local model / CVQ folder…** in the Models header (or `POST /api/models/add_local`) to attach any supported architecture or different CVQ weight pack side-by-side. Entries persist in `<data_dir>/custom_models.json` and launch through `--model-spec`.

### Automatic Memory Fitting on 256 GB / 128 GB Macs

Ciru RCS automatically inspects unified memory and macOS wired GPU limits at startup so models run without swap thrashing or jetsam kills:

- **Inkling-2-Small CVQ-v2.3 (`1× 256 GB` stock):** `594B-A17B` MoE in `2.80 bpw` Slab-128 H512 (`207.46 GiB` self-contained incl. bundled DSpark depth-7) fits a single stock 256 GB M5 Ultra at `218.5 GiB` wired plain / `223.1 GiB` wired hybrid (`256K` ctx, 8 slots, zero `sysctl` overrides), delivering `53.3 tok/s` plain / `98.4–100.9 tok/s` hybrid and `2,511 tok/s` 4K prefill.
- **DeepSeek-V4.1-Flash-1214 CVQ-v2.3 (`1× 256 GB` stock or `2× 256 GB TP=2`):** `2.58 bpw` Slab-128 H1024 + lossless W8 `lm_head` (`172.2 GiB` wired weights, `0 GiB` wired disk-mmap Engram on SSD) fits a single stock 256 GB M5 Ultra at `183.5 GiB` pinned / `196.6 GiB` RSS (`256K` ctx), `198.2 GiB` RSS (`512K` ctx), and up to `1M` ctx via `SwaWinPool` (zero `sysctl` overrides), delivering `58.6 tok/s` plain / `134.5 tok/s` hybrid / `805 tok/s` `B=128` / `6,105 tok/s` 64K prefill, `0.0662` 65K KL (`-0.62%` PPL), `12/12` RULER through `250K`, and zero-repack `TP=2` TB5 RDMA scaling (`97.3 / 92.5 GiB` pinned/rank, `9,672 tok/s` 16K prefill, `0 B` worker SSD).
- **DeepSeek-V4.1-Flash Native MXFP4 (`TP=2` on 2× 256 GB, or `TP=4` on 4× 128 GB):** On 2× 256 GB Macs, `auto` selects file-backed **mmap-broadcast Engram** (`0 GiB` anonymous Engram RAM, ~161 GiB total pinned Metal + ~95 GiB OS/page-cache headroom, 256K ctx) to avoid macOS jetsam kills; opt-in `RCS_ENGRAM_MODE=q4` (~51.5 GiB/node RAM-resident Q4 Engram, 128K ctx, ~205 GiB total RSS) is available on clean/headless 2× 256 GB nodes or ≥290 GB nodes. On 4× 128 GB Macs, `auto` selects **Q4 split-RAM Engram** (~25.8 GiB/node). On 2× 512 GB or 4× 256 GB, full FP8 split-RAM Engram and 1M context remain untouched.
- **GLM-5.3-Flash (1× 256 GB):** Automatically trims scratch/KV headroom to stay safely below macOS’s default wired GPU cap while keeping speculative decoding active. On 512 GB Macs (or 256 GB Macs with raised `iogpu.wired_limit_mb`), full presets remain untouched.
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

### Multi-Node Cluster (e.g. DeepSeek-V4.1-Flash `TP=2` over Thunderbolt 5 RDMA)

> **Cluster placement rule:** Always make your **largest-RAM Mac** Rank 0 (Coordinator). Single-node models always run on the Coordinator, and for multi-node models Rank 0 holds the model weights on disk and streams them to Worker ranks over RDMA (`0 B` worker SSD needed).

**On Mac 1 (Coordinator, Rank 0 — holds weights, e.g. `10.10.10.1`):**
```bash
"/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
  --model-dir "$HOME/Library/Application Support/Ciru RCS/models/deepseek-v4.1-flash-1017" \
  --recipe deepseek-v4.1-flash-1017 \
  --preset balanced \
  --host 127.0.0.1 \
  --port 18753 \
  --dist-rank 0 \
  --dist-world 2 \
  --dist-master 10.10.10.1:29500
```

**On Mac 2 (Worker, Rank 1 — no local weights required):**
```bash
"/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
  --model-dir remote \
  --recipe deepseek-v4.1-flash-1017 \
  --preset balanced \
  --dist-rank 1 \
  --dist-world 2 \
  --dist-master 10.10.10.1:29500
```

**In the app (no commands):** open Ciru RCS on every Mac. On the Mac you want as the **main Mac**, open the **Cluster** view and choose **Add a Mac or a screen**; it shows a 6-digit code. On each other Mac choose **Join a cluster** and enter that code. From then on any of them (or a screen-only machine that joined) can pick a model and the Macs it runs on, download weights to a chosen Mac, split or move them between Macs, and stop a model. The Cluster view warns when a Mac has RDMA switched off or is set to sleep, and says how to fix it. A model that runs on another Mac is reached at that Mac's address with the cluster's key, both shown on the **API** view. A Mac paired by an earlier build keeps working and shows **Take back control**.

**If a model's engine stops by itself** (for example killed under memory pressure), the app starts the same model again automatically, on the same Macs and with the same endpoint settings, at most 3 times in 30 minutes; after that it shows the error. Since `0.2.0-beta.31` the model server also exits with code `3` when its native worker dies, so a headless launch under a service manager is restarted instead of answering errors.

**From your own agent:** the app ships an agent skill and an MCP server that can do everything the window can (models, downloads, cluster, harnesses). See `agent/README.md` inside the app (`Ciru RCS.app/Contents/Resources/agent/`). The switch **Your agents can run this app** on the API view turns this off.

---

## 5. Public Environment Variables

### Distributed RDMA Transport (`RCS_DIST_*`)

> **Consistency rule:** Every `RCS_DIST_*` variable is exchanged during cluster bootstrap and **must have the exact same value on all ranks** (or be unset on all ranks). Starting in `0.2.0-beta.35` (hardened `dsv41-worker` `3774057`, 620/620 kernels mangled, 0 local symbols, 0 leaks), Ciru RCS enables lazy Metal 4.1 multimodal vision across all three DeepSeek-V4.1-Flash recipes (`deepseek-v4.1-flash-1214`, `deepseek-v4.1-flash-1017`, and `deepseek-v4.1-flash-cvq`, `0 GiB` extra wired RAM text-only / `~926 MiB` on first image from the existing 48 shards) with full on/off controls (`--vision` / `--no-vision`, `RCS_VISION=1|0`, `RCS_PRELOAD_VISION=1`, API/MCP `vision` boolean, and Mac UI **Vision: On / Off** toggle). Starting in `0.2.0-beta.34` (same unified engine `850bfbd` and all 10 hardened Metal 4.1 workers, `3,459/3,459` kernels mangled, `0` local symbols, `0` leaks), Ciru RCS adds first-class native 512 GiB **DeepSeek-V4.1-Flash-1214** (`deepseek-v4.1-flash-1214`, loading 1214's native `encoding/encoding.py` and literal `special_spans` control tokens directly from the model folder) AND ships the qualified **DeepSeek-V4.1-Flash-1214** 256 GiB **CVQ-v2.3** (`2.58 bpw` Slab-128 H1024 + lossless W8 `lm_head`) checkpoint live on Hugging Face (`ciruai/M5-Ultra-256-CVQ-DeepSeek-V4.1-Flash`) and in the one-click catalog (`172.2 GiB` wired weights, `183.5 GiB` pinned / `196.6 GiB` RSS @ 256K, `198.2 GiB` RSS @ 512K, fits 1M via `SwaWinPool`, `0.0662` 65K KL / `-0.62%` PPL, `58.6` plain / `134.5` hybrid / `805` B=128 / `6,105` 64K prefill, `12/12` RULER through 250K, and zero-repack `TP=2` TB5 RDMA scaling at `~95 GiB/Mac` & `9,672 tok/s` 16K prefill). Building on `0.2.0-beta.33` (unified engine `850bfbd`, all 10 hardened Metal 4.1 workers with `3,459/3,459` kernels mangled, `0` local symbols, `0` leaks), Ciru RCS upgrades **DeepSeek-V4.1-Flash-1214** INT8 prefill to block-128 FP32-accumulated scaling (cutting excess KL by `44–51%` at full speed), ships the tuned **DeepSeek-V4.1-Flash-1214 CVQ-v2.3 256 GiB** (`2.58 bpw` + lossless W8 head) Metal 4.1 runtime with `512K` context and `10–15%` batch/verify speedups, and adds **DeepSeek-V4.1 CVQ-v2.3 TP=2 TB5 RDMA** tensor parallelism (`~95 GiB/Mac`, `1.60x` prefill scaling, zero weight repacking). Starting in `0.2.0-beta.32` (unified engine `69005ac`, all 10 hardened Metal 4.1 workers with `3,419/3,419` kernels mangled, `0` local symbols, `0` leaks), Ciru RCS integrates **Qwen4-35B-A3B TP=2/4 TB5 RDMA & NAX prefill waves** (`20.8K TP=1 / 33.5K TP=2` PP16K, `31.8K TP=2` PP64K, `1.61×` scaling, `37.4 GiB` RSS/node, `0 B` worker SSD) alongside the Qwen4 protocol/vision/1M/concurrency fixes (`224` SLO / `384` max slots, `106.5 s` 1M cold prefill, `20.6 ms` warm TTFT, Anthropic `/v1/messages` + XML tools + `image_url` vision); adds **DeepSeek-V4.1-Flash-1214** literal `special_spans` tokenization (`_SpanPrefixTokenCache`) and 3-regime **CVQ-v2.3 Slab-128 H512** Metal 4.1 runtime alongside DeepSeek-V4.1 TP>1 Engram/Markov/ring fixes, `seed=0` determinism, and DSML attribute-order/unclosed-tag recovery; fixes **Inkling-2-Small** multi-slot/SWA/DSpark state isolation, `Inkling2StreamParser` >32-char tool headers and missing `<|end_message|>` recovery, and `reasoning_effort`/`output_text` normalization; and fixes **Amazon Ergo** W8A8 dense attention precision, repeated `<ctrl1>` stripping, long-prefill SSE header deadlines (`RCS_SSE_HEADER_DEADLINE_S`), and `tool_choice="none"` prefix-cache preservation with exact `reasoning_tokens` across Ergo, Inkling-2, and DeepSeek-V4.1. Starting in `0.2.0-beta.30` (unified engine `84d7ddf`, all 10 hardened Metal 4.1 workers with `3,049/3,049` kernels mangled, `0` local symbols, `0` leaks), Ciru RCS integrates **DeepSeek-V4.1 Sub-project 3B TP=2 TB5 RDMA** (dual-rail Lyapunov UMA sync, `0 B` worker SSD, up to `128` concurrent slots on both 1-node and 2-node TP=2, `15/15` 0-ULP bit-locked coupled Gumbel-Max, `9.45K–9.68K tok/s` cold prefill across `16K–524K`, `62.2 ms` 524K warm TTFT, `1,102.9 tok/s` sustained / `1,927 tok/s` peak at `c=128`); integrates **Kimi-K3.1-Pro TP=4 Wave 1–3.3** (`16` concurrent slots, `4K` prefill chunk, 1-pass batched coupled DSpark, zero-barrier deferred KDA commit across all 16 slots); integrates native **TP=2/4 Ling-3.2-flash** FP8+MTP+VL support and **`+38%` TP=2 prefill** via Pipe2Ext AllReduce overlap & strided INT8 MoE (`2,906 tok/s` PP8K Flash / `8,260 tok/s` PP8K Air); and ships all **7 verified M5 Ultra silicon laws** across the fleet: Metal 4.1 Warp-Bitonic Top-K (`1.86×–4.15×` faster, `0`-diff), Two-Tier streak-adaptive PosRing cooldown, `<think>`-scoped `4,096`-token `ThinkingLoopGuard`, Qwen4 `M<=16` GDN verify & `PosRing cap=15` (`+18.1%` copy, `+6.1%` prose) plus zero-reload `40L <-> 72L` loop-adapter & `xhigh` reasoning-effort decoupling hook (auto-enabled when `loop_adapter_mlx.safetensors` is present or `RCS_QWEN4_LOOP_ADAPTER` is set), Amazon Ergo causal burst-12 DSpark widening (`+3.24%` geomean, default `RCS_ERGO_BURST_WIDE=12`), fused 5-layer DFlash2 (`4.18 -> 1.56 ms`), and 4-round warmed per-request Dinkelbach calibration on ERNIE-5.5 (`+5.2%` hybrid). Starting in `0.2.0-beta.29` (unified engine & all 10 hardened Metal 4.1 workers `6758609`, 2,895/2,895 Metal kernels mangled, 0 local symbols / 0 leaks), Ciru RCS adds **Qwen4-35B-A3B M5 Ultra W8 Flagship** (`qwen4-35b-a3b-m5-ultra-w8`, `ciruai/M5-Ultra-W8-Qwen4-35B-A3B`, `54.35 GiB`, BF16 parity, `18.3K` PP4K, `209–252 tok/s` `B=1` hybrid, `708 tok/s` `c=8`, `1,030 tok/s` GPU / `980 tok/s` HTTP `c=16`, 16 slots) and **Qwen4-35B-A3B CVQ** (`qwen4-35b-a3b-cvq`, `ciruai/M5-Ultra-64-CVQ-Qwen4-35B-A3B`, `38.97 GiB`, fits 64 GiB Macs at 256K+ and 1M native context, `180.9` plain / `271.3` hybrid / `773.9` `c=16` tok/s) with upgraded `mtp-1207` MTP-3 weights and Waves P2/P3/D1–D3/C1/C2; upgrades **Amazon Ergo 1.1T CVQ-v2.3** for 1×512 (`8 KiB BN=64` prefill, Sparse Compact-K `BM=16` NAX down/up up to `M=48` `+45.4%`, warp-parallel Top-8 bucketing `2.7×` faster, Split-INT8 NAX FP32-logits LM head, `B=8` `62.3 tok/s`) and 2-node TP=2 (whole-expert EP=2 replication, 2 MiB adaptive UMA with Lyapunov `sched22` default, tail-free W8 dense grids, `PP8192`); upgrades **DeepSeek-V4.1-Flash** (CVQ-v2 & MXFP4) with bit-locked coupled Gumbel-Max across BF16/W8 LM heads, 1-wave Q4 DSpark, GPU CertHead early-exit, parallel 15-bit trellis (`+12%` NAX), 6 KiB `BN=32` verify, and multi-slot `PrefillBatch`; and adds universal late prefix-cache re-check for simultaneous shared-prefix bursts and configurable `RCS_EVENT_SPIN_MS`. Starting in `0.2.0-beta.27` (unified engine & all 10 hardened Metal 4.1 workers `6a6c24d`, 0 local symbols / 0 leaks), Ciru RCS adds **Inkling-2-Small CVQ-v2.3** (`inkling-2-small-cvq`, `ciruai/M5-Ultra-256-CVQ-Inkling-2-Small`, `594B-A17B` in `207.46 GiB` at `2.80` bpw Slab-128 H512 + lossless W8 non-MoE + bundled DSpark depth-7, `0.02242` 65K KL / `95.94%` Top-1 / `99.998%` Top-10, fitting a single stock `256 GiB` Mac at `223.1 GiB` wired for 256K context, `53.3 tok/s` plain / `98.4–100.9 tok/s` hybrid, `2,511 tok/s` 4K prefill) alongside native W8+BF16 `inkling-2-small`; and merges the **Qwen4-35B-A3B M5 Ultra Flagship** backend (`CVQ-G4-H64 + W8-Spine + 48K SLC shortlist`, Prefill Wave P1 + Decode Wave D1 up to `180.9 tok/s` plain / `271.3 tok/s` hybrid / `11.1K tok/s` prefill, plus QSA TopK512 TG barrier race and constant `nSplits=8` `pos=256` 0-ULP fixes). Starting in `0.2.0-beta.26` (unified engine & all 10 hardened Metal 4.1 workers `7ddebc6`, 0 local symbols / 0 leaks), Ciru RCS upgrades **Amazon Ergo 1.1T-A55B CVQ** (`ergo-cvq`) to **CVQ-v2.3 Slab-128 H1024** (`ciruai/M5-Ultra-512-CVQ-Amazon-Ergo-1.1T`, `417.80 GiB`, `3.120` expert bpw + lossless W8 dense, `0.01743` 65K KL beating Ergo-SiOQ by `15.5%` and CVQ-v1 by `57%`, fitting `1× 512 GiB` or lossless `2× 256 GiB` TB5 RDMA with split M=1 Slab-128 dispatch); adds **DeepSeek-V4.1-Flash CVQ-v2** (`deepseek-v4.1-flash-cvq`, `ciruai/M5-Ultra-256-CVQ-DeepSeek-V4.1-Flash`, `2.58` bpw trellis, `191.7 GiB` wired at `256K` and `207.3 GiB` wired at `1M` via `SwaWinPool` on a single stock `256 GiB` Mac, `102.4 tok/s` hybrid, lazy Metal 4.1 vision) alongside native MXFP4 `deepseek-v4.1-flash-1017`; replaces legacy `glm-5.3-flash-oq4e-mtp` in the download catalog with **GLM-5.3-Flash CVQ** (`glm-5.3-flash-cvq`, while keeping legacy local-folder launch and tool parsing); enables persistent NVMe `DiskPrefixStore` by default on single-host DeepSeek-V4.1 and ERNIE-5.5 (`49.9x` warm-turn TTFT on ERNIE-5.5, `6.51 GiB/s` reload on DeepSeek-V4.1); and ships lazy ViT residency on Qwen4-35B-A3B (`-0.84 GiB` text-only RSS), support-matched GPU Gumbel-Max sampling on ERNIE-5.5 (`+5.6%` `T=1.0`), calibrated `T>0` TreeSpec on GLM-5.3, and `64M`-pixel VL decompression-bomb guards. Starting in `0.2.0-beta.25` (engine `f64bdea`, hardened `glm53-worker` 280/280 kernels mangled), Ciru RCS adds **GLM-5.3-Flash CVQ** (`glm-5.3-flash-cvq`, `ciruai/M5-Ultra-256-CVQ-GLM-5.3-Flash`, 150.43 GiB direct BF16-sourced 3.88-bpw mixed VQ4+G4+H32 + 100% G4 MTP-0, fitting a stock 256 GiB Mac at 170.64 GiB Metal with 528K context & `autoFit=0`), ships optimized CVQ Metal 4.1 decode/verify/prefill kernels (51.6 tok/s plain, 85.7 tok/s greedy / 72.8 tok/s T=0.6 hybrid MTP-0, 2,542 tok/s prefill, 256K needles 2/2 exact), and fixes greedy MTP-0 LM-head confidence rescoring for EV-trim (+70% greedy hybrid speed across both CVQ and legacy `oQ4e-mtp`). Starting in `0.2.0-beta.24` (unified v23 engine & all 10 hardened Metal 4.1 workers `f58e7be`), Ciru RCS adds **Qwen4-35B-A3B** (`qwen4exp-worker`, W8+BF16 + UMA PLE + DFlash2 + optional local CVQ-4 overlay, 1M native context with auto 4-slice INT8 KV), **ERNIE-5.5-Flash-Preview** (`ernie55-worker`, native FP8+MXFP4, `Ernie55StreamParser`, F32 sinks/k_norm & deterministic DSA), and **Inkling-2-Small** (`inkling2-worker --family inkling2`, 594B-A17B); upgrades **Amazon Ergo 1.1T-A55B CVQ** to direct **BF16-sourced CVQ** (`95.0%` top-1 vs BF16, `+0.37%` PPL) plus Wave A/B/C kernels (`+18%` plain single-node decode to `24.8 tok/s`, `18.8 tok/s` at 265K via FlashDecoding-NAX INT8-KV, CPU NEON Markov & 0-ULP TreeSpec, lossless pure W8 dense `q6Mask=0` on `2x256 GB` auto-fit); adds FlashDecoding-NAX INT8-KV on Inkling-2, exact GPU Top-K (`K<=64`) & lossless batched `T>0` speculation across all v23 backends, and missing threadgroup barrier fixes for GLM-5.3, Kimi-K3.1, and Inkling-2. Starting in `0.2.0-beta.22` (built on `0.2.0-beta.21`, unified engine & all 8 hardened Metal 4.1 workers `090d4be`), Ciru RCS adds per-model tested node-count selection (`DeepSeek-V4.1: 1/2/4`, `Amazon Ergo 1.1T-A55B CVQ: 1/2`, `Kimi-K3.1-Pro: 4`, single-node models: `1`), built-in local CVQ cards plus `+ Add local model / CVQ folder…` side-by-side custom weight import (`custom_models.json` + `--model-spec`), qualified 1-node & 2-node TP=2/EP=2 Amazon Ergo 1.1T-A55B CVQ (`ergo-worker`, 2×256 GB wired auto-fit, 1-pass batched DSpark, and `ErgoStreamParser` `<ctrl1>`–`<ctrl4>`/`<ctrl100>` reasoning & tool streaming), and Inkling-2-Mini packed CVQ-3 (`3.13 bpw`) / CVQ-4 (`4.13 bpw`) with 1-pass batched DSpark and `F_NOCACHE` CVQ pread; from `0.2.0-beta.21` (`2305a64`), all backends load safetensors through a 16 KiB-aligned `F_NOCACHE` bounce buffer (0 MiB APFS UBC page-cache growth during load), GLM-5.3-Flash tightens its stock 256 GB wired auto-fit (69% cap -> ~175.7 GiB while keeping MTP-0 active, logging `iogpu.wired_limit_mb`/`wired_lwm_mb`/`dynamic_lwm`), and all distributed TP backends include AGX `waitForEvent` watchdog fallthrough detection plus GPU-pulsed RDMA barriers eliminating IOGPU anti-phase eviction ping-pong; from `0.2.0-beta.20` (`1a4974a`), every model family streams OpenAI `tool_calls` arguments incrementally token-by-token (DeepSeek-V4.1, Kimi-K3.1-Pro, Inkling-2/Tess, GLM-5.3-Flash, Ling 3.2 Air, LingSante, Qwen, and Liquid LFM3) with elapsed-time SSE `: keepalive` heartbeats (`RCS_SSE_KEEPALIVE_S`, default 15s) so large file-writing tool calls and long prefills never trigger client stream-stall timeouts; additionally, from `0.2.0-beta.19`, concurrent multi-slot Kimi-K3.1-Pro DSpark and GLM-5.3 external drafter aux-capture seeds are flushed safely before overwrites with unseeded gap-floor guards, HTTP request bodies support up to 64 MiB text / 256 MiB multimodal (configurable via `--max-request-body-mb` / `CIRU_MAX_REQUEST_BODY_BYTES`), headless CLI overrides (`--model-alias`, `--kv-pages`, `--max-slots`, `--lossless-prefill`) are supported, Inkling-2/Tess uses `LOCAL_RING=8192` + exact prefix snapshot walk + malformed tool-JSON fallback, client `max_tokens` above `max_ctx` is clamped instead of returning HTTP 400, and TB5 RDMA shard client fixes are bundled. Starting in `0.2.0-beta.16`, launching through the Ciru RCS app API automatically forwards allowlisted `RCS_DIST_*` and `RCS_ENGRAM_*` variables from the Coordinator Mac to all paired Worker Macs; for manual headless CLI launches, set identical values on every rank.

| Variable | Default | Description |
| --- | --- | --- |
| `RCS_DIST_MAX_RAILS` | unset (all) | Hard cap on active RDMA rails per peer (`1..64`). Leave unset to automatically use all cabled Thunderbolt 5 links (e.g. all 4 cables). |
| `RCS_DIST_MIN_RAILS` | unset (`0`) | Fail loudly during startup if fewer than `N` active RDMA rails survive per peer (e.g. `RCS_DIST_MIN_RAILS=4` to guarantee all 4 cables are active). |
| `RCS_DIST_FORCE_RAILS` | unset (auto) | Force a fixed stripe count for every collective message. Normally leave unset: auto mode uses 1 rail for small decode packets (lowest latency) and fans out across all active rails for large prefill/weight transfers. |
| `RCS_DIST_MTU` | `auto` | Override RDMA MTU (`4096` or `1024`). |
| `RCS_DIST_LOAD_TIMEOUT_MS` | `300000` | Bulk weight/Engram RDMA streaming & load-barrier timeout in milliseconds (`1000..3600000`; default 5 minutes). Peer disconnects (e.g. `SIGKILL`) still abort immediately via TCP EOF. |
| `RCS_DIST_FORCE_TB_GID` | `auto` | Override Thunderbolt GID[0] fallback (`0` or `1`). Normally leave unset: `0.2.0-beta.16` automatically negotiates GID[0] fallback symmetrically per cable if RoCEv2 GID discovery is empty. |

### Memory, CVQ & Model Tuning

| Variable | Default | Description |
| --- | --- | --- |
| `RCS_CVQ_DIR` | `""` | Packed CVQ directory for Inkling-2-Mini CVQ (set automatically from `--cvq-dir`) |
| `RCS_CVQ_MODE` | `""` | Active Inkling-2 packed CVQ tier (`cvq3` or `cvq4`; set automatically from `--cvq-mode`) |
| `RCS_ERGO_DSPARK_DIR` | auto | Path to companion `Amazon-Ergo-DSpark*` drafter weights (auto-discovered in sibling folder when present) |
| `RCS_ERGO_CVQ_*` | auto | Forwarded from Coordinator to paired Worker ranks on 2-node Ergo CVQ (`SPARSE_MAX_M`, `DN_INT8`, `DENSE_Q6`, `DENSE_Q4`) |
| `RCS_ERGO_BURST_WIDE` | `12` | Causal DSpark burst block width for Amazon Ergo (`12` default = `+3.24%` geomean; set `0` to lock at `B=8`) |
| `RCS_QWEN4_LOOP_ADAPTER` | auto | Optional path to Qwen4 `loop_adapter_mlx.safetensors` for zero-reload `40L <-> 72L` switching (auto-detected if placed in model dir or sibling `Qwen4-35B-A3B-LoopAdapter-mlx-t3*` folder) |
| `RCS_QWEN4_XHIGH` | auto (`1` w/ adapter) | Decouples `reasoning_effort="xhigh"` template from `72L` loop depth on Qwen4 (`loop_depth=1` forces 40L, `loop_depth=3` forces 72L) |
| `RCS_LOOP_GUARD` | `1` | Enables `<think>`-scoped `4,096`-token rolling-hash `ThinkingLoopGuard` (`0` disables globally, or pass `"loop_guard": false` per request) |

| Variable | Default | Description |
| --- | --- | --- |
| `RCS_ENGRAM_MODE` | `auto` | DeepSeek-V4.1-Flash multi-node Engram storage (`auto`, `fp8`, `q4`, or `mmap`). Set on Rank 0 (broadcast to all ranks). `auto` uses `fp8` on ≥360 GB (`TP=2`) / ≥220 GB (`TP=4`), `q4` (RAM-resident, 0 disk I/O) on ≥290 GB (`TP=2`) / ≥144 GB (`TP=4`, e.g. 4× 192 GB+), and `mmap` below that (including desktop 2× 256 GB and 4× 128 GB Macs to prevent jetsam). |
| `RCS_PREFILL_INT8` | `2` | DeepSeek-V4.1-Flash prefill precision at `M >= 256` (`2` = block-128 FP32-accumulated INT8 MoE + FP8 projections, `1` = MoE-only INT8, `0` = pure FP16-NAX lossless prefill). Decode, speculative verify, and MLA KV cache are already 100% FP16/BF16-NAX by default. |
| `RCS_IDX_INT8` | `1` | DeepSeek-V4.1-Flash Lightning Indexer prefill precision at `M >= 17` (`1` = INT8-NAX indexer, `0` = pure FP16 indexer). Combine `RCS_PREFILL_INT8=0 RCS_IDX_INT8=0` for zero INT8 anywhere in the forward pass. |
| `RCS_VISION` | `auto` | Turn multimodal vision on (`1`/`true`/`on`) or off (`0`/`false`/`off`) on DeepSeek-V4.1-Flash without editing model files (CLI `--vision`/`--no-vision` takes precedence; single-node `TP=1` only). |
| `RCS_PRELOAD_VISION` | `0` | Set to `1` to eagerly preload the `~926 MiB` BF16 DeepSeek-V4.1 vision encoder at startup instead of lazy-loading it on the first image request. |
| `RCS_PREFIX_CACHE_DIR` | `~/.cache/ciru-rcs/prefix-cache` | Persistent NVMe prefix KV cache directory for single-host DeepSeek-V4.1, Qwen4, and ERNIE-5.5 (`off`/`0`/`none` disables disk persistence). |
| `RCS_PREFIX_CACHE_MAX_GB` | `32` | Maximum NVMe disk budget (GiB) for `DiskPrefixStore` (`0` disables disk persistence). |
| `RCS_GLM53_NO_AUTOFIT` | `0` | Set to `1` to bypass automatic wired-memory fitting on GLM-5.3-Flash (useful only if you manually raised `iogpu.wired_limit_mb`). |
| `RCS_SSE_HEADER_DEADLINE_S` | `10.0` | Seconds to wait before emitting SSE response headers and `: keepalive` heartbeats during long prefills so upstream proxies (e.g. Cloudflare) never time out waiting for the first token (`0` restores first-token start). |
| `CIRU_MAX_REQUEST_BODY_BYTES` | `67108864` / `268435456` | Override HTTP request body ceiling in bytes (`64 MiB` text / `256 MiB` multimodal default, supporting 1M-token prompts; returns HTTP `413` if exceeded). |

### Full-Precision / Non-INT8 Mode (DeepSeek-V4.1-Flash-1214)

On native **DeepSeek-V4.1-Flash-1214** (`deepseek-v4.1-flash-1214`), all decode, speculative verify, and MLA KV cache operations already run in pure FP16/BF16-NAX with the official weights (`FP8` dense + `MXFP4` experts + `BF16` LM head). INT8 is only used during prefill (`RCS_PREFILL_INT8=2` at `M >= 256` and `RCS_IDX_INT8=1` at `M >= 17`).

To disable INT8 prefill completely (100% FP16-NAX end-to-end):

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
  *(For multi-node `TP=2/4`, `RCS_PREFILL_INT8` and `RCS_IDX_INT8` are not auto-forwarded across cluster nodes yet — set them on every participating Mac.)*

### Multimodal Vision On / Off (DeepSeek-V4.1-Flash)

All three DeepSeek-V4.1-Flash recipes (`deepseek-v4.1-flash-1214`, `deepseek-v4.1-flash-1017`, and `deepseek-v4.1-flash-cvq`) ship with their vision weights embedded inside the existing 48 checkpoint shards — **no separate vision/mmproj file download is required**. Vision is enabled by default on single-Mac (`TP=1`) launches and lazy-loads on the first image (`0 GiB` extra wired RAM on text-only workloads; `~926 MiB` BF16 once an image is processed; set `RCS_PRELOAD_VISION=1` to preload at startup). Multi-node `TP=2/4` runs keep vision disabled.

To turn vision on or off explicitly (precedence: CLI flag > `RCS_VISION` env > checkpoint default):

- **Mac GUI app:** use the **Vision: On / Off** toggle on any DeepSeek-V4.1 card before clicking **Load** / **Download & load**.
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
- **M5 Ultra fleet (`model` selector):** all single-node DeepSeek-V4.1 profiles enable vision by default; add `RCS_VISION=0` to `~/.local/share/ciru-rcs/runtime.env` (or pass `--no-vision` to `rcs-serve-dsv41` / `serve_openai.py`) to disable it. When disabled, `GET /rcs/status` reports `"supports_multimodal": false` and image requests return HTTP `400`.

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

- `model_dir`: folder name under the remote `rcs-weight-server --root` directory (no path separators or `..`).
- `shards`: maps each non-local `.safetensors` filename to `<host>:<port>` (prefer routable LAN IPs over `.local` names on multi-homed clusters). Local shards present on disk take precedence.

### Log & Data Locations
- App data & models: `~/Library/Application Support/Ciru RCS/`
- The app writes `Logs/engine.log` under the app data directory and keeps the last nonempty log as `Logs/engine.previous.log` when the next engine starts.
- Benchmark records: `~/Library/Application Support/Ciru RCS/benchmarks/`
