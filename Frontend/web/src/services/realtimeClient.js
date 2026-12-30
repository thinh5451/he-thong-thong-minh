/**
 * WebSocket / MQTT-over-WS Realtime Client có cơ chế tự động kết nối lại
 */
export class RealtimeClient {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.listeners = new Set();
    this.statusListeners = new Set();
    this.reconnectTimer = null;
    this.isManualClose = false;
  }

  connect(newUrl) {
    if (newUrl) this.url = newUrl;
    this.isManualClose = false;

    try {
      this.emitStatus('connecting');
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.emitStatus('connected');
      };

      this.ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          this.listeners.forEach((cb) => cb(payload));
        } catch {
          // Ignore malformed frame
        }
      };

      this.ws.onerror = () => {
        this.emitStatus('error');
      };

      this.ws.onclose = () => {
        this.emitStatus('disconnected');
        if (!this.isManualClose) {
          this.reconnectTimer = setTimeout(() => this.connect(), 5000);
        }
      };
    } catch {
      this.emitStatus('error');
    }
  }

  disconnect() {
    this.isManualClose = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.emitStatus('disconnected');
  }

  send(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
      return true;
    }
    return false;
  }

  subscribe(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  subscribeStatus(callback) {
    this.statusListeners.add(callback);
    return () => this.statusListeners.delete(callback);
  }

  emitStatus(status) {
    this.statusListeners.forEach((cb) => cb(status));
  }
}

export const realtimeClient = new RealtimeClient();
