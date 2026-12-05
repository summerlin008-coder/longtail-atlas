import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

const FORBIDDEN_PATTERNS = [
  { name: 'Lorem ipsum placeholder', regex: /lorem\s+ipsum/i },
  { name: 'TBD placeholder', regex: /\bTBD\b/ },
  { name: 'Fake tx constant', regex: /fake_tx|mock_signature|dummy_hash|0xdeadbeef/i },
  { name: 'Hardcoded CoinGecko API key', regex: /CG-[A-Za-z0-9]{18,}/ },
  { name: 'Hardcoded OpenAI key', regex: /sk-[A-Za-z0-9_-]{20,}/ },
];

const violations = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      for (const pat of FORBIDDEN_PATTERNS) {
        if (pat.regex.test(content)) {
          violations.push(`${path.relative(ROOT, full)}: matched ${pat.name}`);
        }
      }
    }
  }
}

if (!fs.existsSync(SRC_DIR)) {
  console.error('verify:truth failed — missing src/ directory');
  process.exit(1);
}

walk(SRC_DIR);

// Mandatory provenance & attribution checks
const requiredDocs = ['DESIGN_SPEC.md', '.env.example'];
for (const doc of requiredDocs) {
  if (!fs.existsSync(path.join(ROOT, doc))) {
    violations.push(`Missing required specification file: ${doc}`);
  }
}

const appFiles = [];
function collectTsx(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectTsx(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) appFiles.push(fs.readFileSync(full, 'utf8'));
  }
}
collectTsx(SRC_DIR);
const combinedSrc = appFiles.join('\n');

if (!combinedSrc.includes('Data by CoinGecko API')) {
  violations.push('Missing mandatory CoinGecko attribution string: "Data by CoinGecko API"');
}
if (!combinedSrc.includes('DETERMINISTIC SIMULATION ONLY')) {
  violations.push('Missing explicit simulation provenance badge: "DETERMINISTIC SIMULATION ONLY"');
}
if (!combinedSrc.includes('VERIFIED CAPTURED SNAPSHOT')) {
  violations.push('Missing explicit snapshot provenance badge: "VERIFIED CAPTURED SNAPSHOT"');
}

if (violations.length > 0) {
  console.error('verify:truth FAILED:');
  for (const v of violations) console.error(' - ' + v);
  process.exit(1);
}

console.log('verify:truth PASSED: 0 violations across src/, provenance tags, and secret hygiene.');
