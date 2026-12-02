# Ciru RCS — Agent & CLI Reference (`RCSagent.md`)

This guide gives coding agents, benchmarks, and automation scripts everything needed to discover, launch, query, and inspect **Ciru RCS** on Apple Silicon (M5 / M6, macOS 27.0+) without using the GUI.

> **Bundled location:** `/Applications/Ciru RCS.app/Contents/Resources/RCSagent.md`

---

## 1. Quick Start — Connect to a Running Instance

Whenever a model is running in Ciru RCS (via the GUI or headless CLI), it exposes a standard OpenAI-compatible HTTP/SSE server on **`http://127.0.0.1:18753`** with model alias **`main`**.

### Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` (or `/healthz`) | Lightweight liveness check |
| `GET` | `/status` (or `/v1/status`, `/rcs/status`) | Live engine telemetry: active `max_ctx`, `max_slots`, `kv_pages_total`, `rss_gib`, `active_requests`, `rdma_rails`, `rdma_topo`, `rdma_mtu`, `engram_mode` |
| `GET` | `/v1/models` | OpenAI model list (`"id": "main"` + active context metadata) |
| `POST` | `/v1/chat/completions` | Chat completions (streaming SSE and non-streaming, tool calls, reasoning) |
| `POST` | `/v1/completions` | Raw text completions |

### Minimal Verification Commands

```bash
# 1. Check health and active configuration (context, slots, RDMA rails, memory mode)
curl -s http://127.0.0.1:18753/status | python3 -m json.tool

# 2. Send a streaming chat completion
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

- `"reasoning_effort": "low" | "medium" | "high" | "max"` (supported levels vary by model; check the model table below)
- `"chat_template_kwargs": {"enable_thinking": false}` to disable thinking on models that support non-thinking mode

---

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

> **Tip:** Only one server can listen on port `18753` at a time. Stop the engine in the Ciru RCS GUI before launching headlessly.

---

## 3. Model Recipes, Presets & Node Requirements

Default download directory on macOS:
`~/Library/Application Support/Ciru RCS/models/<model-id>`

| Model | `--recipe` ID | Presets (`--preset`) | Nodes (`--dist-world`) | Min RAM / Node | Edition |
| --- | --- | --- | --- | --- | --- |
| **DeepSeek-V4.1-Flash** | `deepseek-v4.1-flash-1017` | `balanced` (1M), `reasoning` (1M), `swarm` (1M) | `1`, `2`, `4` | 448 GB (`1`), 224 GB (`2`), 128 GB (`4`) | Standard & Kimi |
| **GLM-5.3-Flash** | `glm-5.3-flash-oq4e-mtp` | `balanced` (256K), `long-context` (512K), `fast-chat` (256K) | `1` | 256 GB | Standard & Kimi |
| **Inkling-2-Mini** | `inkling-2-mini` | `balanced` (256K), `long-context` (1M) | `1` | 32 GB (256K), 48 GB (1M) | Standard & Kimi |
| **Ling 3.2 Air** | `ling32-air-fp8` | `speed` (64K), `context` (256K), `swarm` (64K) | `1` | 256 GB | Standard & Kimi |
| **Liquid LFM3 1.7B** | `lfm3-1.7b-q4` | `speed` (64K), `context` (256K), `swarm` (64K) | `1` | 8 GB / 16 GB | Standard & Kimi |
| **Kimi-K3.1-Pro** | `kimi-k3.1-pro-mxfp4` | `balanced` (256K), `long-context` (512K) | `4` | 448 GB (4× 512 GB) | Kimi only |

### Automatic Memory Fitting on 256 GB / 128 GB Macs

Ciru RCS automatically inspects unified memory and macOS wired GPU limits at startup so models run without swap thrashing or jetsam kills:

- **DeepSeek-V4.1-Flash (`TP=2` on 2× 256 GB, or `TP=4` on 4× 128 GB):** Automatically selects RAM-resident **Q4 split-RAM Engram** (~51.6 GiB/node at `TP=2`, ~25.8 GiB/node at `TP=4`, zero SSD I/O during inference) and fits KV context cleanly inside available RAM (~256K–384K ctx on 2× 256 GB). On 2× 512 GB or 4× 256 GB, full FP8 split-RAM Engram and 1M context remain untouched.
- **GLM-5.3-Flash (1× 256 GB):** Automatically trims scratch/KV headroom to stay safely below macOS’s default wired GPU cap while keeping speculative decoding active. On 512 GB Macs (or 256 GB Macs with raised `iogpu.wired_limit_mb`), full presets remain untouched.
- Check `GET /status` (`max_ctx`, `max_slots`, `engram_mode`) after startup to see the exact active limits.

---

## 4. Launch Examples

### Single-Node (e.g. GLM-5.3-Flash or Inkling-2-Mini)

```bash
"/Applications/Ciru RCS.app/Contents/Resources/runtime/launch" \
  --model-dir "$HOME/Library/Application Support/Ciru RCS/models/glm-5.3-flash-oq4e-mtp" \
  --recipe glm-5.3-flash-oq4e-mtp \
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

*(For GUI-managed clusters, you can also keep the GUI’s **Cluster** tab in Worker Mode on Macs 2–4 and manage starting/stopping from the Coordinator GUI while pointing your agents at `http://127.0.0.1:18753/v1`.)*

---

## 5. Public Environment Variables

### Distributed RDMA Transport (`RCS_DIST_*`)

> **Consistency rule:** Every `RCS_DIST_*` variable is exchanged during cluster bootstrap and **must have the exact same value on all ranks** (or be unset on all ranks). Mismatched values abort startup cleanly with an error.

| Variable | Default | Description |
| --- | --- | --- |
| `RCS_DIST_MAX_RAILS` | unset (all) | Hard cap on active RDMA rails per peer (`1..64`). Leave unset to automatically use all cabled Thunderbolt 5 links (e.g. all 4 cables). |
| `RCS_DIST_MIN_RAILS` | unset (`0`) | Fail loudly during startup if fewer than `N` active RDMA rails survive per peer (e.g. `RCS_DIST_MIN_RAILS=4` to guarantee all 4 cables are active). |
| `RCS_DIST_FORCE_RAILS` | unset (auto) | Force a fixed stripe count for every collective message. Normally leave unset: auto mode uses 1 rail for small decode packets (lowest latency) and fans out across all active rails for large prefill/weight transfers. |
| `RCS_DIST_MTU` | `auto` | Override RDMA MTU (`4096` or `1024`). |

### Memory & Model Tuning

| Variable | Default | Description |
| --- | --- | --- |
| `RCS_ENGRAM_MODE` | `auto` | DeepSeek-V4.1-Flash multi-node Engram storage (`auto`, `fp8`, `q4`, or `mmap`). Set on Rank 0 (broadcast to all ranks). `auto` uses `fp8` on ≥360 GB (`TP=2`) / ≥220 GB (`TP=4`), `q4` (RAM-resident, 0 disk I/O) on 2× 256 GB / 4× 128 GB, and `mmap` below that. |
| `RCS_GLM53_NO_AUTOFIT` | `0` | Set to `1` to bypass automatic wired-memory fitting on GLM-5.3-Flash (useful only if you manually raised `iogpu.wired_limit_mb`). |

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
sudo sysctl iogpu.wired_limit_mb=225280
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
- Engine logs: `~/Library/Application Support/Ciru RCS/Logs/engine.log`
- Benchmark records: `~/Library/Application Support/Ciru RCS/benchmarks/`
