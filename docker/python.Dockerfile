FROM python:3.14-slim
WORKDIR /opt/mintsage
COPY forecasting/requirements.txt /tmp/
COPY agent_service/requirements.txt /tmp/agent-requirements.txt
RUN pip install --no-cache-dir -r /tmp/agent-requirements.txt -r /tmp/requirements.txt
COPY agent_service agent_service
COPY forecasting forecasting
COPY database database
COPY deploy deploy
COPY evaluation evaluation
COPY docker/entrypoint.sh /usr/local/bin/mintsage-entrypoint
ENTRYPOINT ["/bin/sh", "/usr/local/bin/mintsage-entrypoint"]
