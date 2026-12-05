import random, sqlite3
from contextlib import closing
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import os
DB = os.environ.get("DB_PATH", "pacman.db")

def db():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    return c

with closing(db()) as c:
    c.execute("""CREATE TABLE IF NOT EXISTS scores(
        id INTEGER PRIMARY KEY, name TEXT, score INTEGER, level INTEGER,
        created TEXT DEFAULT CURRENT_TIMESTAMP)""")
    c.commit()

app = FastAPI(title="Pacman 3D API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

def gen_maze(w, h):
    """Random maze (1 = wall, 0 = path): depth-first carving + a few extra openings for loops."""
    g = [[1] * w for _ in range(h)]
    g[1][1] = 0
    stack = [(1, 1)]
    while stack:
        x, y = stack[-1]
        nb = [(x + dx, y + dy, dx, dy) for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2))
              if 0 < x + dx < w - 1 and 0 < y + dy < h - 1 and g[y + dy][x + dx] == 1]
        if not nb:
            stack.pop()
            continue
        nx, ny, dx, dy = random.choice(nb)
        g[y + dy // 2][x + dx // 2] = 0
        g[ny][nx] = 0
        stack.append((nx, ny))
    for _ in range(w * h // 10):
        g[random.randint(1, h - 2)][random.randint(1, w - 2)] = 0
    return g

@app.get("/api/maze/{level}")
def maze(level: int):
    n = min(15 + 2 * (level - 1), 27)  # bigger maze each level, odd sizes only
    return {"level": level, "width": n, "height": n, "grid": gen_maze(n, n)}

class Score(BaseModel):
    name: str = Field(min_length=1, max_length=16)
    score: int = Field(ge=0)
    level: int = Field(ge=1)

@app.post("/api/scores")
def add_score(s: Score):
    with closing(db()) as c:
        c.execute("INSERT INTO scores(name,score,level) VALUES(?,?,?)", (s.name, s.score, s.level))
        c.commit()
    return {"ok": True}

@app.get("/api/scores")
def top_scores():
    with closing(db()) as c:
        rows = c.execute("SELECT name,score,level FROM scores ORDER BY score DESC LIMIT 10").fetchall()
    return [dict(r) for r in rows]
from pathlib import Path
from fastapi.staticfiles import StaticFiles

STATIC = Path(__file__).parent / "static"
if STATIC.exists():  # only exists in the deployed build
    app.mount("/", StaticFiles(directory=STATIC, html=True), name="web")