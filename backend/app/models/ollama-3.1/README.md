# Supplied Llama 3.1 PEFT Adapter

This directory contains a Hugging Face PEFT LoRA adapter, not an Ollama
Modelfile, GGUF, or standalone model.

## Verified metadata

- Base repository: https://huggingface.co/meta-llama/Llama-3.1-8B
- Base architecture: Llama 3.1 8B causal language model
- Adapter type: LoRA for `CAUSAL_LM`
- Rank: 8
- Alpha: 16
- Dropout: 0.05
- Target modules: `q_proj`, `v_proj`
- Adapter tensor file: `adapter_model.safetensors` (128 tensors)
- Bundled tokenizer vocabulary: 128,256 tokens; no chat template in its config

The supplied metadata does not identify the training dataset or task. No
forensic-specific fine-tuning claim is made. The gated base-model weights must
be obtained separately and used with Transformers and PEFT. Ollama does not
load this adapter directory directly.

## Use in VERITECH

From `backend/`, authenticate to Hugging Face after obtaining access to the
gated repository and download the base weights:

```powershell
hf auth login
hf download meta-llama/Llama-3.1-8B
```

Then configure:

```text
LLM_PROVIDER=transformers_lora
BASE_MODEL_NAME=meta-llama/Llama-3.1-8B
LORA_ADAPTER_PATH=./app/models/ollama-3.1
LORA_LOCAL_FILES_ONLY=true
```

Inference is lazy-loaded by the shared backend LLM service. It has not been
verified in the current environment because the base weights are absent.
`optimizer.pt`, `scheduler.pt`, `rng_state.pth`, `trainer_state.json`, and
`training_args.bin` are training/resume files and are not needed for inference.
