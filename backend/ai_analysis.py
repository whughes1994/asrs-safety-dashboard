"""
Server-side Claude API integration.
Keeps the Anthropic API key out of the browser.
"""

import os
import httpx
from typing import Optional

ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages"
MODEL = "claude-sonnet-4-6"
MAX_TOKENS = 1500


def _build_dataset_context(reports: list[dict], airport_code: Optional[str]) -> str:
    label = airport_code.upper() if airport_code else "all airports"
    summaries = "\n".join(
        f"ACN:{r.get('ACN','?')} [{r.get('Date','?')}] "
        f"Phase:{r.get('Flight Phase','?')} "
        f"Anomaly:{str(r.get('Anomaly',''))[:80]} "
        f"HF:{str(r.get('Human Factors',''))[:60]} "
        f"Problem:{r.get('Primary Problem','?')} "
        f"Synopsis:{str(r.get('Synopsis',''))[:160]}"
        for r in reports[:300]  # cap context size
    )
    return (
        f"You are analyzing a NASA ASRS (Aviation Safety Reporting System) dataset "
        f"from {label}, covering {len(reports)} reports. "
        f"Structured report summaries:\n\n{summaries}\n\n"
        "Respond as a professional aviation safety analyst. "
        "Be specific, cite ACN numbers where relevant, and make actionable recommendations."
    )


async def analyze(
    reports: list[dict],
    user_prompt: str,
    airport_code: Optional[str] = None,
) -> str:
    api_key = os.environ.get("ANTHROPIC_API_KEY", "")
    if not api_key:
        raise ValueError("ANTHROPIC_API_KEY not set")

    system_prompt = _build_dataset_context(reports, airport_code)

    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(
            ANTHROPIC_API_URL,
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": MODEL,
                "max_tokens": MAX_TOKENS,
                "system": system_prompt,
                "messages": [{"role": "user", "content": user_prompt}],
            },
        )
        response.raise_for_status()
        data = response.json()
        return "".join(
            block.get("text", "") for block in data.get("content", [])
        )


async def generate_brief(
    reports: list[dict],
    airport_code: Optional[str] = None,
) -> str:
    prompt = (
        "Generate a concise executive safety brief for this dataset. "
        "Include: top 3 risk areas, most common human factors, notable trends, "
        "and 3 specific actionable recommendations. Keep it under 400 words."
    )
    return await analyze(reports, prompt, airport_code)
