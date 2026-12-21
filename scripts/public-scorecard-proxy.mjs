import { createServer, request } from 'node:http';

const publicScorecard = /^\/public\/matches\/[A-Za-z0-9_-]{24}(?:\/data)?$/;
const port = Number(process.env.SCORECARD_PROXY_PORT ?? 3012);
const backendPort = Number(process.env.KIRKIT_BACKEND_PORT ?? 3000);

createServer((incoming, outgoing) => {
  const path = (incoming.url ?? '').split('?')[0];
  if (!['GET', 'HEAD'].includes(incoming.method) || !publicScorecard.test(path)) {
    outgoing.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    outgoing.end('Not found');
    return;
  }

  const etag = incoming.headers['if-none-match'];
  const upstream = request({
    hostname: '127.0.0.1',
    port: backendPort,
    path,
    method: incoming.method,
    headers: etag ? { 'If-None-Match': etag } : {},
    timeout: 20_000,
  }, response => {
    outgoing.writeHead(response.statusCode ?? 502, response.headers);
    response.pipe(outgoing);
  });
  upstream.once('timeout', () => upstream.destroy());
  upstream.once('error', () => {
    if (!outgoing.headersSent) outgoing.writeHead(503, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    outgoing.end('Scorecard temporarily unavailable.');
  });
  outgoing.once('close', () => upstream.destroy());
  upstream.end();
}).listen(port, '127.0.0.1', () => console.log(`Public scorecard proxy listening on port ${port}.`));
