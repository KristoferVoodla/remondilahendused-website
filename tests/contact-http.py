"""Test PHP over loopback; a local SMTP stub captures mail without sending it externally."""

import contextlib
import email.policy
import http.cookiejar
import json
import os
from pathlib import Path
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from email.parser import BytesParser


ROOT = Path(__file__).resolve().parents[1]
PHP = sys.argv[1]
MESSAGES = []


class SMTP(socketserver.StreamRequestHandler):
    def handle(self):
        self.wfile.write(b"220 localhost test SMTP\r\n")
        while line := self.rfile.readline():
            command = line.upper()
            if command.startswith(b"DATA"):
                self.wfile.write(b"354 End with dot\r\n")
                chunks = []
                while (part := self.rfile.readline()) not in (b".\r\n", b".\n", b""):
                    chunks.append(part[1:] if part.startswith(b"..") else part)
                MESSAGES.append(b"".join(chunks))
                self.wfile.write(b"250 Accepted locally\r\n")
            elif command.startswith(b"QUIT"):
                self.wfile.write(b"221 Goodbye\r\n")
                break
            else:
                self.wfile.write(b"250 OK\r\n")


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@contextlib.contextmanager
def server(directory, smtp_port, enabled=True):
    port = free_port()
    env = os.environ | {
        "CONTACT_FORM_ENABLED": "1" if enabled else "0",
        "CONTACT_STATE_DIRECTORY": str(Path(directory) / f"state-{port}"),
    }
    command = [
        PHP, "-n", "-d", f'session.save_path="{directory}"',
        "-d", "SMTP=127.0.0.1", "-d", f"smtp_port={smtp_port}",
        "-d", "sendmail_from=noreply@example.invalid",
        "-S", f"127.0.0.1:{port}", "-t", str(ROOT),
    ]
    with tempfile.TemporaryFile() as output:
        process = subprocess.Popen(
            command, env=env, stdout=output, stderr=output,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        try:
            for _ in range(100):
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.1):
                        break
                except OSError:
                    if process.poll() is not None:
                        output.seek(0)
                        raise RuntimeError(output.read().decode(errors="replace"))
                    time.sleep(0.05)
            else:
                raise RuntimeError("PHP test server did not start")
            yield f"http://127.0.0.1:{port}"
        finally:
            process.terminate()
            process.wait(timeout=10)


def client():
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
    )


def request(opener, origin, payload=None, headers=None, method=None):
    data = json.dumps(payload).encode() if payload is not None else None
    values = {"Origin": origin}
    if data is not None:
        values["Content-Type"] = "application/json"
    values.update(headers or {})
    req = urllib.request.Request(origin + "/api/contact.php", data=data, headers=values, method=method)
    try:
        response = opener.open(req, timeout=10)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, json.load(response), response.headers


smtp = socketserver.ThreadingTCPServer(("127.0.0.1", 0), SMTP)
thread = threading.Thread(target=smtp.serve_forever, daemon=True)
thread.start()

try:
    with tempfile.TemporaryDirectory(prefix="rl-contact-http-") as directory:
        with server(directory, smtp.server_address[1], enabled=False) as origin:
            code, _, _ = request(client(), origin)
            assert code == 503, "Sending must be disabled by default"

        with server(directory, smtp.server_address[1]) as origin:
            browser = client()
            code, data, headers = request(browser, origin)
            assert code == 200 and len(data["token"]) == 64
            assert "no-store" in headers["Cache-Control"]
            assert "HttpOnly" in headers["Set-Cookie"] and "SameSite=Lax" in headers["Set-Cookie"]
            token = data["token"]
            payload = dict(token=token, name="Jüri Õun", email="customer@example.invalid",
                           phone="", location="Viljandimaa", message="Vannitoa remont.", website="")
            assert request(browser, origin, payload | {"token": "bad"})[0] == 403
            assert request(browser, origin, payload, {"Origin": "https://example.invalid"})[0] == 403
            assert request(browser, origin, payload, {"Content-Type": "text/plain"})[0] == 415
            assert request(browser, origin, method="PUT")[0] == 405
            assert request(browser, origin, payload | {"message": "a" * 40000})[0] == 413
            assert request(browser, origin, payload)[0] == 422, "Fast bot submission accepted"
            time.sleep(3.1)
            spam = dict(email="abc@mail.ru", phone="+7 0000000000",
                        message="Hello, if I don't answer your call please message me on MAX or WhatsApp")
            assert request(browser, origin, payload | spam)[0] == 422
            state = Path(directory) / ("state-" + origin.split(":")[-1])
            state.mkdir(exist_ok=True)
            keys = state / "turnstile.json"
            keys.write_text(json.dumps(dict(sitekey="public", secret="private")))
            _, public, _ = request(browser, origin)
            assert public == dict(token=token, sitekey="public")
            assert request(browser, origin, payload)[0] == 422
            assert not MESSAGES
            keys.unlink()
            for change in [{"website": "spam"}, {"email": "a@example.invalid\r\nBcc: b@example.invalid"},
                           {"name": ["array"]}, {"message": "a" * 5001}]:
                assert request(browser, origin, payload | change)[0] == 422
            code, _, _ = request(browser, origin, payload)
            assert code == 200, "Valid submission failed"
            assert len(MESSAGES) == 1
            message = BytesParser(policy=email.policy.default).parsebytes(MESSAGES[0])
            assert str(message["Reply-To"]) == "customer@example.invalid"
            assert message["Bcc"] is None
            assert "Jüri Õun" in message.get_content()
            assert "Viljandimaa" in message.get_content()
            assert request(browser, origin, payload)[0] == 403, "Consumed token reused"

            other = client()
            _, data, _ = request(other, origin)
            time.sleep(3.1)
            assert request(other, origin, payload | {"token": data["token"]})[0] == 429
            assert len(MESSAGES) == 1, "Rate-limited request sent mail"

        # An unavailable SMTP server must produce an error, never a false success.
        with server(directory, free_port()) as origin:
            browser = client()
            _, data, _ = request(browser, origin)
            time.sleep(3.1)
            assert request(browser, origin, payload | {"token": data["token"]})[0] == 503

    print("OK: disabled mode, sessions, CSRF, origin, bot trap, validation, size limits,")
    print("mail content via local SMTP, duplicate rejection, cross-session limit and mail failure.")
finally:
    smtp.shutdown()
    smtp.server_close()
