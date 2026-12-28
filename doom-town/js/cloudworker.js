// Runs the cloud solver off the main thread. One solver per slot.
import { CloudSim } from './cloudsim.js';
const S = {};
self.onmessage = e => {
  const m = e.data;
  if (m.cmd === 'new') { S[m.slot] = { id: m.id, sim: new CloudSim(m.setup) }; send(m.slot); }
  else if (m.cmd === 'step') { const s = S[m.slot]; if (!s || s.id !== m.id) return; s.sim.advance(m.dt, m.max || 5); send(m.slot); }
  else if (m.cmd === 'drop') delete S[m.slot];
};
function send(slot) {
  const { id, sim } = S[slot], A = new Float32Array(sim.n * 4), B = new Float32Array(sim.n * 4), st = sim.stats(); sim.pack(A, B);
  self.postMessage({ slot, id, A, B, st }, [A.buffer, B.buffer]);
}
