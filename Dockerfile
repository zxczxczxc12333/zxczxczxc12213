FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .
COPY public/fonts/VT323.ttf /usr/share/fonts/truetype/custom/
RUN apt-get update && apt-get install -y fontconfig && fc-cache -f && rm -rf /var/lib/apt/lists/*


# РџРёРєСЃРµР»СЊРЅС‹Р№ С€СЂРёС„С‚ РґР»СЏ PNG-СЂРµРЅРґРµСЂР° (sharp/fontconfig Р±РµСЂС‘С‚ С€СЂРёС„С‚С‹ РёР· СЃРёСЃС‚РµРјС‹)
COPY public/fonts/VT323.ttf /usr/share/fonts/truetype/custom/
RUN apt-get update -qq && apt-get install -y -qq fontconfig && fc-cache -f && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /app/data/ornaments

EXPOSE 3000
CMD ["node", "server.js"]


