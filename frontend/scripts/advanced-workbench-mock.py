#!/usr/bin/env python3
"""Loopback-only, disposable PakPost fixture. Never use real credentials.
GraphQL returns canned fixture data, not a GraphQL execution engine.
"""
import base64
import hashlib
import json
import struct
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

PORT = 18891
MAX_BODY = 262144
MAX_FRAME = 16384


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Test, Last-Event-ID')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

    def reply(self, value, status=200):
        body = json.dumps(value).encode('utf-8')
        self.send_response(status)
        self.cors()
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/ws':
            self.websocket()
        elif path == '/events':
            self.events()
        elif path in ('/a', '/b', '/echo'):
            self.reply({'responseCode': '00', 'data': {'id': 42, 'amount': 100 if path != '/b' else 101}, 'traceId': str(time.time())})
        elif path == '/failure':
            self.reply({'responseCode': '99'}, 400)
        else:
            self.reply({'error': 'Unknown fixture endpoint'}, 404)

    def do_POST(self):
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 <= size <= MAX_BODY:
                self.close_connection = True
                self.reply({'error': 'Body limit'}, 413)
                return
            self.connection.settimeout(5)
            body = json.loads(self.rfile.read(size) or b'{}')
            if not isinstance(body, dict):
                raise ValueError()
        except (ValueError, TimeoutError):
            self.close_connection = True
            self.reply({'error': 'Expected JSON object'}, 400)
            return
        path = urlsplit(self.path).path
        if path == '/auth':
            self.reply({'responseCode': '00', 'id': 42, 'access_token': 'dummy-fixture-token'})
        elif path == '/echo':
            # Echo only known dummy fields; no Authorization header or raw credential logging.
            self.reply({'responseCode': '00', 'data': {'id': body.get('id', 42)}})
        elif path == '/graphql':
            if '__schema' in str(body.get('query', '')):
                self.reply({'data': {'__schema': {'queryType': {'name': 'Query'}, 'mutationType': None, 'subscriptionType': None, 'types': [{'kind': 'OBJECT', 'name': 'Query', 'fields': [{'name': 'fixture', 'type': {'kind': 'OBJECT', 'name': 'Fixture'}}]}, {'kind': 'OBJECT', 'name': 'Fixture', 'fields': [{'name': 'id', 'type': {'kind': 'SCALAR', 'name': 'ID'}}]}]}}})
            else:
                self.reply({'data': {'__typename': 'Query', 'fixture': {'id': '42'}}})
        else:
            self.reply({'error': 'Unknown fixture endpoint'}, 404)

    def events(self):
        try:
            last = int(self.headers.get('Last-Event-ID', '0'))
            if not 0 <= last < 100000:
                last = 0
        except ValueError:
            last = 0
        self.send_response(200)
        self.cors()
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.close_connection = True
        try:
            for i in range(last + 1, last + 6):
                self.wfile.write(f'id: {i}\nevent: update\ndata: {{"id":{i}}}\n\n'.encode())
                self.wfile.flush()
                time.sleep(0.3)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def websocket(self):
        key = self.headers.get('Sec-WebSocket-Key', '')
        try:
            valid = len(base64.b64decode(key, validate=True)) == 16
        except ValueError:
            valid = False
        if not valid or self.headers.get('Upgrade', '').lower() != 'websocket' or self.headers.get('Sec-WebSocket-Version') != '13':
            self.reply({'error': 'Expected WebSocket handshake'}, 400)
            return
        accept = base64.b64encode(hashlib.sha1((key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode()
        self.send_response(101)
        self.send_header('Upgrade', 'websocket')
        self.send_header('Connection', 'Upgrade')
        self.send_header('Sec-WebSocket-Accept', accept)
        self.end_headers()
        self.connection.settimeout(10)
        self.close_connection = True
        def read_exact(size):
            data = self.rfile.read(size)
            if len(data) != size:
                raise EOFError()
            return data
        def frame(op, body):
            n = len(body)
            header = bytes([128 | op, n]) if n < 126 else bytes([128 | op, 126]) + struct.pack('!H', n)
            self.wfile.write(header + body)
            self.wfile.flush()
        try:
            for _ in range(100):
                a, b = read_exact(2)
                op = a & 15
                if a & 0xF0 != 0x80 or not b & 128:
                    break
                n = b & 127
                if n == 126:
                    n = struct.unpack('!H', read_exact(2))[0]
                elif n == 127:
                    break
                if n > MAX_FRAME or (op >= 8 and n > 125):
                    break
                mask = read_exact(4)
                body = bytes(v ^ mask[i % 4] for i, v in enumerate(read_exact(n)))
                if op == 8:
                    frame(8, body)
                    return
                if op == 9:
                    frame(10, body)
                elif op == 1:
                    body.decode('utf-8')
                    frame(1, body)
                elif op != 10:
                    break
            frame(8, struct.pack('!H', 1000))
        except (OSError, EOFError, UnicodeDecodeError):
            pass


if __name__ == '__main__':
    print(f'PakPost fixture: http://127.0.0.1:{PORT} · ws://127.0.0.1:{PORT}/ws', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
