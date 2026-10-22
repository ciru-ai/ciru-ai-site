# Exact pinned runtime excerpts
These are actual file lines, not model outcomes. Raon fork commit `fb895662d25868756a19253ca5e0688f99b18994`; GGUF revision `fe24f24edd834355368b20353a4d499d2752b1f3`. Existing runtime snippets are from healthy published MiniCPM portable1.0.1 payload. Original paths/hashes below are provenance only. Work from this kit. Original L labels are stable, intentional omissions are not proof of absent code.

## R1: released Raon metadata
Original file gguf-summary.txt
SHA256 ab4047dae60fe58799ee5be5b41241a89ee1833172937737ffbd196e629cfd87
L0008|  "raon1.block_count": 25,
L0010|  "raon1.embedding_length": 2560,
L0014|  "raon1.expert_count": 128,
L0015|  "raon1.expert_used_count": 6,
L0019|  "raon1.vocab_size": 259840,
L0057|  "raon1.expert_feed_forward_length": 1088,
L0058|  "raon1.expert_shared_count": 1,
L0059|  "raon1.leading_dense_block_count": 1,
L0062|  "raon1.activation.situ_beta": 4.0,
L0063|  "raon1.activation.situ_linear_beta": 25.0,
L0064|  "raon1.hyper_connection.count": 4,
L0108|  "dflash.target_hidden_size": 10240,

## R2: actual Raon graph
Original file raon1.cpp
SHA256 d0759850dc47108966f549c27410bb8de6c86406f4133829bc64b432c3b62383
L0019|        hparams.is_recr_impl[i] = hparams.n_head_kv(i) == 0;
L0025|    // the hybrid memory needs both kinds: RDA layers (head_count_kv 0) and MLA layers (head_count_kv 1)
L0067|    // the extracted layer inputs are the full mHC residual: hc streams of n_embd each
L0068|    hparams.n_embd_layer_inp_impl = hparams.dsv4_hc_mult * hparams.n_embd;
L0079|    const int64_t hc = hparams.dsv4_hc_mult;
L0080|    // selector width per mHC site: pre (hc) + post (hc) + combination ((hc-1)^2, Helmert coordinates)
L0081|    const int64_t hc_mix_dim = 2*hc + (hc - 1)*(hc - 1);
L0268|    // erase gate sigmoid(beta), write gate sigmoid(beta + delta); the write/erase ratio is folded into V
L0404|    // NoPE: the "rope" dims of q and k are concatenated as they are, without rotation

## R3: admitted routed-expert boundary
Original file moe_base.py
SHA256 13eb77a3f041751a76c21789c089bfbf98b4b3f5124090791a068fae70fc283e
L0019|        if (moe.num_experts, moe.num_local_experts, moe.num_logical_experts,
L0020|                moe.experts_per_token, moe.hidden_dim, moe.intermediate_size) != (256, 256, 256, 8, 2048, 512):
L0021|            raise ValueError("ornith_tilebank requires E256/top8/H2048/I512 without shared/redundant expert slots")
L0022|        if moe.in_dtype != torch.bfloat16 or moe.activation != MoEActivation.SILU:
L0023|            raise ValueError("ornith_tilebank requires BF16 inputs and ordinary SiLU gating")
L0058|        if (layer.apply_router_weight_on_input or layer.use_grouped_topk
L0059|                or layer.custom_routing_function is not None
L0060|                or layer.num_expert_group is not None or layer.topk_group is not None
L0061|                or layer.e_score_correction_bias is not None
L0062|                or layer.scoring_func != 'softmax' or not layer.renormalize
L0063|                or layer.routed_scaling_factor != 1.0):
L0064|            raise ValueError('Ornith requires unchanged ordinary renormalized top8 routing')

## R4: three related quantization contracts
Original file config.py
SHA256 1dc43aa041c6449f4b23ac42f759f3ae6c7e1b73c33b0096f7cad5d8aba6f414
L0003|CONTRACT=dict(quant_method='ciru_q8',checkpoint_format='ciru_h128_w8_g256_bf16_v1',
L0004|              group_size=256,transform_block=128,routed_weight_bits=8)

Original file method.py
SHA256 853d125f3357cd508cfbaca0bd0f57409678475e50844e73cb63d611ee2173c8
L0029|    def create_weights(self,layer,num_experts,hidden_size,intermediate_size_per_partition,params_dtype,**attrs):
L0030|        if (num_experts,hidden_size,intermediate_size_per_partition,params_dtype)!=(256,2048,512,torch.bfloat16):
L0031|            raise ValueError('Ciru Q8 requires E256/H2048/I512 BF16')
L0032|        if target_prefix(self.prefix) not in {f'layers.{i}.mlp.experts' for i in range(40)}:raise ValueError(self.prefix)
L0033|        self.runtime=self.slot=None;layer._ornith_weights_ready=False;layer._ultra_loaded=set()
L0034|        for role,n,k in (('gate',512,2048),('up',512,2048),('down',2048,512)):
L0035|            for suffix,shape,dtype in (('codes',(256,n//16,k//32,2,16,16),torch.int8),
L0036|                                       ('scales',(256,n//16,k//256,16),torch.float16)):

Original file ultra_contract.py
SHA256 199e92189e0e878b40e7e26055a09847a966515576d7e71c667bceb531c503d4
L0005|FORMAT = 'ornith_ultra_q8_v1'
L0006|QUANT_CONFIG = dict(quant_method='ornith_g256', checkpoint_format=FORMAT,
L0007|                    routed_weight_bits=8, group_size=32, transform_block=0,
L0008|                    dense_dtype='bfloat16', head_format='w8_g128_h128')
L0021|    out = {}
L0022|    for projection, n, k in (('gate', 512, 2048), ('up', 512, 2048), ('down', 2048, 512)):
L0023|        out[f'ultra_{projection}_codes'] = ((256, n//16, k//32, 2, 16, 16), 'I8')
L0024|        out[f'ultra_{projection}_scales'] = ((256, n//16, k//32, 16), 'F16')

Original file ggml-common.h
SHA256 0061131b615c5721fc88a78feeb22c1f8c450f1c2646a317d80796a653bf595c
L0251|#define QK8_0 32
L0252|typedef struct {
L0253|    ggml_half d;       // delta
L0254|    int8_t  qs[QK8_0]; // quants
L0255|} block_q8_0;
L0256|static_assert(sizeof(block_q8_0) == sizeof(ggml_half) + QK8_0, "wrong q8_0 block size/padding");

## R5: parser/template and separate MTP binding
Original file launch.py
SHA256 67aa277b1400e16be3ef6ad805f041eb8f4e846b1421910e905b70e7c54d23fd
L0048| '--enable-auto-tool-choice','--tool-call-parser','qwen3_coder','--reasoning-parser','qwen3',

Original file raon-1-mini-preview-Q8_0.gguf.jinja
SHA256 0fa3ab8b29a608e16d5550d2131e57daf325db231cc1a0f9db71b978a0a26cfa
L0001|{#- Text-only ChatML SFT protocol for raon-1-mini. -#}
L0002|{%- set truncate_history_thinking = truncate_history_thinking if truncate_history_thinking is defined else false %}
L0034|                    {{- '\n\n<tool_call>\n<function=' + tool_call.name + '>\n' }}
L0041|            {%- if tool_call.arguments is defined %}
L0042|                {%- for args_name, args_value in tool_call.arguments|items %}
L0043|                    {{- '<parameter=' + args_name + '>\n' }}
L0044|                    {%- set args_value = args_value | string if args_value is string else args_value | tojson | safe %}
L0045|                    {{- args_value }}
L0046|                    {{- '\n</parameter>\n' }}
L0108|        {%- set preserve_reasoning = (not truncate_history_thinking) or (loop.index0 > ns.last_query_index) %}
L0121|        {{- '\n<tool_response>\n' + content + '\n</tool_response>' }}
L0131|    {%- if enable_thinking is defined and enable_thinking is false %}
L0132|        {{- '<think></think>\n\n' }}
L0133|    {%- else %}
L0134|        {{- '<think>\n' }}

Original file mtp_worker.py
SHA256 6ec84fdb2ea1e71c38a4b928a928a5cee925a1d3039b859df65984fd9e332190
L0010|        assert s is not None and s.method=='mtp' and s.num_speculative_tokens in (1,2,4,8)
L0011|        assert c.model_config.architecture=='Qwen3_5MoeForConditionalGeneration'
L0012|        assert c.model_config.hf_text_config.vocab_size==248320
L0013|        from ornith_g256.gdn_spec import install

