FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat openssl

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Render can inject NODE_ENV=production and npm ci rejects lockfiles with
# platform-specific optional dev deps; npm install resolves them reliably.
ENV NODE_ENV=development
RUN npm install --no-audit --no-fund --ignore-scripts

FROM base AS builder
WORKDIR /app
# Build-time public URL for metadata / JSON-LD (Render does not inject env into builds).
ARG NEXT_PUBLIC_SITE_URL=https://taskly-p5h4.onrender.com
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npx next build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/package-lock.json ./package-lock.json
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/next-env.d.ts ./next-env.d.ts
COPY --from=builder /app/postcss.config.mjs ./postcss.config.mjs
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src

RUN mkdir -p public/uploads && chown -R nextjs:nodejs public
USER nextjs

EXPOSE 3000
CMD ["/bin/sh", "-c", "node_modules/.bin/prisma migrate deploy && node prisma/seed.mjs && exec node_modules/.bin/tsx server.ts"]
