import { useEffect, useRef, useState } from 'react';
import { createGame, genMaze } from './engine.js';

const API = '/api';

// Ask the FastAPI backend for a maze; fall back to a local one if it is offline.
async function getMaze(level) {
  try {
    const r = await fetch(`${API}/maze/${level}`);
    if (!r.ok) throw new Error('bad response');
    return (await r.json()).grid;
  } catch {
    const n = Math.min(15 + 2 * (level - 1), 27);
    return genMaze(n, n);
  }
}

export default function App() {
  const box = useRef(null);
  const [phase, setPhase] = useState('menu');
  const [name, setName] = useState('Player');
  const [hud, setHud] = useState({ score: 0, level: 1, lives: 3, msg: '' });
  const [board, setBoard] = useState([]);

  const loadBoard = () =>
    fetch(`${API}/scores`).then(r => r.json()).then(setBoard).catch(() => {});
  useEffect(() => { loadBoard(); }, []);

  useEffect(() => {
    if (phase !== 'play') return;
    const game = createGame(box.current, {
      getMaze,
      onState: setHud,
      onOver: async (score, level) => {
        try {
          await fetch(`${API}/scores`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, score, level }),
          });
        } catch {}
        await loadBoard();
        setPhase('over');
      },
    });
    return () => game.dispose();
  }, [phase]);

  return (
    <>
      <div id="stage" ref={box} />
      {phase === 'play' && (
        <>
          <div className="hud">
            <span>Score <b>{hud.score}</b></span>
            <span>Level <b>{hud.level}</b></span>
            <span>Lives <b>{hud.lives}</b></span>
          </div>
          <div className="msg">{hud.msg}</div>
          <div className="hint">Arrows / WASD or swipe to move · C changes camera</div>
        </>
      )}
      {phase !== 'play' && (
        <div className="panel"><div className="card">
          <h1>{phase === 'over' ? 'Game over' : 'Pacman 3D'}</h1>
          <p>{phase === 'over'
            ? `You scored ${hud.score} on level ${hud.level}.`
            : 'Eat every dot. Grab the big yellow circle to freeze the ghosts. From level 3 one ghost walks through walls.'}</p>
          <input value={name} maxLength={16} onChange={e => setName(e.target.value)} placeholder="Your name" />
          <button onClick={() => setPhase('play')}>{phase === 'over' ? 'Play again' : 'Start game'}</button>
          {board.length > 0 && (<><p style={{ marginTop: 20, marginBottom: 0 }}>Top scores</p>
            <ol>{board.map((r, i) => <li key={i}>{r.name} · level {r.level}<span>{r.score}</span></li>)}</ol></>)}
        </div></div>
      )}
    </>
  );
}
