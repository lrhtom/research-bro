// OJ 里所有 Markdown 的渲染出口：题面和题解都走这里。
//
// 三层：marked 转 HTML（含 KaTeX 公式）→ DOMPurify 洗一遍 → 把 ```mermaid
// 代码块换成真正的图。渲染在 lib/oj-markdown.ts，画图复用记忆卡那套
// lib/diagrams.ts —— 两边的图长得一模一样，也不用再养第二份 mermaid 配置。
//
// 为什么题面和题解共用一个组件：题面里的公式和题解里的公式必须长得一样，
// 分两套渲染早晚会漂移成两种排版。

import { useEffect, useRef, useState } from 'react';
import { renderDiagrams } from '@/lib/diagrams';
import { renderStatement } from '@/lib/oj-markdown';

interface Props {
    md: string;
    className?: string;
    /** 还没渲染完时显示的字 */
    loadingText?: string;
}

export default function OjMarkdown({ md, className = 'oj-statement', loadingText = '正在渲染…' }: Props) {
    const [html, setHtml] = useState('');
    const [pending, setPending] = useState(true);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // 组件卸载、或者 md 换了一份之后，上一次那个还没回来的渲染结果就作废了。
        // 不拦的话切题时会出现「新题面闪一下又被旧题面盖回去」——
        // 两次渲染的耗时不一样（第一次要连 KaTeX 一起装），后发的可能先到。
        let alive = true;
        setPending(true);
        void renderStatement(md)
            .then((h) => { if (alive) { setHtml(h); setPending(false); } })
            .catch(() => { if (alive) { setHtml(''); setPending(false); } });
        return () => { alive = false; };
    }, [md]);

    // 画图跟着 html 走：React 每次改 innerHTML 都会把上一轮画好的 SVG 冲掉，
    // 所以内容变一次就得重画一次。
    useEffect(() => {
        const el = ref.current;
        if (el && html) void renderDiagrams(el);
    }, [html]);

    if (pending && !html) {
        return <div className={className + ' is-loading'}><i className="fas fa-spinner fa-spin" /> {loadingText}</div>;
    }

    // 已经过 DOMPurify 洗过（含 MathML 白名单），见 lib/oj-markdown.ts
    return <div ref={ref} className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
