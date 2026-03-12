# Etapa 1: Build
FROM node:20-slim AS builder

WORKDIR /app

# Instala dependências de build (opcional, dependendo de módulos nativos)
RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Copia arquivos de dependências
COPY package*.json ./
COPY scripts/ ./scripts/

# Instala dependências de forma reproduzível (usa package-lock.json)
RUN npm ci

# Copia o restante do código fonte
COPY . .

# Faz o build do TypeScript
RUN npm run build

# Etapa 2: Runtime (imagem final mais leve)
FROM node:20-slim AS runner

# Instala dependências do Chromium para o whatsapp-web.js
RUN apt-get update && apt-get install -y \
    gconf-service \
    libasound2 \
    libatk1.0-0 \
    libc6 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libexpat1 \
    libfontconfig1 \
    libgcc1 \
    libgconf-2-4 \
    libgdk-pixbuf2.0-0 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libstdc++6 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxcursor1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrandr2 \
    libxrender1 \
    libxss1 \
    libxtst6 \
    ca-certificates \
    fonts-liberation \
    libnss3 \
    lsb-release \
    xdg-utils \
    wget \
    chromium \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Garante /usr/local/bin/node para o Qwen CLI (@qwen-code/sdk usa esse path)
RUN N="$(command -v node)" && ([ "$N" = "/usr/local/bin/node" ] || ln -sf "$N" /usr/local/bin/node) && /usr/local/bin/node -v

# Define que o puppeteer deve usar o Chromium instalado pelo apt
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

# Defaults para rodar na imagem (quem usar só docker run não precisa de compose)
ENV HOME=/app
# Ollama no host: em Docker localhost não alcança o host; default para RAG/embedding
ENV EMBEDDING_OLLAMA_BASE_URL=http://host.docker.internal:11434

# Copia apenas o necessário da etapa de build
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/scripts ./scripts

# Instala apenas dependências de produção (postinstall aplica patch no @qwen-code/sdk)
RUN npm ci --omit=dev

# Cria diretórios para volumes persistentes (incl. .qwen para config/credenciais do Qwen)
# node:20-slim já pode ter UID 1000 em uso; cria appuser sem forçar UID
RUN mkdir -p data .wwebjs_auth .wwebjs_cache .qwen \
    && adduser --disabled-password --gecos '' appuser \
    && chown -R appuser:appuser /app

USER appuser

# Comando para iniciar a aplicação
CMD ["node", "dist/main.js"]
