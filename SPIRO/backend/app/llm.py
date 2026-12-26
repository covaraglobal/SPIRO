"""Gemini or Groq over plain HTTPS. Returns None when no key or the call fails."""
import logging

import requests

from . import config

log = logging.getLogger("spiro")


def provider():
    if config.env("GEMINI_API_KEY"):
        return "gemini"
    if config.env("GROQ_API_KEY"):
        return "groq"
    return None


def generate(system, prompt):
    name = provider()
    try:
        if name == "gemini":
            model = config.env("GEMINI_MODEL", "gemini-3.6-flash")
            res = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": config.env("GEMINI_API_KEY")},
                json={"systemInstruction": {"parts": [{"text": system}]},
                      "contents": [{"role": "user", "parts": [{"text": prompt}]}]},
                timeout=45)
            res.raise_for_status()
            parts = res.json()["candidates"][0]["content"]["parts"]
            return "".join(p.get("text", "") for p in parts).strip() or None
        if name == "groq":
            res = requests.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {config.env('GROQ_API_KEY')}"},
                json={"model": config.env("GROQ_MODEL", "openai/gpt-oss-120b"),
                      "messages": [{"role": "system", "content": system},
                                   {"role": "user", "content": prompt}]},
                timeout=45)
            res.raise_for_status()
            return res.json()["choices"][0]["message"]["content"].strip() or None
    except (requests.RequestException, KeyError, IndexError, ValueError) as exc:
        log.warning("LLM call failed: %s", type(exc).__name__)
    return None
