"""Loopback-only simulator. Never deployed with the Lambda."""
import sys, json, sqlite3, re
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
root = Path(__file__).resolve().parent
sys.path.insert(0,str(root/"backend"))
from app import respond, Problem


class Local:
    def __init__(self):
        self.db = sqlite3.connect(root/"demo.sqlite")
        self.db.execute("CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, rev INTEGER, data TEXT)")

    def load(self, eid):
        row = self.db.execute("SELECT data FROM events WHERE id=?", (eid,)).fetchone()
        return json.loads(row[0]) if row else None

    def save(self,e,rev):
        with self.db:
            values = (json.dumps(e),e["revision"],e["id"])
            if rev:
                cur = self.db.execute("UPDATE events SET data=?, rev=? WHERE id=? AND rev=?",values+(rev,))
            else:
                cur = self.db.execute("INSERT OR IGNORE INTO events(data,rev,id) VALUES(?,?,?)",values)
            if not cur.rowcount:
                raise Problem("Exchange changed. Refresh and retry.",409)


class Server(SimpleHTTPRequestHandler):
    def __init__(self,*args):
        super().__init__(*args,directory=str(root/"frontend"))

    def do_POST(self):
        uid = self.headers.get("X-Demo","")
        size = int(self.headers.get("Content-Length","0"))
        if self.path!="/api" or not re.fullmatch("[a-zA-Z0-9-]{1,64}",uid) or not 0<size<=32768:
            return self.send_error(400)
        db = Local()
        try:
            code,data = respond(db,uid,self.rfile.read(size))
        finally:
            db.db.close()
        self.send_response(code)
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())


if __name__=="__main__":
    print("Open http://127.0.0.1:8765",flush=True)
    ThreadingHTTPServer(("127.0.0.1",8765),Server).serve_forever()
