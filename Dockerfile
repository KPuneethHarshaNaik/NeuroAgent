FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=4
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu "torch>=2.4,<3" && pip install --no-cache-dir -r requirements.txt httpx
COPY backend backend
COPY training training
COPY frontend frontend
COPY models/fbcnet_v1.pt models/fbcnet_v1_calibration.json models/
RUN useradd --create-home app && mkdir -p runtime jobs && chown app:app runtime jobs
USER app
EXPOSE 8015
CMD ["uvicorn","backend.main:app","--host","0.0.0.0","--port","8015","--workers","1"]
