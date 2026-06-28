import httpx
from typing import List
from .config import settings
from .utils import get_logger

logger = get_logger(__name__)

class Embedder:
    def __init__(self):
        self.base_url = settings.OLLAMA_BASE_URL
        self.model = settings.EMBEDDING_MODEL

    async def generate_embeddings(self, texts: List[str]) -> List[List[float]]:
        url = f"{self.base_url}/api/embed"
        payload = {
            "model": self.model,
            "input": texts
        }
        
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                response = await client.post(url, json=payload)
                response.raise_for_status()
                data = response.json()
                return data.get("embeddings", [])
        except Exception as e:
            logger.error(f"Embedding generation failed: {str(e)}")
            raise

    async def embed_query(self, query: str) -> List[float]:
        embeddings = await self.generate_embeddings([query])
        if embeddings:
            return embeddings[0]
        return []
