import * as http from 'http';

export interface FakeNexusRouteResponse {
  status: number;
  headers?: Record<string, string>;
  body: Buffer | string;
}

export interface FakeNexusServer {
  baseUrl: string;
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders }>;
  setRoutes: (
    handler: (
      reqUrl: string,
      req: http.IncomingMessage,
    ) => FakeNexusRouteResponse | Promise<FakeNexusRouteResponse>,
  ) => void;
  close: () => Promise<void>;
}

export async function startFakeNexusServer(): Promise<FakeNexusServer> {
  const requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders }> = [];
  let routeHandler: (
    reqUrl: string,
    req: http.IncomingMessage,
  ) => FakeNexusRouteResponse | Promise<FakeNexusRouteResponse> = () => ({
    status: 404,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ error: 'Not Found' }),
  });

  const server = http.createServer(async (req, res) => {
    const reqUrl = req.url || '/';
    requests.push({
      method: req.method || 'GET',
      url: reqUrl,
      headers: req.headers,
    });
    try {
      const result = await routeHandler(reqUrl, req);
      res.writeHead(result.status, {
        Connection: 'close',
        ...(result.headers || {}),
      });
      res.end(result.body);
    } catch (err: any) {
      res.writeHead(500, { Connection: 'close', 'Content-Type': 'text/plain' });
      res.end(err?.message || 'FakeNexusServer error');
    }
  });

  server.keepAliveTimeout = 0;

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('FakeNexusServer failed to bind ephemeral port');
  }

  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
    setRoutes: (handler) => {
      routeHandler = handler;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}
