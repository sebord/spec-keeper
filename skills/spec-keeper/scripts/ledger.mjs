#!/usr/bin/env node
// spec-keeper 台账工具：lint 检查台账写得合不合格；check 检查代码有没有按台账接上线、效果有没有证据。
// 只依赖 Node 标准库。用法见同目录上一级的 SKILL.md。
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.java', '.kt', '.go', '.rs',
  '.sql', '.xml', '.vue', '.svelte', '.rb', '.php', '.cs', '.swift']);
const ALWAYS_IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'target', '.next', 'vendor', '.venv', '__pycache__']);
const TEST_FILE_PATTERN = /(\.(test|spec)\.[a-z]+$)|(__tests__)|([\\/]tests?[\\/])/;
const MAX_FILE_BYTES = 1_000_000;
const WEAK_EFFECT_PATTERN = /^(.{0,12})?(能跑|跑通|可用|正常|编译通过|构建通过|测试通过|单测通过|不报错|无报错|works?|compiles?|tests? pass(es)?)[。.！!]?$/i;
const WIRING_KINDS = new Set(['table_has_writer', 'table_has_reader', 'symbol_has_caller', 'string_referenced', 'absent']);
const VERDICT = { done: '做到', hollow: '有壳无实', unverified: '未验效果', failed: '失败' };

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadLedger(path) {
  const ledger = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(ledger.items)) throw new Error('台账缺少 items 数组');
  return ledger;
}

function lintLedger(ledger) {
  const problems = [];
  const seenIds = new Set();
  for (const item of ledger.items) {
    const tag = item.id ?? '(无编号)';
    if (!item.id) problems.push(`${tag}：缺少 id`);
    if (seenIds.has(item.id)) problems.push(`${tag}：编号重复`);
    seenIds.add(item.id);
    if (!item.decision?.trim()) problems.push(`${tag}：缺少 decision`);
    if (item.status === 'dropped') continue;
    for (const level of ['exists', 'wired', 'effect']) {
      if (!item.done?.[level]?.trim()) problems.push(`${tag}：做完的定义缺少「${level}」这一层`);
    }
    if (item.done?.effect && WEAK_EFFECT_PATTERN.test(item.done.effect.trim())) {
      problems.push(`${tag}：效果只写了「${item.done.effect.trim()}」，要写成真实输入下可观察的结果和阈值`);
    }
    const checks = item.checks ?? [];
    if (!checks.some((c) => WIRING_KINDS.has(c.kind))) problems.push(`${tag}：没有接线检查`);
    if (!checks.some((c) => c.kind === 'command' || c.kind === 'manual')) problems.push(`${tag}：没有效果检查（command 或 manual）`);
    for (const id of item.supersedes ?? []) {
      const old = ledger.items.find((x) => x.id === id);
      if (old && old.status !== 'dropped') problems.push(`${tag}：它取代的 ${id} 还没有标成 dropped`);
    }
  }
  return problems;
}

function listCodeFiles(root, extraIgnored) {
  if (statSync(root).isFile()) return [root];
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!ALWAYS_IGNORED_DIRS.has(entry.name) && !extraIgnored.has(entry.name)) walk(full);
      } else if (CODE_EXTENSIONS.has(extname(entry.name)) && statSync(full).size <= MAX_FILE_BYTES) {
        files.push(full);
      }
    }
  };
  walk(root);
  return files;
}

function createCorpus(defaultRoot, ledger) {
  const cache = new Map();
  const extraIgnored = new Set(ledger.ignore_dirs ?? []);
  return (roots) => {
    const key = (roots ?? ['.']).join('|');
    if (!cache.has(key)) {
      const entries = [];
      for (const r of roots ?? ledger.code_roots ?? ['.']) {
        const abs = resolve(defaultRoot, r);
        if (!existsSync(abs)) throw new Error(`找不到代码目录：${abs}（检查 --root 和台账里的 code_roots / roots）`);
        for (const file of listCodeFiles(abs, extraIgnored)) {
          entries.push({ file, isTest: TEST_FILE_PATTERN.test(file), lines: readFileSync(file, 'utf8').split('\n') });
        }
      }
      cache.set(key, entries);
    }
    return cache.get(key);
  };
}

function findLines(corpus, pattern, { includeTests = false, skipLine, exclude = [] } = {}) {
  const hits = [];
  for (const entry of corpus) {
    if (entry.isTest && !includeTests) continue;
    if (exclude.some((part) => entry.file.includes(part))) continue;
    entry.lines.forEach((line, index) => {
      if (pattern.test(line) && !(skipLine && skipLine(line))) hits.push({ file: entry.file, line: index + 1, text: line.trim() });
    });
  }
  return hits;
}

function runWiringCheck(check, corpus) {
  const exclude = check.exclude ?? [];
  if (check.kind === 'table_has_writer') {
    const table = escapeRegExp(check.table);
    return findLines(corpus, new RegExp(`(INSERT\\s+(OR\\s+\\w+\\s+)?INTO|REPLACE\\s+INTO)\\s+["'\`]?${table}\\b`, 'i'), { exclude });
  }
  if (check.kind === 'table_has_reader') {
    return findLines(corpus, new RegExp(`(FROM|JOIN)\\s+["'\`]?${escapeRegExp(check.table)}\\b`, 'i'), { exclude });
  }
  if (check.kind === 'symbol_has_caller') {
    const name = escapeRegExp(check.symbol);
    const definition = new RegExp(`(function\\s+${name}\\b|(const|let|var|def|class|fun|func)\\s+${name}\\b|^\\s*(import|export)\\b)`);
    return findLines(corpus, new RegExp(`\\b${name}\\b`), { exclude, skipLine: (line) => definition.test(line) });
  }
  if (check.kind === 'string_referenced') {
    return findLines(corpus, new RegExp(escapeRegExp(check.text)), { exclude });
  }
  if (check.kind === 'absent') {
    return findLines(corpus, new RegExp(check.pattern), { exclude, includeTests: Boolean(check.include_tests) });
  }
  throw new Error(`不认识的检查类型：${check.kind}`);
}

function evaluateCheck(check, getCorpus, root, shouldRun) {
  const target = check.table ?? check.symbol ?? check.text ?? check.pattern;
  const label = check.kind + (target ? `(${target})` : '');
  if (WIRING_KINDS.has(check.kind)) {
    const hits = runWiringCheck(check, getCorpus(check.roots));
    const need = check.kind === 'absent' ? 0 : check.min ?? 1;
    const pass = check.kind === 'absent' ? hits.length === 0 : hits.length >= need;
    const sample = hits[0] ? `${relative(root, hits[0].file)}:${hits[0].line}` : '无';
    return { level: 'wired', pass, label, detail: check.kind === 'absent' ? `仍出现 ${hits.length} 处，例 ${sample}` : `找到 ${hits.length} 处，例 ${sample}` };
  }
  if (check.kind === 'command') {
    if (!shouldRun) return { level: 'effect', pass: null, label: `command(${check.run})`, detail: '未运行（加 --run）' };
    try {
      const output = execSync(check.run, { cwd: resolve(root, check.cwd ?? '.'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: (check.timeout_s ?? 600) * 1000 });
      return { level: 'effect', pass: (check.expect_exit ?? 0) === 0, label: `command(${check.run})`, detail: output.trim().split('\n').slice(-3).join(' ⏎ ') };
    } catch (error) {
      const code = typeof error.status === 'number' ? error.status : -1;
      const tail = String(error.stdout ?? '').trim().split('\n').slice(-3).join(' ⏎ ');
      return { level: 'effect', pass: code === (check.expect_exit ?? 0), label: `command(${check.run})`, detail: `退出码 ${code}；${tail}` };
    }
  }
  if (check.kind === 'manual') {
    const evidence = check.evidence?.trim();
    return { level: 'effect', pass: evidence ? true : null, label: `manual(${check.what ?? ''})`, detail: evidence || '还没有填 evidence' };
  }
  throw new Error(`不认识的检查类型：${check.kind}`);
}

function judgeItem(results) {
  if (results.some((r) => r.level === 'wired' && r.pass === false)) return VERDICT.hollow;
  const effects = results.filter((r) => r.level === 'effect');
  if (effects.some((r) => r.pass === false)) return VERDICT.failed;
  if (effects.length === 0 || effects.some((r) => r.pass === null)) return VERDICT.unverified;
  return VERDICT.done;
}

function parseArgs(argv) {
  const [command, ledgerPath, ...rest] = argv;
  const options = { command, ledgerPath, root: null, run: false, json: false };
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--root') options.root = rest[(i += 1)];
    else if (rest[i] === '--run') options.run = true;
    else if (rest[i] === '--json') options.json = true;
    else throw new Error(`不认识的参数：${rest[i]}`);
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!['lint', 'check'].includes(options.command) || !options.ledgerPath) {
    console.error('用法：ledger.mjs lint <台账.json> | ledger.mjs check <台账.json> [--root 仓库目录] [--run] [--json]');
    process.exit(2);
  }
  const ledger = loadLedger(options.ledgerPath);
  const problems = lintLedger(ledger);
  if (options.command === 'lint') {
    for (const p of problems) console.log(`✗ ${p}`);
    console.log(problems.length ? `台账有 ${problems.length} 处不合格` : `台账合格，共 ${ledger.items.length} 条`);
    process.exit(problems.length ? 1 : 0);
  }
  const root = resolve(options.root ?? dirname(options.ledgerPath));
  const getCorpus = createCorpus(root, ledger);
  const report = ledger.items.filter((item) => item.status !== 'dropped').map((item) => {
    const results = (item.checks ?? []).map((check) => evaluateCheck(check, getCorpus, root, options.run));
    return { id: item.id, decision: item.decision, verdict: judgeItem(results), results };
  });
  if (options.json) {
    console.log(JSON.stringify({ lint_problems: problems, items: report }, null, 2));
  } else {
    for (const row of report) {
      console.log(`\n${row.id}　${row.verdict}　${row.decision}`);
      for (const r of row.results) console.log(`  ${r.pass === true ? '✓' : r.pass === false ? '✗' : '？'} [${r.level === 'wired' ? '接线' : '效果'}] ${r.label} — ${r.detail}`);
    }
    const counts = Object.values(VERDICT).map((v) => `${v} ${report.filter((r) => r.verdict === v).length}`).join(' / ');
    console.log(`\n合计：${counts}${problems.length ? `；台账另有 ${problems.length} 处不合格（先跑 lint）` : ''}`);
  }
  process.exit(report.every((r) => r.verdict === VERDICT.done) && problems.length === 0 ? 0 : 1);
}

try {
  main();
} catch (error) {
  console.error(`ledger.mjs 出错：${error.message}`);
  process.exit(2);
}
