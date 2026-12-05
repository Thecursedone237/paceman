# Pacman 3D

React + Three.js frontend, FastAPI + SQLite backend.

## Run the backend (terminal 1)
    cd backend
    python3 -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    uvicorn main:app --reload        # http://127.0.0.1:8000/docs

## Run the frontend (terminal 2)
    cd frontend
    npm install
    npm run dev                      # open the URL Vite prints

Vite proxies /api to the backend. If the backend is off, the game still runs with local mazes.

## Controls
Arrows / WASD (or swipe) to move, C to switch camera.

## Rules
- Dots = 5 points. Clear all dots to reach the next level (new random maze, bigger each time).
- 5s after a level starts, a big yellow circle appears: eat it to freeze all enemies for 4s.
- Level 3+: a purple ghost walks through walls straight at you. It chases for 7s, then stops for 4s (harmless while stopped).
