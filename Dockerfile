# Orbit Courier — hosted demo image (Stellar testnet only).
#   docker build -t orbit-courier . && docker run -p 3000:3000 orbit-courier
# No secrets or env vars required; demo accounts are Friendbot-funded
# in-memory on first API call. State resets on restart (by design).
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
ENV PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "src/server.mjs"]
