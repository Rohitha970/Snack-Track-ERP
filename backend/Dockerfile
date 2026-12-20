FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

RUN addgroup --system app && adduser --system --ingroup app --home /app app
RUN mkdir -p /var/lib/snacktrack-demo && chown app:app /var/lib/snacktrack-demo
COPY --chown=app:app . .
USER app
EXPOSE 5000

CMD ["gunicorn", "-w", "2", "-b", "0.0.0.0:5000", "run:app"]
