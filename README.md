# spec-keeper · 方案遵循

给 AI 编码代理用的技能：让它写的代码不偏离方案。

English: a skill for AI coding agents that keeps implementation faithful to the spec. Every decision carries a three-level definition of done (exists / wired / real effect), lives in a machine-checkable ledger, and needs real-effect evidence rather than "it compiles and tests pass".

## 它解决什么

代理拿着方案写代码，常见的结果是表建了、接口有了、测试全过，但表里没有数据，内容是模板拼的，新决定被旧文档盖掉。本技能做三件事：

1. **写方案时**：要求写清背景与问题、具体做法、每个决定的三层「做完的定义」和验收规则。
2. **写代码时**：开工前列出涉及的条目并复述效果要求，不许用占位内容冒充实现，不许另起一套。
3. **验收时**：用台账工具查接线（表有没有代码往里插入记录、函数有没有人调、旧实现删没删），并要求真实效果的证据。

它不能让代理不走偏，但能让走偏当场被发现。

## 安装

```bash
git clone https://github.com/sebord/spec-keeper.git
cd spec-keeper
node scripts/install.mjs            # 自动装进本机已有的 Claude Code / Codex / Cursor / Gemini 技能目录
node scripts/install.mjs --dry-run  # 只看会做什么
```

默认建链接，改源码立刻生效；加 `--mode copy` 改为复制。需要 Node 18 以上。

想让代理每次都先加载，把 `rules/AGENTS.md` 的内容贴进对应工具的全局规则文件（例如 `~/.claude/CLAUDE.md`、`~/.codex/AGENTS.md`）。

## 怎么用

对代理说其中一句即可：

- 「用 spec-keeper 帮我把这个需求写成方案和台账。」
- 「按这份方案和台账实现，开工前先列出涉及的条目。」
- 「用 spec-keeper 验收这个仓库，只看方案、台账和代码。」（最好换一个代理或模型来做）

台账工具也可以直接跑：

```bash
node skills/spec-keeper/scripts/ledger.mjs lint  my.ledger.json
node skills/spec-keeper/scripts/ledger.mjs check my.ledger.json --root /path/to/repo
node skills/spec-keeper/scripts/ledger.mjs check my.ledger.json --root /path/to/repo --run
```

`check` 对每条给出四种判定：做到、有壳无实、未验效果、失败。台账格式见 `skills/spec-keeper/templates/ledger.example.json`。

## 目录

```
skills/spec-keeper/
  SKILL.md                         入口：三种用法和七条硬规则
  references/spec-template.md      方案模板
  references/done-definition.md    三层做完的定义，效果怎么写
  references/execution-protocol.md 按方案写代码的流程
  references/verification-protocol.md 验收流程和报告格式
  references/failure-patterns.md   八种常见的走偏方式
  templates/ledger.example.json    台账示例
  scripts/ledger.mjs               台账工具
rules/AGENTS.md                    可选的常驻规则
scripts/install.mjs                安装脚本
```

## 局限

- 接线检查靠文本匹配，认得 SQL 的表读写、函数引用和字符串引用；框架生成的访问代码它看不到，这种情况用 `string_referenced` 或 `command` 检查补。
- 效果检查的质量取决于方案里怎么写。写得太松，工具照样会放行。

## 许可

MIT
