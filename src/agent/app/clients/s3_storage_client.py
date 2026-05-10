import base64
import mimetypes
from urllib.parse import urlparse

import aioboto3
import httpx

from app.config import settings


def _build_public_url(bucket_name: str, key: str, public_base_url: str = "") -> str:
    base_url = public_base_url or settings.S3_PUBLIC_BASE_URL
    if base_url:
        return f"{base_url.rstrip('/')}/{key}"
    return f"https://{bucket_name}.s3.{settings.AWS_REGION}.amazonaws.com/{key}"


class S3StorageClient:
    def __init__(
        self,
        *,
        bucket_name: str | None = None,
        public_base_url: str | None = None,
        config_name: str = "COIN_PROFILE_IMAGE_BUCKET",
    ):
        self._session = aioboto3.Session()
        self._bucket_name = bucket_name
        self._public_base_url = public_base_url or ""
        self._config_name = config_name

    @property
    def bucket_name(self) -> str:
        return self._bucket_name or settings.COIN_PROFILE_IMAGE_BUCKET

    def is_configured(self) -> bool:
        return bool(self.bucket_name and settings.AWS_ACCESS_KEY_ID and settings.AWS_SECRET_ACCESS_KEY)

    async def upload_bytes(self, key: str, body: bytes, content_type: str) -> str:
        if not self.is_configured():
            raise RuntimeError(f"{self._config_name} is not configured")

        async with self._session.client(
            "s3",
            region_name=settings.AWS_REGION,
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
            aws_session_token=settings.AWS_SESSION_TOKEN or None,
        ) as client:
            await client.put_object(
                Bucket=self.bucket_name,
                Key=key,
                Body=body,
                ContentType=content_type,
            )

        return _build_public_url(self.bucket_name, key, self._public_base_url)

    async def upload_from_url(
        self,
        source_url: str,
        key: str,
        headers: dict[str, str] | None = None,
    ) -> str:
        async with httpx.AsyncClient(timeout=30.0, headers=headers) as client:
            response = await client.get(source_url)
            response.raise_for_status()

        path = urlparse(source_url).path.lower()
        content_type = response.headers.get("content-type", "").split(";")[0].strip()
        if not content_type or content_type == "application/octet-stream":
            content_type = mimetypes.guess_type(path)[0] or "application/octet-stream"
        return await self.upload_bytes(key=key, body=response.content, content_type=content_type)

    async def upload_base64(self, base64_payload: str, key: str, content_type: str = "application/octet-stream") -> str:
        image_bytes = base64.b64decode(base64_payload)
        return await self.upload_bytes(key=key, body=image_bytes, content_type=content_type)

    async def upload_base64_jpeg(self, base64_payload: str, key: str) -> str:
        return await self.upload_base64(base64_payload, key, content_type="image/jpeg")


_s3_storage_client: S3StorageClient | None = None


def get_s3_storage_client() -> S3StorageClient:
    global _s3_storage_client
    if _s3_storage_client is None:
        _s3_storage_client = S3StorageClient()
    return _s3_storage_client


_s3_result_storage_client: S3StorageClient | None = None


def get_s3_result_storage_client() -> S3StorageClient:
    global _s3_result_storage_client
    if _s3_result_storage_client is None:
        bucket_name = settings.ACP_RESULT_S3_BUCKET or settings.COIN_PROFILE_IMAGE_BUCKET
        public_base_url = settings.ACP_RESULT_S3_PUBLIC_BASE_URL or settings.S3_PUBLIC_BASE_URL
        config_name = "ACP_RESULT_S3_BUCKET or COIN_PROFILE_IMAGE_BUCKET"
        _s3_result_storage_client = S3StorageClient(
            bucket_name=bucket_name,
            public_base_url=public_base_url,
            config_name=config_name,
        )
    return _s3_result_storage_client
