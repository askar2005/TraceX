from functools import lru_cache
import json
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "TraceX AML Investigation Platform"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    DEMO_MODE: bool = False

    DATABASE_URL: str = "postgresql+psycopg://user:password@localhost:5432/tracex"

    JWT_SECRET_KEY: str = "dev-insecure-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    CORS_ORIGINS: str = "https://trace-x-fawn.vercel.app,http://localhost:5173,http://127.0.0.1:5173"

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    MAX_UPLOAD_SIZE_MB: int = 25

    @property
    def cors_origins_list(self) -> List[str]:
        baseline = [
            "https://trace-x-fawn.vercel.app",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
        raw = (self.CORS_ORIGINS or "").strip()
        env_origins: List[str] = []
        if raw.startswith("["):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    env_origins = [str(o).strip().rstrip("/") for o in parsed if str(o).strip()]
            except json.JSONDecodeError:
                pass
        if not env_origins and raw:
            env_origins = [
                o.strip().strip('"').strip("'").rstrip("/")
                for o in raw.split(",")
                if o.strip()
            ]
        merged: List[str] = []
        for origin in [*env_origins, *baseline]:
            if origin and origin != "*" and origin not in merged:
                merged.append(origin)
        return merged

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
