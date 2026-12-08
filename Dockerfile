FROM denoland/deno:distroless-2.9.8

WORKDIR /app/state

COPY server.mjs /app/server.mjs
RUN ["/bin/deno", "cache", "/app/server.mjs"]

CMD ["run", "--cached-only", "--allow-all", "/app/server.mjs"]
