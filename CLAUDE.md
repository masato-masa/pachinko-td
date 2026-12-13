# にゃんだまディフェンス（仮・pachinko-td）— このゲームの決まり

画面下のゴム（パチンコ＝スリングショット）を引いて離し、上から降りる敵を玉で倒す iOS 縦画面ゲーム。
仕様・UI 方針・未決事項は Vault: `Projects/pachinko-td.md`（`C:\claude\claude-obsidian`）。

- 修正したら `npm run deploy` で GitHub Pages に反映（`gh-pages` へ orphan commit）
- 開発中は音を出さない: **必ず `?mute` を付けて開く**
- 戦闘の核 `src/core/sim.ts` は純 TypeScript（描画・DOM に依存しない）。バランスは `npm run sim`（腕前別の自動プレイ）で測る
- 描画は PixiJS v8（`src/ui/battle.ts`、WebGL を強制）。メニューは React + Motion
- 絵は ChatGPT で生成した画像（2026-12-13 から。`public/art/`）。コードで描いた絵を本番に使わない
- 音も生成した音声ファイルを使う（`src/assets/sfx/*.wav`・`src/assets/bgm/*.mp3`）。WebAudio で合成した音は使わない。にゃんどく（masato-masa/nyandoku）の素材は流用してよい
- Claude Code Game Studios（Donchitos/Claude-Code-Game-Studios v1.3.0）を 2026-12-13 に取り込み済み。下はその決まり。作業はこのフォルダ（リポジトリの直下）で起動する（フックはここでしか動かない）
- 広告: リワード中心・数ステージごとのインタースティシャル・タイトル画面の下にバナー（戦闘中なし）。`?ads=sim` でリワードの動作確認

---

# Claude Code Game Studios -- Game Studio Agent Architecture

Indie game development managed through 49 coordinated Claude Code subagents.
Each agent owns a specific domain, enforcing separation of concerns and quality.

## Technology Stack

- **Engine**: Web (Vite 6; PixiJS ^8.0.0、メニューは React 19 + Motion、iOS は Capacitor 9)
- **Language**: TypeScript
- **Version Control**: Git with trunk-based development
- **Build System**: Vite — `npm run build`（プロジェクト自身のスクリプト。1 ファイル版は無い）
- **Asset Pipeline**: プロジェクト自身のもの。絵は `public/art/`・`public/cats/`、音は `src/assets/`（生成したファイル）

> **Note**: Engine-specialist agents exist for Godot, Unity, and Unreal with
> dedicated sub-specialists. Use the set matching your engine.

## Project Structure

@.claude/docs/directory-structure.md

## Engine Version Reference

<!-- ENGINE-REFERENCE-IMPORT: the line under this comment is engine-specific,
     and there is none until an engine is set. /setup-engine, the grow's record
     step and /project-settings (engine.name) write
     @docs/engine-reference/<engine>/VERSION.md here for the chosen engine. Skills
     that need the pinned version read that file on demand either way. -->
@docs/engine-reference/web/VERSION.md


## Technical Preferences

`project.yaml` at the repo root is the primary config store — engine, specialists,
naming, platform, performance, modes. Skills resolve it via `resolve_config`
(see `.claude/docs/config-resolution.md`).

`.claude/docs/technical-preferences.md` is the **legacy fallback**, read on demand
when a key is absent from `project.yaml`. It is not imported here: before
`/setup-engine` runs it is almost entirely `[TO BE CONFIGURED]` placeholders, and
after it runs `project.yaml` holds the real values.

## Coordination Rules

@.claude/docs/coordination-rules.md

## Collaboration Protocol

**User-driven collaboration, not autonomous execution.**
Every task follows: **Question -> Options -> Decision -> Draft -> Approval**

- Agents MUST ask "May I write this to [filepath]?" before using Write/Edit tools
  (exempt: `active.md` appends, agent memory, a subagent's new file at the path
  its orchestrating skill named; see `.claude/rules/agent-memory.md`)
- Agents MUST show drafts or summaries before requesting approval
- Multi-file changes require explicit approval for the full changeset
- No commits without user instruction
- A skipped or dismissed question is not an answer: act on nothing, re-ask in
  plain text and wait
- Started outside this file's folder? Warn first: hooks, deny rules and the
  ask-first mode load only when Claude Code starts here

See `docs/COLLABORATIVE-DESIGN-PRINCIPLE.md` for full protocol and examples.

> **First session?** Say "make me a game" (`/prototype`), or run `/start` to begin
> the guided onboarding flow.

## Coding Standards

@.claude/docs/coding-standards.md

## Context Management

Read `.claude/docs/context-management.md` on demand — it is a reference, not
session context. Two of its conventions are load-bearing and cited by name
elsewhere in the repo, so they are restated here rather than lost:

- **`production/session-state/active.md` is the session checkpoint.** The file is
  the memory, not the conversation. Read it first after any compaction, crash, or
  `/clear`.
- **Helpers in `.claude/scripts/` emit observations, never verdicts.** A script
  that scores or judges will eventually contradict a mode or override it cannot
  see. (Cited by `artifact-check.sh` and `adr-dep-graph.sh`.)
