import { HAEntityState } from '../types/ha';

export interface HAStateChangedCallback {
  (entityId: string, newState: HAEntityState | null, oldState: HAEntityState | null): void;
}

export function normalizeHaUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export function toWebSocketUrl(httpUrl: string): string {
  const clean = normalizeHaUrl(httpUrl);
  if (clean.startsWith('https://')) {
    return clean.replace(/^https:\/\//, 'wss://') + '/api/websocket';
  }
  if (clean.startsWith('http://')) {
    return clean.replace(/^http:\/\//, 'ws://') + '/api/websocket';
  }
  return `wss://${clean}/api/websocket`;
}

/** Test connection and pull initial entity states from Home Assistant REST API. */
export async function fetchHomeAssistantStates(
  baseUrl: string,
  token: string
): Promise<Record<string, HAEntityState>> {
  const url = `${normalizeHaUrl(baseUrl)}/api/states`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Authentication rejected (401). Check your Long-Lived Access Token.');
    }
    throw new Error(`Home Assistant returned HTTP ${res.status}. Verify the URL and CORS settings.`);
  }

  const list = (await res.json()) as HAEntityState[];
  const map: Record<string, HAEntityState> = {};
  for (const item of list) {
    map[item.entity_id] = item;
  }
  return map;
}

export class HomeAssistantSocket {
  private ws: WebSocket | null = null;
  private msgId = 1;
  private closedManually = false;

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly callbacks: {
      onAuthenticated: () => void;
      onStateChanged: HAStateChangedCallback;
      onError: (message: string) => void;
      onClose: () => void;
    }
  ) {}

  connect(): void {
    this.closedManually = false;
    let wsUrl: string;
    try {
      wsUrl = toWebSocketUrl(this.baseUrl);
      this.ws = new WebSocket(wsUrl);
    } catch (err) {
      this.callbacks.onError(
        err instanceof Error ? err.message : 'Unable to open Home Assistant WebSocket.'
      );
      return;
    }

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'auth_required') {
          this.ws?.send(
            JSON.stringify({
              type: 'auth',
              access_token: this.token.trim(),
            })
          );
          return;
        }

        if (msg.type === 'auth_ok') {
          this.callbacks.onAuthenticated();
          this.ws?.send(
            JSON.stringify({
              id: this.msgId++,
              type: 'subscribe_events',
              event_type: 'state_changed',
            })
          );
          return;
        }

        if (msg.type === 'auth_invalid') {
          this.callbacks.onError(msg.message || 'Invalid Home Assistant access token.');
          this.disconnect();
          return;
        }

        if (msg.type === 'event' && msg.event?.event_type === 'state_changed') {
          const data = msg.event.data;
          if (data?.entity_id) {
            this.callbacks.onStateChanged(
              data.entity_id,
              data.new_state ?? null,
              data.old_state ?? null
            );
          }
        }
      } catch {
        // Ignore malformed non-JSON frames
      }
    };

    this.ws.onerror = () => {
      if (!this.closedManually) {
        this.callbacks.onError(
          'WebSocket connection failed. Ensure your Home Assistant URL is reachable and allows browser connections (HTTPS/WSS or LAN CORS).'
        );
      }
    };

    this.ws.onclose = () => {
      if (!this.closedManually) {
        this.callbacks.onClose();
      }
    };
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
  }
}
