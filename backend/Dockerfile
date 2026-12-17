# Blotto Arena API. Build with backend/ as the context (Railway/Fly.io service root):
#   docker build -t blotto-api backend/
#   docker run -p 8000:8000 -v blotto-data:/data blotto-api
# Python 3.12 matches CI, which installs these exact pinned requirements.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    # Mount a persistent volume at /data; the directory is created on first start if missing.
    BLOTTO_DB_PATH=/data/blotto.db \
    # Railway and Fly.io each put exactly one proxy in front of the app, which appends the
    # real client IP to X-Forwarded-For. The rate limiter reads that entry (see api/rate_limit.py).
    BLOTTO_TRUSTED_PROXIES=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

# One worker on purpose: the rate limiter is in-process memory and SQLite has a single writer.
# No --proxy-headers / --forwarded-allow-ips='*': with '*' uvicorn takes the LEFTMOST
# X-Forwarded-For entry as the client, which the client controls, so rate limits could be
# dodged with a forged header. BLOTTO_TRUSTED_PROXIES above handles proxies safely.
CMD ["sh", "-c", "uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
