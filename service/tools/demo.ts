// Runs the service behind a network that you can damage from this window.
// The app needs no change: it uses port 4000 as usual, and the service moves to 4001.
import { createInterface } from 'node:readline';
import { BadNetwork, MODES, type Mode } from './BadNetwork.ts';

process.env.PORT = '4001';
const { db } = await import('../src/server.ts');
const network = new BadNetwork(4001);
await network.listen(4000);

const names = Object.keys(MODES) as Mode[];
const help = () => {
  console.log('\nBad network is running on port 4000. Type a number and press Enter:');
  names.forEach((name, index) => console.log(`  ${index + 1}  ${name.padEnd(13)} ${MODES[name]}`));
  console.log('  r  records       show the latest changes as the database stores them');
};

// The server's own record: read straight from the database, not through the app.
const records = async () => {
  const rows = await db.query(`
    SELECT u.email, o.type, o.status, o.reject_code, t.currency_code, t.amount, t.pln_amount,
           t.applied_rate, t.account_version, o.operation_id, o.created_at
    FROM operations o JOIN users u ON u.id = o.user_id
    LEFT JOIN transactions t ON t.user_id = o.user_id AND t.operation_id = o.operation_id
    ORDER BY o.created_at DESC LIMIT 10`);
  const [twiceRow] = await db.query(`
    SELECT count(*)::int AS repeated FROM (
      SELECT 1 FROM transactions GROUP BY user_id, operation_id HAVING count(*) > 1) AS twice`);
  console.log('\nLatest 10 changes in the database (newest first):');
  console.table(rows.map((row) => ({
    time: new Date(row.created_at).toLocaleTimeString(), user: row.email, type: row.type, status: row.status,
    amount: row.amount ? `${row.amount} ${row.currency_code}` : (row.reject_code ?? ''),
    PLN: row.pln_amount ?? '', rate: row.applied_rate ?? '', version: row.account_version ?? '',
    'operation ID': String(row.operation_id).slice(0, 8),
  })));
  console.log(`Operation IDs with more than one transaction: ${twiceRow?.repeated ?? 0}`);
};
const push = network.log.push.bind(network.log);
network.log.push = (...lines) => { lines.forEach((line) => console.log(`  ${new Date().toLocaleTimeString()}  ${line}`)); return push(...lines); };
setTimeout(help, 1500);
createInterface({ input: process.stdin }).on('line', (line) => {
  if (line.trim().toLowerCase() === 'r') { records().catch((error) => console.log(`Cannot read the records: ${error.message}`)); return; }
  const mode = names[Number(line.trim()) - 1];
  if (!mode) return help();
  network.mode = mode;
  console.log(`Network: ${mode} (${MODES[mode]})`);
}).on('close', () => process.kill(process.pid, 'SIGTERM'));
