import httpx
import json
from typing import AsyncGenerator
from .config import settings
from .utils import get_logger

logger = get_logger(__name__)

class OllamaClient:
    def __init__(self):
        self.base_url = settings.OLLAMA_BASE_URL
        self.model = settings.LLM_MODEL

    async def generate_stream(self, prompt: str) -> AsyncGenerator[str, None]:
        url = f"{self.base_url}/api/generate"
        payload = {
            "model": self.model,
            "prompt": prompt,
            "stream": True,
            "options": {
                "temperature": settings.TEMPERATURE,
                "num_predict": settings.MAX_TOKENS
            }
        }
        
        try:
            async with httpx.AsyncClient(timeout=300.0) as client:
                async with client.stream("POST", url, json=payload) as response:
                    response.raise_for_status()
                    async for chunk in response.aiter_lines():
                        if chunk:
                            data = json.loads(chunk)
                            if "response" in data:
                                yield data["response"]
        except Exception as e:
            logger.error(f"Error communicating with Ollama: {type(e).__name__} - {str(e)}")
            yield f"\n[Error communicating with AI provider: {type(e).__name__} - {str(e)}]"
