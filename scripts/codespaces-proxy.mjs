// One address for the web client and the API (docs/deploy.md): a Codespaces link serves both, so
// sign-in cookies and origin checks work without CORS. Runs only with .devcontainer/compose.yml.
import { createServer, request } from 'node:http';
import { pathToFileURL } from 'node:url';

const LOCAL_ORIGIN = /^https?:\/\/localhost(:\d+)?$/;

export const upstreamOf = (url) =>
  /^\/(api|socket\.io)([/?]|$)/.test(url)
    ? { host: 'api-gateway', port: 4000 }
    : { host: 'web', port: 3000 };

/** The Codespaces tunnel can send `localhost` as the Origin; the services expect the public one. */
export const publicOrigin = (origin, publicUrl) =>
  publicUrl && LOCAL_ORIGIN.test(origin ?? '') ? publicUrl : origin;

function forward(req) {
  const headers = { ...req.headers };
  if (headers.origin) headers.origin = publicOrigin(headers.origin, process.env.PUBLIC_URL);
  return request({ ...upstreamOf(req.url), method: req.method, path: req.url, headers });
}

const statusHead = ({ statusCode, statusMessage, rawHeaders }) => {
  let head = `HTTP/1.1 ${statusCode} ${statusMessage}\r\n`;
  for (let i = 0; i < rawHeaders.length; i += 2)
    head += `${rawHeaders[i]}: ${rawHeaders[i + 1]}\r\n`;
  return `${head}\r\n`;
};

function serve(port) {
  const server = createServer((req, res) => {
    const upstream = forward(req);
    upstream.on('response', (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  });

  // The conversation socket.
  server.on('upgrade', (req, socket, head) => {
    const upstream = forward(req);
    socket.on('error', () => upstream.destroy());
    upstream.on('error', () => socket.destroy());
    upstream.on('response', (answer) => socket.end(statusHead(answer)));
    upstream.on('upgrade', (answer, remote, remoteHead) => {
      remote.on('error', () => socket.destroy());
      socket.on('close', () => remote.destroy());
      remote.on('close', () => socket.destroy());
      socket.write(statusHead(answer));
      socket.write(remoteHead);
      remote.write(head);
      socket.pipe(remote).pipe(socket);
    });
    upstream.end();
  });

  server.listen(port);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) serve(8080);
