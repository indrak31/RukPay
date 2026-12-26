# Build from repository root so FastAPI can serve simulator/, assets/, and fonts/
#   docker build -f backend/Dockerfile -t rukpay .
#   docker run -p 8000:8000 -e SARVAM_API_KEY=your_key rukpay

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

WORKDIR /app

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

COPY backend/ /app/backend/
COPY simulator/ /app/simulator/
COPY assets/ /app/assets/
COPY extension/branding/ /app/extension/branding/
COPY extension/fonts/ /app/extension/fonts/
COPY extension/stores/ /app/extension/stores/

WORKDIR /app/backend

EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
