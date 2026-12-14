import type { Analysis } from "../api/types";

const CONNECT_TIMEOUT_MS = 60000;
const RESPONSE_TIMEOUT_MS = 20000;
const RECONNECT_DELAY_MS = 3000;

type Frame = { data: string; lat: number; lng: number; heading: number | null };

type ServerEvent =
  | { type: "ready"; provider: string; model: string; key_index?: number }
  | { type: "analysis"; analysis: Analysis; mapped_risks?: { id: string; merged: boolean; report_count: number }[] }
  | { type: "warning"; detail: string }
  | { type: "error"; detail?: string };

type LiveEvent = ServerEvent | { type: "reconnecting"; timedOut: boolean } | { type: "stopped"; detail: string };

interface LiveVisionOptions {
  url: string;
  intervalMs: number;
  captureFrame: () => Promise<Frame | null>;
  onEvent: (event: LiveEvent) => void;
}

export function startLiveVision({ url, intervalMs, captureFrame, onEvent }: LiveVisionOptions) {
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let capturing = false;
  let lastCaptureAt = -Infinity;

  function schedule(delay: number, run: () => void) {
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  }

  function disconnect() {
    clearTimeout(timer);
    const previous = socket;
    socket = null;
    if (previous && previous.readyState < WebSocket.CLOSING) previous.close();
  }

  function isCurrent(ws: WebSocket) {
    return !stopped && socket === ws;
  }

  function reconnect(ws: WebSocket, timedOut: boolean) {
    if (!isCurrent(ws)) return;
    disconnect();
    onEvent({ type: "reconnecting", timedOut });
    schedule(RECONNECT_DELAY_MS, connect);
  }

  function connect() {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      onEvent({ type: "stopped", detail: "Canlı bağlantı kurulamadı." });
      return;
    }

    socket = ws;
    let stream: string | null = null;
    let awaitingAnalysis = false;

    function nextFrame() {
      schedule(Math.max(0, lastCaptureAt + intervalMs - Date.now()), () => void sendFrame());
    }

    async function sendFrame() {
      if (!isCurrent(ws) || ws.readyState !== WebSocket.OPEN) return;
      if (capturing) {
        schedule(intervalMs, () => void sendFrame());
        return;
      }

      capturing = true;
      lastCaptureAt = Date.now();

      try {
        const frame = await captureFrame();
        if (!isCurrent(ws) || ws.readyState !== WebSocket.OPEN) return;
        if (!frame) {
          nextFrame();
          return;
        }

        awaitingAnalysis = true;
        ws.send(JSON.stringify({ type: "frame", ...frame }));
        // A new socket keeps a late response from being treated as the next frame's result.
        schedule(RESPONSE_TIMEOUT_MS, () => reconnect(ws, true));
      } catch {
        if (!isCurrent(ws)) return;
        awaitingAnalysis = false;
        nextFrame();
      } finally {
        capturing = false;
      }
    }

    schedule(CONNECT_TIMEOUT_MS, () => reconnect(ws, true));
    ws.onmessage = ({ data }) => {
      if (!isCurrent(ws)) return;

      let event: ServerEvent;
      try {
        event = JSON.parse(String(data));
      } catch {
        return;
      }

      switch (event?.type) {
        case "ready": {
          const source = JSON.stringify([event.provider, event.model, event.key_index]);
          if (stream === source) return;
          // A different source starts a new analysis stream inside the same socket.
          stream = source;
          awaitingAnalysis = false;
          onEvent(event);
          nextFrame();
          break;
        }
        case "analysis":
          if (!awaitingAnalysis || !event.analysis) return;
          awaitingAnalysis = false;
          nextFrame();
          onEvent(event);
          break;
        case "warning":
          onEvent(event);
          break;
        case "error":
          if (!stream) {
            disconnect();
            onEvent({ type: "stopped", detail: event.detail || "Canlı analiz başlatılamadı." });
            return;
          }
          if (awaitingAnalysis) {
            awaitingAnalysis = false;
            nextFrame();
          }
          onEvent(event);
          break;
      }
    };

    ws.onerror = () => reconnect(ws, false);
    ws.onclose = () => reconnect(ws, false);
  }

  connect();
  return () => {
    stopped = true;
    disconnect();
  };
}
