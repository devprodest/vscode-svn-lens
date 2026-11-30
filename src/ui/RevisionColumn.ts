import {
    DecorationOptions, DecorationRangeBehavior, Range,
    TextEditor, ThemeColor, window, env, workspace,
} from "vscode";
import { BlameInfo } from "../helpers/BlameInfo";
import { repoInfo } from "../helpers/RepoInfo";
import dayjs from 'dayjs';
import 'dayjs/plugin/localizedFormat';

import 'dayjs/locale/ru';
import 'dayjs/locale/de';
import 'dayjs/locale/fr';
import 'dayjs/locale/es';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/zh-tw';
import 'dayjs/locale/ja';
import 'dayjs/locale/ko';
import 'dayjs/locale/pt-br';
import 'dayjs/locale/it';
import 'dayjs/locale/pl';
import 'dayjs/locale/uk';
import 'dayjs/locale/cs';
import 'dayjs/locale/tr';
import 'dayjs/locale/nl';

try {
    let lang = env.language.toLowerCase();
    if (lang !== 'zh-cn' && lang !== 'zh-tw' && lang !== 'pt-br') {
        lang = lang.split('-')[0];
    }
    dayjs.locale(lang);
} catch { /* fallback to english */ }

export const revisionColumnDecoration = window.createTextEditorDecorationType({
    rangeBehavior: DecorationRangeBehavior.ClosedClosed,
    before: {
        margin: "0 1ch 0 1ch",
    },
});

const getColorForRevision = (rev: string): string => {
    let hash = 0;
    for (let i = 0; i < rev.length; i++) {
        hash = rev.charCodeAt(i) + ((hash << 5) - hash);
    }
    const h = Math.abs(hash) % 360;
    // 65% яркости и 60% насыщенности хорошо читаются в большинстве тем
    return `hsl(${h}, 60%, 65%)`;
};

export const renderRevisionColumn = (editor: TextEditor, lines: BlameInfo[], enabled: boolean): void => {
    if (!enabled || lines.length === 0) {
        editor.setDecorations(revisionColumnDecoration, []);
        return;
    }

    const format = workspace.getConfiguration().get<string>("svnlens.revisionColumn.format") ?? "${revision} • ${author} • ${date}";

    const strings = lines.map(info => {
        if (info.kind === "stub") return "—";
        if (info.kind === "uncommitted") return "Uncommitted changes";

        return format
            .replace(/\$\{\s*author\s*\}/g, info.author ?? "")
            .replace(/\$\{\s*date\s*\}/g, info.dateRaw ? dayjs(info.dateRaw).format('ll') : "")
            .replace(/\$\{\s*revision\s*\}/g, info.revision ?? "");
    });

    const maxLen = Math.max(...strings.map(s => s.length));

    let lastGroupKey = "";

    const decos: DecorationOptions[] = lines.map((info, i) => {
        let color: string | ThemeColor;
        let groupKey = "";

        if (info.kind === "stub") {
            color = new ThemeColor("disabledForeground");
            groupKey = "stub";
        } else if (info.kind === "uncommitted") {
            color = new ThemeColor("editorWarning.foreground");
            groupKey = "uncommitted";
        } else {
            color = getColorForRevision(info.revision!);
            groupKey = `rev:${info.revision}`;
        }

        // Скрываем текст, если это продолжение того же коммита
        let text = "";
        if (groupKey !== lastGroupKey) {
            text = strings[i];
            lastGroupKey = groupKey;
        }

        // Используем неразрывный пробел для выравнивания
        const padding = "\u00A0".repeat(Math.max(0, maxLen - text.length));
        const paddedText = text + padding + "\u00A0│";

        return {
            range: new Range(i, 0, i, 0),
            renderOptions: {
                before: {
                    contentText: paddedText,
                    color: color,
                    // fontWeight убран
                },
            },
        };
    });

    editor.setDecorations(revisionColumnDecoration, decos);
};

export const clearRevisionColumn = (editor: TextEditor): void => {
    editor.setDecorations(revisionColumnDecoration, []);
};