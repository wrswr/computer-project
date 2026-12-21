FROM node:24-bookworm-slim

WORKDIR /workspace
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
ENV PNPM_STORE_DIR=/pnpm/store

RUN npm install --global pnpm@11.19.0

COPY package.json pnpm-lock.yaml docker-deps-key.sh ./
RUN pnpm install --frozen-lockfile --store-dir /pnpm/store --child-concurrency 1 --network-concurrency 4 --package-import-method copy \
  && sh docker-deps-key.sh > node_modules/.pc-world-deps-key
# Compose bind-mounts the source and initializes dependency volumes from this image.

EXPOSE 5173
CMD ["sh", "docker-dev-init.sh", "pnpm", "dev", "--host", "0.0.0.0"]
