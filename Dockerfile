# Deno is pinned in .dvmrc, which CI and `deno task check:versions` read.
ARG DENO_VERSION=2.9.8

FROM denoland/deno:${DENO_VERSION} AS build

WORKDIR /app

COPY .npmrc deno.json deno.lock package.json ./
RUN deno install --frozen-lockfile

COPY . .
ARG PUBLIC_DEMO=0
ENV PUBLIC_DEMO=${PUBLIC_DEMO}
RUN deno task build

FROM denoland/deno:${DENO_VERSION}

WORKDIR /app

COPY --from=build /app/deno.json /app/deno.lock /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
# Committed migrations: applied at startup by the init server hook.
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/.deno-deploy ./.deno-deploy

USER deno

EXPOSE 8000

CMD ["run", "-A", ".deno-deploy/server.ts"]
