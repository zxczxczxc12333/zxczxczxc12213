FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/app/data
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .
# Установка системных шрифтов для корректного рендера
RUN apt-get update && apt-get install -y fontconfig && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /app/data/ornaments
EXPOSE 3000
CMD ["node", "server.js"]
