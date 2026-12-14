"""Gerçek zamanlı yayın merkezi (WebSocket).

Panel, harita ve mobil istemciler /ws'ye bağlanır; her olay {"type": ..., "data": ...} biçiminde gider.
Ölçek notu: çok sunuculu kurulumda bu sınıfın yerine Redis pub/sub geçer, arayüz aynı kalır.
"""
import asyncio
import json
import logging
from typing import Any, Set

from fastapi import WebSocket

log = logging.getLogger("realtime")


class Hub:
    def __init__(self) -> None:
        self.clients: Set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.add(ws)
        log.info("ws bağlandı (%d istemci)", len(self.clients))

    def disconnect(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def broadcast(self, event_type: str, data: Any) -> None:
        if not self.clients:
            return
        msg = json.dumps({"type": event_type, "data": data}, default=str, ensure_ascii=False)
        clients = list(self.clients)
        results = await asyncio.gather(*(c.send_text(msg) for c in clients), return_exceptions=True)
        for client, res in zip(clients, results):
            if isinstance(res, Exception):
                self.disconnect(client)


hub = Hub()
