// ============================================================
//  OJ · 给已有题目补一份题解
//
//  新出的题，题解是跟题面、标准解一次要出来的（见 oj-prompts.ts 的
//  <solution_note> 分节）—— 一次请求比两次省，模型手里的上下文也更全。
//
//  这个文件只服务一种情况：**先于 solution_note 这个字段生成的老题**。
//  它们库里那一列是空的，详情页「标准解」那一栏会给个按钮，点了走这里。
//
//  写完直接落库：题解是稳定内容，同一道题没必要每次打开都重算一遍，
//  那纯粹是在烧 token。
// ============================================================

import { chatNonEmpty } from './llm.js';
import { extractTag, stripCodeFence } from './oj-parse.js';
import { buildSolutionNotePrompts } from './oj-prompts.js';
import { getProblem, updateProblem } from './oj-store.js';

/** 题解那一段的 token 上限。1200 字中文加上 LaTeX，4000 足够宽。 */
const NOTE_MAX_TOKENS = 4000;

export class OjNoteError extends Error {
    constructor(message: string, readonly status = 400) {
        super(message);
    }
}

/**
 * 让 AI 给这道题写一份题解，存进库并返回。
 *
 * `force` 为 false 时，已经有题解的题直接把旧的返回 —— 避免手滑重复点按钮
 * 白花一次调用；想重写的话前端会问一句再带 force 上来。
 */
export async function ensureSolutionNote(
    problemId: number,
    opts: { force?: boolean; signal?: AbortSignal } = {},
): Promise<{ solutionNote: string; generated: boolean }> {
    const problem = getProblem(problemId);
    if (!problem) throw new OjNoteError('题目不存在', 404);

    if (!opts.force && problem.solutionNote.trim()) {
        return { solutionNote: problem.solutionNote, generated: false };
    }
    if (!problem.solutionCode.trim()) {
        // 没有标准解就没什么可讲的 —— 这种题多半是生成到一半失败的
        throw new OjNoteError('这道题没有标准解，写不出题解');
    }

    const pair = buildSolutionNotePrompts({
        title: problem.title,
        statementMd: problem.statementMd,
        solutionCode: problem.solutionCode,
        timeLimitMs: problem.timeLimitMs,
    });

    const reply = await chatNonEmpty(
        [{ role: 'system', content: pair.system }, { role: 'user', content: pair.user }],
        // 温度压低：题解要的是把道理说准，不是文采
        { temperature: 0.4, maxTokens: NOTE_MAX_TOKENS, ...(opts.signal ? { signal: opts.signal } : {}) },
    );

    // 分节拿不到就退而用整段回复：模型偶尔会忘了贴标签，
    // 而它回的**内容**本身多半是好的，为一个标签重来一次不值得
    const note = (extractTag(reply, 'solution_note') ?? stripCodeFence(reply)).trim();
    if (!note) throw new OjNoteError('AI 没有写出题解内容，稍后再试或换一个模型', 502);

    updateProblem(problemId, { solutionNote: note });
    return { solutionNote: note, generated: true };
}
