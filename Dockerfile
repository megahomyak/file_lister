FROM denoland/deno:bin-2.9.8

WORKDIR /app/state

COPY server.mjs /app/server.mjs
RUN deno cache server.mjs

EXPOSE 8000

USER deno

CMD ["run", "--cached-only", "--allow-all", "/app/server.mjs"]
