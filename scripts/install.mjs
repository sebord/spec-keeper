#!/usr/bin/env node
// 把本仓库 skills/ 下的技能装进本机各个 AI 代理的技能目录。默认建链接（改源码立刻生效），失败时复制。
// 用法：node scripts/install.mjs [--target auto|claude|agents|cursor|gemini|all] [--mode link|copy] [--dry-run]
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = join(REPO_ROOT, 'skills');
const TARGET_HOMES = { claude: '.claude', agents: '.agents', cursor: '.cursor', gemini: '.gemini' };

function parseArgs(argv) {
  const options = { target: 'auto', mode: 'link', dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--target') options.target = argv[(i += 1)];
    else if (argv[i] === '--mode') options.mode = argv[(i += 1)];
    else if (argv[i] === '--dry-run') options.dryRun = true;
    else throw new Error(`不认识的参数：${argv[i]}`);
  }
  if (!['link', 'copy'].includes(options.mode)) throw new Error('--mode 只能是 link 或 copy');
  return options;
}

function pickTargets(target) {
  const names = Object.keys(TARGET_HOMES);
  if (target === 'all') return names;
  if (target === 'auto') return names.filter((n) => n === 'agents' || existsSync(join(homedir(), TARGET_HOMES[n])));
  if (!names.includes(target)) throw new Error(`--target 只能是 auto、all 或 ${names.join('、')}`);
  return [target];
}

function isSymlink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function installOne(source, destination, mode, dryRun) {
  if (existsSync(destination) && !isSymlink(destination)) {
    return `跳过 ${destination}：那里已有一个真实目录，请先自己确认并移走`;
  }
  if (dryRun) return `将${mode === 'link' ? '链接' : '复制'}到 ${destination}`;
  mkdirSync(dirname(destination), { recursive: true });
  if (isSymlink(destination)) rmSync(destination);
  if (mode === 'link') {
    try {
      symlinkSync(source, destination, process.platform === 'win32' ? 'junction' : 'dir');
      return `已链接 ${destination}`;
    } catch (error) {
      console.warn(`建链接失败（${error.code}），改为复制`);
    }
  }
  cpSync(source, destination, { recursive: true });
  return `已复制到 ${destination}`;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const skills = readdirSync(SKILLS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  for (const target of pickTargets(options.target)) {
    for (const skill of skills) {
      const destination = join(homedir(), TARGET_HOMES[target], 'skills', skill);
      console.log(installOne(join(SKILLS_DIR, skill), destination, options.mode, options.dryRun));
    }
  }
  console.log('完成。想让代理每次都先加载，把 rules/AGENTS.md 的内容贴进对应工具的全局规则文件。');
}

try {
  main();
} catch (error) {
  console.error(`安装出错：${error.message}`);
  process.exit(1);
}
