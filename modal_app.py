"""
Humanize Workspace — Dual-Model Turnitin-Style Modal Backend (`humanize-workspace-api`)

Two independent open-weights AI detectors (scales to $0 when idle):
  1. DesklibDetector  -> desklib/ai-text-detector-v1.01 (DeBERTa-v3-large, RAID leader)
                         Mirrors Turnitin AIW-2 role (modern LLM classification)
  2. RadarDetector    -> TrustSafeAI/RADAR-Vicuna-7B (adversarial RoBERTa-large)
                         Mirrors Turnitin AIR-1 role (paraphrase/obfuscation resilience)

Both apply:
  - Qualifying Prose Filter (excludes cover, tables/figures, headings, References)
  - Overlapping Sliding Windows (~200 words, stride 2 sentences)
  - Weighted Overlap Sentence Aggregation (fewer noisy short-sentence false positives)
  - Flagged Qualifying-Prose % with <20% low-signal note

Plus:
  - GET  /health               -> service status
  - GET  /v1/models            -> live Groq models enabled on the account
  - POST /v1/chat/completions  -> secure Groq gateway (keeps GROQ_API_KEY in Modal Secrets)
  - POST /detect               -> runs BOTH detectors in parallel, returns separate results
"""

import asyncio
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import modal

APP_NAME = "humanize-workspace-api"
# Non-commercial license inherited from Vicuna — replace or remove before charging users
RADAR_MODEL_ID = "TrustSafeAI/RADAR-Vicuna-7B"
DESKLIB_MODEL_ID = "desklib/ai-text-detector-v1.01"
PERPLEXITY_MODEL_ID = "gpt2"
MODEL_CACHE_DIR = "/models"

app = modal.App(APP_NAME)
model_cache = modal.Volume.from_name("humanize-workspace-models", create_if_missing=True)

gateway_image = modal.Image.debian_slim(python_version="3.11").pip_install(
    "fastapi[standard]>=0.115.0",
    "httpx>=0.27.0",
    "pydantic>=2.9.0",
)

detector_image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "torch>=2.4.0",
        "transformers>=4.46.0",
        "sentencepiece>=0.2.0",
        "protobuf>=5.28.0",
        "accelerate>=1.0.0",
    )
    .env({"HF_HOME": MODEL_CACHE_DIR})
)


def _extract_qualifying_prose(raw_text: str) -> Tuple[str, int, int]:
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", (raw_text or "").replace("\r\n", "\n")) if p.strip()]
    qualifying: List[str] = []
    in_references = False
    excluded_words = 0

    for idx, p in enumerate(paragraphs):
        first_line = p.split("\n")[0].strip()
        wc = len(p.split())

        if re.match(r"^(references|bibliography|works cited|reference list)\s*:?$", first_line, re.IGNORECASE):
            in_references = True
            excluded_words += wc
            continue
        if in_references:
            excluded_words += wc
            continue
        if re.match(r"^(table\s+\d+|figure\s+\d+|fig\.\s+\d+)\b", first_line, re.IGNORECASE) and wc < 90:
            excluded_words += wc
            continue
        if idx <= 2 and wc <= 45 and re.search(r"(student name|student id|module:|submission date|submission id|page \d+ of)", p, re.IGNORECASE):
            excluded_words += wc
            continue
        if "\n" not in p and wc <= 12 and not p.endswith((".", "!", "?")):
            excluded_words += wc
            continue
        if wc < 8:
            excluded_words += wc
            continue

        qualifying.append(p)

    joined = "\n\n".join(qualifying).strip()
    if not joined:
        return raw_text.strip(), len(raw_text.split()), 0
    return joined, len(joined.split()), excluded_words


def _split_sentences(text: str) -> List[str]:
    marker = "\x00"
    protected = re.sub(r"\bet al\.", f"et al{marker}", text, flags=re.IGNORECASE)
    protected = re.sub(
        r"\b(e\.g|i\.e|Dr|Mr|Mrs|Ms|Prof|Fig|St|vs|No|pp)\.",
        rf"\1{marker}",
        protected,
        flags=re.IGNORECASE,
    )
    protected = re.sub(r"(\d)\.(\d)", rf"\1{marker}\2", protected)
    raw = re.findall(r"[^.!?\n]+[.!?]+|[^.!?\n]+$", protected)
    return [
        s.replace(marker, ".").strip()
        for s in raw
        if len(s.replace(marker, ".").strip()) >= 12
    ]


def _build_overlapping_windows(
    sentences: List[str],
    target_words: int = 200,
    stride_sentences: int = 2,
) -> List[Tuple[List[int], str]]:
    if not sentences:
        return []
    windows: List[Tuple[List[int], str]] = []
    start = 0
    n = len(sentences)
    while start < n:
        idxs: List[int] = []
        wc = 0
        j = start
        while j < n and (wc < target_words or not idxs):
            idxs.append(j)
            wc += max(1, len(sentences[j].split()))
            j += 1
        windows.append((idxs, " ".join(sentences[k] for k in idxs)))
        if j >= n:
            break
        start += max(1, stride_sentences)
    return windows


def _aggregate_sliding_window_result(
    detector_key: str,
    display_name: str,
    model_version: str,
    sentences: List[str],
    windows: List[Tuple[List[int], str]],
    window_probs: List[float],
    qualifying_words: int,
    excluded_words: int,
) -> Dict[str, Any]:
    accum: List[List[float]] = [[] for _ in sentences]
    for (idxs, _), prob in zip(windows, window_probs):
        for idx in idxs:
            accum[idx].append(prob)

    sentence_results: List[Dict[str, Any]] = []
    flagged_words = 0
    total_sentence_words = 0
    weighted_sum = 0.0

    for s, scores in zip(sentences, accum):
        avg_p = round(sum(scores) / len(scores), 4) if scores else 0.0
        wc = max(1, len(s.split()))
        flagged = avg_p >= 0.65
        total_sentence_words += wc
        weighted_sum += avg_p * wc
        if flagged:
            flagged_words += wc
        sentence_results.append(
            {
                "text": s,
                "aiProbability": avg_p,
                "flagged": flagged,
                "windowsChecked": len(scores),
            }
        )

    flagged_prose_ratio = flagged_words / max(1, total_sentence_words)
    mean_window_prob = weighted_sum / max(1, total_sentence_words)
    overall = round(float(flagged_prose_ratio if qualifying_words >= 300 else mean_window_prob), 4)

    if qualifying_words < 300:
        note = f"Short sample ({qualifying_words} qualifying words < 300 recommended minimum)."
    elif overall < 0.20:
        note = "Low signal (<20% review threshold)."
    else:
        note = f"{round(flagged_prose_ratio * 100)}% of qualifying prose words flagged >= 65%."

    classification = "ai" if overall >= 0.60 else ("mixed" if overall >= 0.20 else "human")
    flagged_count = sum(1 for item in sentence_results if item["flagged"])
    return {
        "provider": detector_key,
        "name": display_name,
        "modelVersion": model_version,
        "overallAiProbability": overall,
        "rawMeanProbability": round(float(mean_window_prob), 4),
        "flaggedProsePercent": round(float(flagged_prose_ratio * 100), 1),
        "qualifyingWords": qualifying_words,
        "excludedWords": excluded_words,
        "windowsAnalyzed": len(windows),
        "classification": classification,
        "confidenceCategory": "low_sample" if qualifying_words < 300 else ("below_20_threshold" if overall < 0.20 else "review_required"),
        "summary": (
            f"Scanned {len(windows)} overlapping window(s) across {qualifying_words} qualifying prose words "
            f"(excluded {excluded_words} non-prose words); flagged {flagged_count}/{len(sentence_results)} sentences. "
            f"{note} Estimates are not proof of authorship."
        ),
        "sentences": sentence_results,
    }


@app.cls(
    image=detector_image,
    gpu="T4",
    volumes={MODEL_CACHE_DIR: model_cache},
    scaledown_window=120,
    timeout=240,
)
class DesklibDetector:
    @modal.enter()
    def load(self) -> None:
        import torch
        import torch.nn as nn
        from huggingface_hub import hf_hub_download
        from safetensors.torch import load_file
        from transformers import AutoConfig, AutoModel, AutoTokenizer

        class DesklibAIDetectionModel(nn.Module):
            def __init__(self, config):
                super().__init__()
                self.model = AutoModel.from_config(config)
                self.classifier = nn.Linear(config.hidden_size, 1)

            def forward(self, input_ids, attention_mask=None):
                outputs = self.model(input_ids, attention_mask=attention_mask)
                last_hidden_state = outputs[0]
                mask = attention_mask.unsqueeze(-1).expand(last_hidden_state.size()).float()
                pooled = torch.sum(last_hidden_state * mask, dim=1) / torch.clamp(mask.sum(dim=1), min=1e-9)
                logits = self.classifier(pooled)
                return torch.sigmoid(logits).squeeze(-1)

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        config = AutoConfig.from_pretrained(DESKLIB_MODEL_ID)
        self.tokenizer = AutoTokenizer.from_pretrained(DESKLIB_MODEL_ID)
        self.model = DesklibAIDetectionModel(config)
        weights_path = hf_hub_download(DESKLIB_MODEL_ID, "model.safetensors")
        state_dict = load_file(weights_path)
        self.model.load_state_dict(state_dict, strict=False)
        self.model.to(self.device)
        self.model.eval()
        try:
            model_cache.commit()
        except Exception:
            pass

    def _score_batch(self, texts: List[str], batch_size: int = 8) -> List[float]:
        import torch

        probs: List[float] = []
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            inputs = self.tokenizer(
                batch,
                padding=True,
                truncation=True,
                max_length=768,
                return_tensors="pt",
            )
            inputs = {k: v.to(self.device) for k, v in inputs.items()}
            with torch.no_grad():
                out = self.model(input_ids=inputs["input_ids"], attention_mask=inputs["attention_mask"])
                vals = out.detach().cpu().tolist()
                if isinstance(vals, float):
                    vals = [vals]
            probs.extend([round(float(p), 4) for p in vals])
        return probs

    @modal.method()
    def score_text(self, text: str) -> Dict[str, Any]:
        qualifying_text, q_words, ex_words = _extract_qualifying_prose(text)
        sentences = _split_sentences(qualifying_text)
        if not sentences:
            return _aggregate_sliding_window_result("primary", "Primary AI Detector", DESKLIB_MODEL_ID, [], [], [], 0, ex_words)
        windows = _build_overlapping_windows(sentences, target_words=200, stride_sentences=2)
        probs = self._score_batch([w[1] for w in windows], batch_size=8)
        return _aggregate_sliding_window_result(
            "primary",
            "Primary AI Detector",
            DESKLIB_MODEL_ID,
            sentences,
            windows,
            probs,
            q_words,
            ex_words,
        )


@app.cls(
    image=detector_image,
    gpu="T4",
    volumes={MODEL_CACHE_DIR: model_cache},
    scaledown_window=120,
    timeout=240,
)
class RadarDetector:
    @modal.enter()
    def load(self) -> None:
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.tokenizer = AutoTokenizer.from_pretrained(RADAR_MODEL_ID)
        self.model = AutoModelForSequenceClassification.from_pretrained(RADAR_MODEL_ID)
        self.model.to(self.device)
        self.model.eval()
        self.id2label = getattr(self.model.config, "id2label", {}) or {}
        self.ai_index = 0
        for idx, label in self.id2label.items():
            if any(k in str(label).lower() for k in ("ai", "fake", "generated")):
                self.ai_index = int(idx)
                break
        try:
            model_cache.commit()
        except Exception:
            pass

    def _score_batch(self, texts: List[str], batch_size: int = 12) -> List[float]:
        import torch
        import torch.nn.functional as F

        probs: List[float] = []
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            inputs = self.tokenizer(
                batch,
                padding=True,
                truncation=True,
                max_length=512,
                return_tensors="pt",
            )
            inputs = {k: v.to(self.device) for k, v in inputs.items()}
            with torch.no_grad():
                logits = self.model(**inputs).logits
                batch_probs = F.log_softmax(logits, dim=-1)[:, self.ai_index].exp().tolist()
            probs.extend([round(float(p), 4) for p in batch_probs])
        return probs

    @modal.method()
    def score_text(self, text: str) -> Dict[str, Any]:
        qualifying_text, q_words, ex_words = _extract_qualifying_prose(text)
        sentences = _split_sentences(qualifying_text)
        if not sentences:
            return _aggregate_sliding_window_result("paraphrase", "Paraphrase-Resilience Detector", RADAR_MODEL_ID, [], [], [], 0, ex_words)
        windows = _build_overlapping_windows(sentences, target_words=200, stride_sentences=2)
        probs = self._score_batch([w[1] for w in windows], batch_size=12)
        return _aggregate_sliding_window_result(
            "paraphrase",
            "Paraphrase-Resilience Detector",
            RADAR_MODEL_ID,
            sentences,
            windows,
            probs,
            q_words,
            ex_words,
        )


@app.cls(
    image=detector_image,
    gpu="T4",
    scaledown_window=120,
    timeout=180,
)
class ForensicsEngine:
    """
    Python/PyTorch Statistical Forensics Engine:
    - Real neural token-level perplexity (mean, min, max)
    - Real sentence-level perplexity burstiness (std dev / coefficient of variation)
    - GLTR-style token predictability rank buckets:
        top-10, top-100, top-1000, >1000 (surprising/rare human choices)
    - Lexical diversity & sentence-length entropy (numpy)
    """

    @modal.enter()
    def load(self) -> None:
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.tokenizer = AutoTokenizer.from_pretrained(PERPLEXITY_MODEL_ID)
        if self.tokenizer.pad_token is None:
            self.tokenizer.pad_token = self.tokenizer.eos_token
        self.model = AutoModelForCausalLM.from_pretrained(PERPLEXITY_MODEL_ID)
        self.model.to(self.device)
        self.model.eval()

    def _compute_text_metrics(self, text: str) -> Dict[str, Any]:
        import math
        import torch
        import torch.nn.functional as F

        enc = self.tokenizer(text, return_tensors="pt", truncation=True, max_length=1024)
        input_ids = enc["input_ids"].to(self.device)
        if input_ids.size(1) < 4:
            return {
                "perplexity": 0.0,
                "curvature": 0.0,
                "meanEntropy": 0.0,
                "top10": 0.0,
                "top100": 0.0,
                "top1000": 0.0,
                "gt1000": 0.0,
                "tokenCount": 0,
                "tokenHighlights": [],
            }

        with torch.no_grad():
            outputs = self.model(input_ids=input_ids, labels=input_ids)
            loss = float(outputs.loss.item())
            logits = outputs.logits[0, :-1, :].float()  # predict next token
            targets = input_ids[0, 1:]

            # Exact rank of each true next token (GLTR forensics)
            true_logits = logits.gather(1, targets.unsqueeze(1))
            ranks = (logits > true_logits).sum(dim=1)  # 0-indexed rank
            n = max(1, int(ranks.numel()))
            top10 = float((ranks < 10).sum().item()) / n * 100.0
            top100 = float(((ranks >= 10) & (ranks < 100)).sum().item()) / n * 100.0
            top1000 = float(((ranks >= 100) & (ranks < 1000)).sum().item()) / n * 100.0
            gt1000 = float((ranks >= 1000).sum().item()) / n * 100.0

            # Fast-DetectGPT conditional probability curvature (single pass!)
            log_probs = F.log_softmax(logits, dim=-1)
            probs = log_probs.exp()
            expected_ll = (probs * log_probs).sum(dim=-1)
            mean_entropy = float((-expected_ll).mean().item())
            var_ll = ((probs * (log_probs - expected_ll.unsqueeze(-1)) ** 2).sum(dim=-1)).clamp(min=1e-6)
            obs_ll = log_probs.gather(1, targets.unsqueeze(1)).squeeze(1)
            denom = math.sqrt(float(var_ll.sum().item()))
            curvature = float((obs_ll - expected_ll).sum().item()) / denom if denom > 0 else 0.0

            # Word/subword-level predictability spans for GLTR heatmap & highlighted export
            ranks_cpu = ranks.detach().cpu().tolist()
            targets_cpu = targets.detach().cpu().tolist()
            obs_ll_cpu = obs_ll.detach().cpu().tolist()
            max_tokens = min(len(targets_cpu), 650)
            token_highlights: List[Dict[str, Any]] = []
            # Include first token as unranked anchor
            first_tok = self.tokenizer.decode([int(input_ids[0, 0].item())])
            token_highlights.append({"t": first_tok, "b": -1})
            for idx in range(max_tokens):
                tok_text = self.tokenizer.decode([int(targets_cpu[idx])])
                rk = int(ranks_cpu[idx])
                bucket = 0 if rk < 10 else (1 if rk < 100 else (2 if rk < 1000 else 3))
                token_highlights.append({
                    "t": tok_text,
                    "b": bucket,
                    "r": rk + 1,
                    "lp": round(float(obs_ll_cpu[idx]), 2),
                })

        ppl = math.exp(min(loss, 20.0))
        return {
            "perplexity": round(ppl, 2),
            "curvature": round(curvature, 3),
            "meanEntropy": round(mean_entropy, 2),
            "top10": round(top10, 1),
            "top100": round(top100, 1),
            "top1000": round(top1000, 1),
            "gt1000": round(gt1000, 1),
            "tokenCount": n,
            "tokenHighlights": token_highlights,
        }

    @modal.method()
    def analyze(self, text: str) -> Dict[str, Any]:
        import math
        import numpy as np
        import torch

        qualifying_text, q_words, ex_words = _extract_qualifying_prose(text)
        sentences = _split_sentences(qualifying_text)[:80]
        doc_metrics = self._compute_text_metrics(qualifying_text[:4500])

        sentence_ppls: List[float] = []
        sentence_details: List[Dict[str, Any]] = []
        for s in sentences:
            if len(s.split()) < 6:
                continue
            enc = self.tokenizer(s, return_tensors="pt", truncation=True, max_length=256)
            ids = enc["input_ids"].to(self.device)
            if ids.size(1) < 4:
                continue
            with torch.no_grad():
                loss = float(self.model(input_ids=ids, labels=ids).loss.item())
            sppl = round(math.exp(min(loss, 20.0)), 2)
            sentence_ppls.append(sppl)
            sentence_details.append({"text": s, "perplexity": sppl})

        if sentence_ppls:
            arr = np.array(sentence_ppls, dtype=np.float64)
            mean_ppl = float(np.mean(arr))
            std_ppl = float(np.std(arr))
            min_ppl = float(np.min(arr))
            max_ppl = float(np.max(arr))
            burstiness_cv = float(std_ppl / mean_ppl) if mean_ppl > 0 else 0.0
        else:
            mean_ppl = doc_metrics["perplexity"]
            std_ppl = 0.0
            min_ppl = doc_metrics["perplexity"]
            max_ppl = doc_metrics["perplexity"]
            burstiness_cv = 0.0

        # Lexical entropy over word lengths
        word_lengths = [len(w) for w in re.findall(r"[A-Za-z]+", qualifying_text)]
        if word_lengths:
            _, counts = np.unique(word_lengths, return_counts=True)
            probs = counts / counts.sum()
            length_entropy = float(-np.sum(probs * np.log2(probs + 1e-12)))
        else:
            length_entropy = 0.0

        return {
            "qualifyingWords": q_words,
            "excludedWords": ex_words,
            "documentPerplexity": doc_metrics["perplexity"],
            "curvatureScore": doc_metrics["curvature"],
            "meanEntropy": doc_metrics["meanEntropy"],
            "meanSentencePerplexity": round(mean_ppl, 2),
            "perplexityBurstinessStd": round(std_ppl, 2),
            "perplexityBurstinessCV": round(burstiness_cv, 2),
            "minSentencePerplexity": round(min_ppl, 2),
            "maxSentencePerplexity": round(max_ppl, 2),
            "wordLengthEntropy": round(length_entropy, 2),
            "tokenRankBuckets": {
                "top10": doc_metrics["top10"],
                "top100": doc_metrics["top100"],
                "top1000": doc_metrics["top1000"],
                "surprisingGt1000": doc_metrics["gt1000"],
                "tokensAnalyzed": doc_metrics["tokenCount"],
            },
            "tokenHighlights": doc_metrics["tokenHighlights"],
            "sentenceScores": sentence_details,
            "mostPredictableSentences": sorted(sentence_details, key=lambda x: x["perplexity"])[:6],
        }


@app.function(
    image=gateway_image,
    secrets=[modal.Secret.from_name("humanize-workspace-secrets")],
    timeout=240,
)
@modal.asgi_app()
def fastapi_app():
    import httpx
    from fastapi import FastAPI, Header, HTTPException
    from pydantic import BaseModel

    web = FastAPI(title="Humanize Workspace Modal API")

    def verify_bearer(authorization: Optional[str]) -> None:
        expected = os.environ.get("PROXY_TOKEN", "").strip()
        if not expected:
            # Fail closed: never allow unauthenticated access if secret is missing
            raise HTTPException(status_code=503, detail="Gateway authentication is not configured")
        if not authorization or authorization.strip() != f"Bearer {expected}":
            raise HTTPException(status_code=401, detail="Unauthorized Modal gateway request")

    @web.get("/health")
    async def health() -> Dict[str, Any]:
        return {
            "ok": True,
            "app": APP_NAME,
            "groq_configured": bool(os.environ.get("GROQ_API_KEY", "").strip()),
            "detectors": [DESKLIB_MODEL_ID, RADAR_MODEL_ID],
            "forensics": True,
            "pipeline": "dual-stage + neural-perplexity-gltr + sliding-window",
        }

    @web.get("/v1/models")
    async def list_models(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
        verify_bearer(authorization)
        groq_key = os.environ.get("GROQ_API_KEY", "").strip()
        if not groq_key:
            raise HTTPException(status_code=503, detail="GROQ_API_KEY not configured")
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                "https://api.groq.com/openai/v1/models",
                headers={"Authorization": f"Bearer {groq_key}"},
            )
        if resp.status_code >= 400:
            raise HTTPException(status_code=resp.status_code, detail=resp.text[:300])
        return resp.json()

    @web.post("/v1/chat/completions")
    async def chat_completions(
        payload: Dict[str, Any],
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        verify_bearer(authorization)
        groq_key = os.environ.get("GROQ_API_KEY", "").strip()
        if not groq_key:
            raise HTTPException(status_code=503, detail="GROQ_API_KEY not configured")
        body = dict(payload)
        body.setdefault("model", "openai/gpt-oss-120b")
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {groq_key}",
                    "Content-Type": "application/json",
                },
                json=body,
            )
        if resp.status_code >= 400:
            raise HTTPException(status_code=resp.status_code, detail=resp.text[:500])
        return resp.json()

    class DetectRequest(BaseModel):
        text: str

    @web.post("/detect")
    async def detect(
        req: DetectRequest,
        authorization: Optional[str] = Header(default=None),
    ) -> Dict[str, Any]:
        """Runs BOTH independent GPU detectors in parallel (AIW + AIR style)."""
        verify_bearer(authorization)
        if not req.text or not req.text.strip():
            raise HTTPException(status_code=400, detail="Empty text")

        desklib = DesklibDetector()
        radar = RadarDetector()
        forensics_engine = ForensicsEngine()

        primary_res, radar_res, forensics_res = await asyncio.gather(
            asyncio.wait_for(desklib.score_text.remote.aio(req.text), timeout=110.0),
            asyncio.wait_for(radar.score_text.remote.aio(req.text), timeout=110.0),
            asyncio.wait_for(forensics_engine.analyze.remote.aio(req.text), timeout=110.0),
            return_exceptions=True,
        )

        detectors: List[Dict[str, Any]] = []
        if isinstance(primary_res, dict):
            detectors.append(primary_res)
        else:
            detectors.append({
                "provider": "primary",
                "name": "Primary AI Detector",
                "status": "error",
                "message": "Primary classifier temporarily unavailable.",
            })
        if isinstance(radar_res, dict):
            detectors.append(radar_res)
        else:
            detectors.append({
                "provider": "paraphrase",
                "name": "Paraphrase-Resilience Detector",
                "status": "error",
                "message": "Paraphrase-resilience classifier temporarily unavailable.",
            })

        best = primary_res if isinstance(primary_res, dict) else (radar_res if isinstance(radar_res, dict) else None)
        if best is None:
            raise HTTPException(status_code=503, detail="Both GPU detectors failed.")

        return {
            **best,
            "detectors": detectors,
            "forensics": forensics_res if isinstance(forensics_res, dict) else None,
        }

    return web
