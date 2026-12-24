import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
if (!fs.existsSync(dist)) {
  console.error('Production assets not found. Run "npm run build" first.');
  process.exit(1);
}

const forbidden = [
  'Admin@12345',
  'Staff@12345',
  'Doctor@12345',
  'admin@medora.health',
  'staff@medora.health',
  'aisha.rahman@medora.health',
  'Demo accounts (development only)',
  'demoAccounts',
];

function collect(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collect(full));
    else if (/\.(js|html|css)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const files = collect(dist);
const findings = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const needle of forbidden) {
    if (text.includes(needle)) findings.push(`${path.relative(root, file)} contains "${needle}"`);
  }
}
if (findings.length > 0) {
  console.error('Production asset scan FAILED:');
  for (const finding of findings) console.error(` - ${finding}`);
  process.exit(1);
}
console.log(`Production asset scan passed (${files.length} files checked; no demo credentials or hints present).`);
