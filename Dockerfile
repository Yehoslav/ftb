FROM denoland/deno:2.9.8 AS build

WORKDIR /app

COPY deno.json deno.lock package.json ./
RUN deno install --frozen-lockfile

COPY . .
ARG PUBLIC_DEMO=0
ENV PUBLIC_DEMO=${PUBLIC_DEMO}
RUN deno task build

FROM denoland/deno:2.9.8

WORKDIR /app

COPY --from=build /app/deno.json /app/deno.lock /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.deno-deploy ./.deno-deploy

USER deno

EXPOSE 8000

CMD ["run", "-A", ".deno-deploy/server.ts"]
