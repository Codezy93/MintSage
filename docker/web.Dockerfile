FROM node:26-bookworm-slim
WORKDIR /opt/mintsage
COPY app/package*.json ./
RUN npm ci
COPY app/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build -- --webpack
COPY docker/entrypoint.sh /usr/local/bin/mintsage-entrypoint
ENTRYPOINT ["/bin/sh", "/usr/local/bin/mintsage-entrypoint"]
CMD ["node", "node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
