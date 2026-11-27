import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyJwt } from '../security/auth.ts';
import type { UserRole } from '../security/auth.ts';

interface ClientMeta {
  ws: WebSocket;
  userId: string | null;
  role: UserRole | 'public';
}

export interface NocRealtimeEvent {
  type:
    | 'connected'
    | 'cargo:created'
    | 'cargo:updated'
    | 'bid:created'
    | 'bid:accepted'
    | 'order:updated'
    | 'gps:updated'
    | 'payment:updated'
    | 'notification:new';
  payload: Record<string, unknown>;
  timestamp: string;
}

class NocWebSocketHub {
  private clients = new Set<ClientMeta>();
  private wss: WebSocketServer | null = null;

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url ?? '/ws', 'http://localhost');
      const token = url.searchParams.get('token');
      let userId: string | null = null;
      let role: UserRole | 'public' = 'public';
      if (token) {
        const decoded = verifyJwt(token, false);
        if (decoded) {
          userId = decoded.sub;
          role = decoded.role;
        }
      }
      const meta: ClientMeta = { ws, userId, role };
      this.clients.add(meta);

      ws.send(
        JSON.stringify({
          type: 'connected',
          payload: { authenticated: Boolean(userId), role },
          timestamp: new Date().toISOString(),
        } satisfies NocRealtimeEvent)
      );

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
          if (msg.type === 'auth' && typeof msg.token === 'string') {
            const decoded = verifyJwt(msg.token, false);
            if (decoded) {
              meta.userId = decoded.sub;
              meta.role = decoded.role;
            }
          }
        } catch {
          // Ignore malformed client frames
        }
      });

      ws.on('close', () => {
        this.clients.delete(meta);
      });
    });
  }

  broadcastPublic(event: Omit<NocRealtimeEvent, 'timestamp'>): void {
    const frame = JSON.stringify({ ...event, timestamp: new Date().toISOString() });
    for (const client of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(frame);
      }
    }
  }

  sendToUsers(userIds: string[], event: Omit<NocRealtimeEvent, 'timestamp'>): void {
    const frame = JSON.stringify({ ...event, timestamp: new Date().toISOString() });
    const targetSet = new Set(userIds);
    for (const client of this.clients) {
      if (
        client.ws.readyState === WebSocket.OPEN &&
        ((client.userId && targetSet.has(client.userId)) || client.role === 'admin')
      ) {
        client.ws.send(frame);
      }
    }
  }
}

export const wsHub = new NocWebSocketHub();
