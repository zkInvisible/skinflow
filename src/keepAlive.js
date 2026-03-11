import http from "node:http";

export function startKeepAliveServer({ port, getPayload, onListen }) {
  const server = http.createServer((request, response) => {
    if (request.url === "/" || request.url === "") {
      response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      response.end("I'm alive\n");
      return;
    }

    if (request.url === "/health" || request.url === "/summary") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(`${JSON.stringify(getPayload(), null, 2)}\n`);
      return;
    }

    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found\n");
  });

  server.listen(port, "0.0.0.0", onListen);
  return server;
}
