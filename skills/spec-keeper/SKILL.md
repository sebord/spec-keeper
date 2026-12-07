---
name: spec-keeper
description: Use when writing a design/plan/spec that an AI coding agent will implement, when implementing code from an existing spec or design doc, or when reviewing whether code matches its spec. Forces every decision to carry a three-level definition of done (exists / wired / real effect), keeps a machine-checkable ledger, and requires real-effect evidence instead of "it compiles and tests pass". Triggers on 写方案、设计文档、执行文档、按方案开发、方案遵循、走偏、验收、做完的定义、需求台账、有壳无实、spec, plan, design doc, acceptance criteria, definition of done, spec drift.
---

# spec-keeper：让代码不偏离方案

> 下文路径都相对于本文件所在目录。命令里的 `$SKILL` 指本目录的绝对路径。

## 它解决什么问题

AI 代理拿着方案写代码，常见的结果是：表建了、接口有了、测试全过，但表里没有数据，内容是模板拼的，新决定被旧文档盖掉。原因不在模型不认真，而在三件事：

1. 方案只写了要什么，没写怎么算做完。
2. 测试由写代码的一方自己定，只测能不能跑，不测效果。
3. 没有一份短的、逐条可核对的清单，方案散在很多文档里。

本技能把这三件事补上。它不能让代理不走偏，但能让走偏在当场被发现。

## 三种用法

| 你在做什么 | 必读 | 产出 |
|---|---|---|
| **写方案**（或补全别人写的方案） | `references/spec-template.md`、`references/done-definition.md` | 方案正文 + 一份台账 `<方案名>.ledger.json` |
| **按方案写代码** | `references/execution-protocol.md`、`references/failure-patterns.md` | 代码 + 台账里每条的证据 |
| **验收**（最好换一个代理或模型来做） | `references/verification-protocol.md` | 逐条判定的验收报告 |

## 七条硬规则

1. **每个决定一行台账。** 有编号，有三层「做完的定义」：存在、接线、效果。写法见 `references/done-definition.md`。
2. **「效果」必须能在真实输入下观察到。** 「编译通过」「测试通过」「不报错」不算效果。
3. **新决定要写明它取代了哪条旧决定。** 被取代的旧条目标为 `dropped`，不许留着。
4. **开工前先列出这次任务涉及哪几条台账**，并用自己的话复述每条的效果要求。列不出来就先不要写代码。
5. **不许用占位内容冒充实现。** 模板拼出来的数据、写死的默认值、只为某一个样例调的规则，都要在台账里如实标成「未做到」。
6. **不许另起一套。** 方案指定了数据来源或交互位置，就用它；觉得方案不对，先提出来改方案，再改代码。
7. **写代码的一方不给自己验收。** 效果检查由台账里事先写好的命令或步骤来做，最好换一个代理执行。

## 台账工具

```bash
node $SKILL/scripts/ledger.mjs lint  <台账.json>                # 台账写得合不合格
node $SKILL/scripts/ledger.mjs check <台账.json> --root <仓库>   # 接线检查：表有没有写入方、函数有没有调用方……
node $SKILL/scripts/ledger.mjs check <台账.json> --root <仓库> --run   # 连效果命令一起跑
```

- 只依赖 Node 18 以上的标准库。
- `check` 对每条给出四种判定之一：**做到**、**有壳无实**（东西在，但没接上）、**未验效果**（接上了，效果没有证据）、**失败**。
- 只要有一条不是「做到」，退出码就是 1。
- 台账格式见 `templates/ledger.example.json`。

## 这些检查抓得到什么，抓不到什么

抓得到：建了表没有代码往里插入记录、写了函数没人调、接口只有一端、该删的旧实现还在、效果命令失败、效果没有证据。

抓不到：效果命令本身写得太松。所以效果检查要在写方案时定，并由人或另一个模型过目。
