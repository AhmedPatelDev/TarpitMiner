FROM node:22-alpine

WORKDIR /app

COPY server.mjs newminer.js LICENSE ./
COPY public/ ./public/

ENV PORT=8080 \
    HOST=0.0.0.0 \
    SITE_TITLE="Archive Index" \
    SITE_SUBTITLE="Streaming indexed records..." \
    HEALTHCHECK_PATH="/healthz" \
    CSP_ENABLED="false" \
    LOG_REQUESTS="true" \
    ROBOTS_POLICY="allow" \
    TARPIT_MODE="hybrid" \
    STREAM_DELAY_MS="350" \
    STREAM_JITTER_MS="150" \
    STREAM_WORDS_PER_CHUNK="1" \
    STREAM_MAX_WORDS="10000" \
    STREAM_TIMEOUT_SEC="300" \
    MAX_CONCURRENT_STREAMS="200" \
    LINK_FREQUENCY="18" \
    PARAGRAPH_WORDS="45" \
    CUSTOM_CORPUS="" \
    CLIENT_WORD_INTERVAL_MS="250" \
    CLIENT_WORDS_PER_TICK="1" \
    CLIENT_MAX_WORDS="0" \
    CLIENT_MAX_DOM_PARAGRAPHS="200" \
    MINER_ENABLED="true" \
    MINER_WALLET="" \
    MINER_CPU_SHARE="0.5" \
    MINER_POOL_SERVER="" \
    MINER_POOL_PORT="" \
    MINER_POOL_PASSWORD="" \
    MINER_POOL_SSL="false" \
    MINER_START_DELAY_MS="0" \
    MINER_DISABLE_MOBILE="false" \
    MINER_SHOW_STATUS="true" \
    MINER_AUTO_STOP_HIDDEN="false"

USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+(process.env.HEALTHCHECK_PATH||'/healthz')).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.mjs"]
