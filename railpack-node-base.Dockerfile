FROM brimble_task-api:latest

RUN rm -rf /app \
    && mkdir -p /app

WORKDIR /app
