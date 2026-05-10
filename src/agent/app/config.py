import json
import logging
import os
from datetime import datetime
from logging.handlers import TimedRotatingFileHandler

import pytz
from pydantic_settings import BaseSettings

os.makedirs("logs", exist_ok=True)
logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    ENV: str = "DEV"

    API_KEY: str

    MILVUS_URI: str
    MILVUS_TOKEN: str

    OPENAI_API_KEY: str
    ANTHROPIC_API_KEY: str
    XAI_API_KEY: str
    GOOGLE_API_KEY: str = ""
    OPENROUTER_API_KEY: str
    X_API_BEARER_TOKEN: str = ""
    X_API_BASE_URL: str = "https://api.x.com/2"
    X_POSTS_MAX_RESULTS: int = 10
    X_CACHE_BACKEND: str = "s3_vectors"
    X_CACHE_TTL_SECONDS: int = 86400
    X_CACHE_VECTOR_DIM: int = 256
    X_CACHE_COLLECTION_NAME: str = "x_persona_cache"

    IMAGE_SERVER_URL: str

    # AI Lab
    ENABLE_UNSAFE_FUNCTION_RUNNER: bool = False
    AI_LAB_FUNCTION_DB_PATH: str = "data/ai_lab_functions.sqlite3"
    AI_LAB_FUNCTION_OUTPUT_LIMIT: int = 12000
    AI_LAB_MODEL: str = "gpt-5.4-mini"
    AI_LAB_OPENROUTER_MODEL: str = "google/gemini-2.5-flash-lite"

    # ACP Handler Marketplace PoC
    ACP_HANDLER_MODEL: str = "gpt-5.4-mini"
    ACP_HANDLER_ARTIFACT_DIR: str = "data/acp_handler_artifacts"
    ACP_HANDLER_OUTPUT_LIMIT: int = 12000
    ACP_HANDLER_DEFAULT_TIMEOUT_MS: int = 120000
    ACP_IMAGE_JOB_TIMEOUT_SECONDS: float = 300.0
    ACP_MUSIC_SERVER_URL: str = "http://127.0.0.1:8001"
    ACP_MUSIC_API_KEY: str = ""
    ACP_MUSIC_JOB_TIMEOUT_SECONDS: float = 600.0
    ACP_MUSIC_POLL_INTERVAL_SECONDS: float = 2.0
    ACP_UPLOAD_RESULTS_TO_S3: bool = True
    ACP_RESULT_S3_BUCKET: str = ""
    ACP_RESULT_S3_PUBLIC_BASE_URL: str = ""
    ACP_RESULT_S3_PREFIX: str = "acp/results"

    # AWS
    AWS_REGION: str = "ap-southeast-1"
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_SESSION_TOKEN: str = ""
    SQS_QUEUE_URL: str = ""  # Standard Queue
    SQS_VISIBILITY_TIMEOUT: int = 180
    SQS_WAIT_TIME: int = 20  # Long Polling
    SQS_MAX_NUMBER_OF_MESSAGES: int = 1  # 한번에 가져올 메시지 수
    USER_SERVER_CALLBACK_URL: str = ""  # todo::User Server
    COIN_PROFILE_IMAGE_BUCKET: str = ""
    S3_PUBLIC_BASE_URL: str = ""
    S3_VECTOR_BUCKET_NAME: str = ""
    S3_VECTOR_INDEX_NAME: str = "x-persona-cache"
    S3_VECTOR_ENDPOINT: str = ""
    S3_VECTOR_AUTO_CREATE: bool = True

    # LangSmith
    LANGSMITH_TRACING: bool = True
    LANGSMITH_ENDPOINT: str = "https://api.smith.langchain.com"
    LANGSMITH_API_KEY: str
    LANGSMITH_PROJECT: str = "idolly-agent"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"

    def print_config(self):
        logger.info("[ENV] Current configuration:")
        logger.info(f"ENV: {self.ENV}")
        logger.info(f"MILVUS_URI: {self.MILVUS_URI}")
        logger.info(f"OPENAI_API_KEY: {self.OPENAI_API_KEY[:10]}...")
        logger.info(f"ANTHROPIC_API_KEY: {self.ANTHROPIC_API_KEY[:10]}...")
        logger.info(f"XAI_API_KEY: {self.XAI_API_KEY[:10] if self.XAI_API_KEY else 'Not set'}...")
        logger.info(f"IMAGE_SERVER_URL: {self.IMAGE_SERVER_URL}")
        logger.info(f"ENABLE_UNSAFE_FUNCTION_RUNNER: {self.ENABLE_UNSAFE_FUNCTION_RUNNER}")
        logger.info(f"AI_LAB_FUNCTION_DB_PATH: {self.AI_LAB_FUNCTION_DB_PATH}")
        logger.info(f"ACP_HANDLER_ARTIFACT_DIR: {self.ACP_HANDLER_ARTIFACT_DIR}")
        logger.info(f"ACP_MUSIC_SERVER_URL: {self.ACP_MUSIC_SERVER_URL}")
        logger.info(f"SQS_QUEUE_URL: {self.SQS_QUEUE_URL}")
        logger.info(f"X_CACHE_BACKEND: {self.X_CACHE_BACKEND}")
        logger.info("-" * 40)


settings = Settings()

# 디버깅
if settings.ENV == "DEV":
    settings.print_config()


class EmbeddingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # 1. 파라미터화된 로깅인 경우 args가 튜플 형태로 들어옴
        if isinstance(record.args, tuple):
            # args 튜플 내 entities 딕셔너리 찾기
            new_args = []
            for arg in record.args:
                if isinstance(arg, dict):
                    # embedding 필드 제거
                    arg = {k: v for k, v in arg.items() if not k.endswith('embedding')}
                new_args.append(arg)
            record.args = tuple(new_args)

        # 2. 딕셔너리 처리 유지
        elif isinstance(record.args, dict):
            filtered_args = {k: v for k, v in record.args.items() if not k.endswith('embedding')}
            record.args = filtered_args

        # 3. 문자열 처리 (이중 방어)
        if hasattr(record, 'msg') and isinstance(record.msg, str):
            try:
                msg_dict = json.loads(record.msg)
                if isinstance(msg_dict, dict):
                    filtered_dict = {k: v for k, v in msg_dict.items() if not k.endswith('embedding')}
                    record.msg = json.dumps(filtered_dict)
            except json.JSONDecodeError:
                pass

        return True


class HealthCheckAccessFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if record.name != "uvicorn.access":
            return True

        # uvicorn access args: (client_addr, method, path, http_version, status_code)
        if isinstance(record.args, tuple) and len(record.args) >= 3:
            path = record.args[2]
            if isinstance(path, str) and path.split("?", 1)[0] == "/health":
                return False

        return '/health HTTP/' not in record.getMessage()


def setup_logging():
    kst = pytz.timezone('Asia/Seoul')

    class KSTFormatter(logging.Formatter):
        def formatTime(self, record, datefmt=None):
            dt = datetime.fromtimestamp(record.created, kst)
            if datefmt:
                return dt.strftime(datefmt)
            return dt.isoformat()

    formatter = KSTFormatter(
        '[%(asctime)s] %(levelname)s [%(name)s:%(lineno)d] %(message)s',
        datefmt='%Y-%m-%d %H:%M:%S %Z'
    )

    # 매일 자정에 로그 파일 분할
    log_file = 'logs/app.log'
    file_handler = TimedRotatingFileHandler(
        filename=log_file,
        when='midnight',
        interval=1,
        backupCount=30,
        encoding='utf-8'
    )
    file_handler.setFormatter(formatter)

    # 콘솔 핸들러 설정
    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)

    # 임베딩 필터 설정
    embedding_filter = EmbeddingFilter()
    file_handler.addFilter(embedding_filter)
    console_handler.addFilter(embedding_filter)

    # Health check access 로그 필터링
    health_access_filter = HealthCheckAccessFilter()
    file_handler.addFilter(health_access_filter)
    console_handler.addFilter(health_access_filter)

    # 루트 로거 설정
    root_logger = logging.getLogger()
    root_logger.setLevel(logging.INFO)
    root_logger.addHandler(file_handler)
    root_logger.addHandler(console_handler)

    # FastAPI 로거 설정
    for logger_name in ['uvicorn', 'uvicorn.access']:
        logger = logging.getLogger(logger_name)
        logger.handlers = []
        logger.addHandler(file_handler)
        logger.addHandler(console_handler)
