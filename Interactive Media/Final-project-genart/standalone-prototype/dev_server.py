#!/usr/bin/env python3
"""Local dev server for standalone-prototype with a built-in Arduino USB serial SSE bridge.

Works around macOS Chrome Web Serial issues with CH340 (0x1a86:0x7523) adapters
using only the Python standard library (no pyserial needed).
"""
import fcntl
import glob
import os
import select
import struct
import sys
import termios
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"
PORT = 8877
BAUD = termios.B9600
ROOT = Path(__file__).resolve().parent
ACTIVE_FD = None  # fd of the open /serial-stream, used for /serial-write
WRITE_LOCK = threading.Lock()


def find_serial_port():
    patterns = ("/dev/cu.usbserial-*", "/dev/cu.usbmodem*")
    for pattern in patterns:
        matches = sorted(glob.glob(pattern))
        if matches:
            return matches[0]
    return None


def open_serial(path):
    fd = os.open(path, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
    attrs = termios.tcgetattr(fd)
    attrs[0] = 0
    attrs[1] = 0
    attrs[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
    attrs[3] = 0
    attrs[4] = BAUD
    attrs[5] = BAUD
    termios.tcsetattr(fd, termios.TCSANOW, attrs)
    # Pulse DTR/RTS low -> high to cleanly reset and wake macOS CH340 boards.
    TIOCMGET = 0x4004746A
    TIOCMSET = 0x8004746D
    TIOCM_DTR = 0x002
    TIOCM_RTS = 0x004
    try:
        m = struct.unpack("I", fcntl.ioctl(fd, TIOCMGET, struct.pack("I", 0)))[0]
        fcntl.ioctl(fd, TIOCMSET, struct.pack("I", m & ~(TIOCM_DTR | TIOCM_RTS)))
        time.sleep(0.1)
        fcntl.ioctl(fd, TIOCMSET, struct.pack("I", m | TIOCM_DTR | TIOCM_RTS))
    except OSError:
        pass
    return fd


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.split("?", 1)[0] == "/serial-stream":
            self.handle_serial_stream()
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/serial-write":
            self.send_error(404)
            return
        length = min(int(self.headers.get("Content-Length", "0") or 0), 64)
        body = self.rfile.read(length)
        # Only short "P:<hz>" piezo commands are allowed through to the board.
        text = body.decode("ascii", "ignore").strip()
        ok = text.startswith("P:") and text[2:].isdigit()
        if ok and ACTIVE_FD is not None:
            try:
                with WRITE_LOCK:
                    os.write(ACTIVE_FD, (text + "\n").encode("ascii"))
            except OSError:
                ok = False
        elif ok:
            self.send_response(503)
            self.end_headers()
            return
        self.send_response(204 if ok else 400)
        self.end_headers()

    def handle_serial_stream(self):
        port_path = find_serial_port()
        if not port_path:
            self.send_error(404, "No Arduino USB serial device found")
            return

        try:
            fd = open_serial(port_path)
        except (OSError, termios.error) as exc:
            self.send_error(503, f"Could not open {port_path}: {exc}")
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Connection", "keep-alive")
        self.end_headers()

        pending = b""
        global ACTIVE_FD
        ACTIVE_FD = fd
        try:
            self.wfile.write(f": connected {port_path}\n\n".encode("utf-8"))
            self.wfile.flush()
            while True:
                readable, _, _ = select.select([fd], [], [], 0.25)
                if not readable:
                    continue
                try:
                    chunk = os.read(fd, 256)
                except BlockingIOError:
                    continue
                if not chunk:
                    time.sleep(0.05)
                    continue
                pending += chunk
                while b"\n" in pending:
                    raw_line, pending = pending.split(b"\n", 1)
                    line = raw_line.decode("utf-8", "replace").strip()
                    if line:
                        self.wfile.write(f"data: {line}\n\n".encode("utf-8"))
                        self.wfile.flush()
                if len(pending) > 512:
                    pending = b""
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            if ACTIVE_FD == fd:
                ACTIVE_FD = None
            try:
                os.write(fd, b"P:0\n")  # never leave the buzzer on
            except OSError:
                pass
            try:
                os.close(fd)
            except OSError:
                pass


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Serving {ROOT} on http://{HOST}:{PORT}/ (with /serial-stream bridge)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)
