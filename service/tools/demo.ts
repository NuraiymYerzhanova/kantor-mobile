// Runs the service behind a network that you can damage from this window.
// The app needs no change: it uses port 4000 as usual, and the service moves to 4001.
import { createInterface } from 'node:readline';
import { BadNetwork, MODES, type Mode } from './BadNetwork.ts';

process.env.PORT = '4001';
await import('../src/server.ts');
const network = new BadNetwork(4001);
await network.listen(4000);

const names = Object.keys(MODES) as Mode[];
const help = () => {
  console.log('\nBad network is running on port 4000. Type a number and press Enter:');
  names.forEach((name, index) => console.log(`  ${index + 1}  ${name.padEnd(13)} ${MODES[name]}`));
};
const push = network.log.push.bind(network.log);
network.log.push = (...lines) => { lines.forEach((line) => console.log(`  ${new Date().toLocaleTimeString()}  ${line}`)); return push(...lines); };
setTimeout(help, 1500);
createInterface({ input: process.stdin }).on('line', (line) => {
  const mode = names[Number(line.trim()) - 1];
  if (!mode) return help();
  network.mode = mode;
  console.log(`Network: ${mode} (${MODES[mode]})`);
}).on('close', () => process.kill(process.pid, 'SIGTERM'));
