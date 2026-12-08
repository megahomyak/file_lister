FROM denoland/deno:bin-2.9.8

WORKDIR /app

COPY server.mjs .
RUN deno cache server.mjs

COPY files.txt root_name.txt ./

EXPOSE 8000

USER deno

CMD ["run", "--cached-only", "--allow-all", "server.mjs"]
