FROM node:22-alpine

WORKDIR /app

COPY server.mjs newminer.js LICENSE ./
COPY lib/ ./lib/
COPY public/ ./public/

ENV PORT=8080 \
    HOST=0.0.0.0 \
    SITE_TITLE="Archive Index" \
    SITE_SUBTITLE="Streaming indexed records..." \
    HEALTHCHECK_PATH="/healthz" \
    TRUST_PROXY="true" \
    CSP_ENABLED="false" \
    LOG_REQUESTS="false" \
    ROBOTS_POLICY="trap" \
    SERVER_TARPIT="true" \
    SERVER_STREAM_TIMEOUT_SEC="300" \
    SERVER_MAX_CONCURRENT_STREAMS="200" \
    SERVER_DRIP_MODE="word" \
    BAIT_PAYLOADS_ENABLED="true" \
    CONFUSE_STATUS_CODES="false" \
    STRIKE_THRESHOLD="4" \
    STRIKE_WINDOW_SEC="60" \
    WORD_INTERVAL_MS="250" \
    WORDS_PER_TICK="1" \
    MAX_WORDS="0" \
    MAX_DOM_PARAGRAPHS="200" \
    INFINITE_SCROLL="true" \
    LINK_FREQUENCY="15" \
    PARAGRAPH_WORDS="45" \
    CUSTOM_CORPUS="" \
    STATS_ENABLED="true" \
    STATS_PATH="" \
    STATS_TOKEN="" \
    STATS_MAX_EVENTS="10000" \
    GEOIP_ENABLED="true" \
    DATA_DIR="" \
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

RUN mkdir -p /data && chown node:node /data

USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+(process.env.HEALTHCHECK_PATH||'/healthz')).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.mjs"]
