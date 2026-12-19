FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps ./apps
COPY packages ./packages
COPY open ./open
COPY scripts ./scripts
COPY spec ./spec
COPY gatepass-verify ./gatepass-verify
COPY deploy ./deploy

RUN npm ci

ENV NODE_ENV=production
