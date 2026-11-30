import {
    DecorationOptions, DecorationRangeBehavior, OverviewRulerLane,
    Range, TextEditor, ThemeColor, window,
} from "vscode";
import { BlameInfo } from "../helpers/BlameInfo";

export type HighlightMode = "off" | "same-file" | "workspace";

export const commitHighlightDecoration = window.createTextEditorDecorationType({
    isWholeLine: true,
    rangeBehavior: DecorationRangeBehavior.ClosedClosed,
    backgroundColor: new ThemeColor("editor.selectionHighlightBackground"),
    overviewRulerColor: new ThemeColor("editorOverviewRuler.findMatchForeground"),
    overviewRulerLane: OverviewRulerLane.Right,
});

export const commitAnchorDecoration = window.createTextEditorDecorationType({
    isWholeLine: true,
    rangeBehavior: DecorationRangeBehavior.ClosedClosed,
    backgroundColor: new ThemeColor("editor.selectionHighlightBackground"),
    overviewRulerColor: new ThemeColor("editorOverviewRuler.findMatchForeground"),
    overviewRulerLane: OverviewRulerLane.Right,
});

export function clearCommitHighlight(editor: TextEditor): void {
    editor.setDecorations(commitHighlightDecoration, []);
    editor.setDecorations(commitAnchorDecoration, []);
}

export function renderCommitHighlight(editor: TextEditor, lines: BlameInfo[], revision: string | undefined, anchorLine: number = -1): void {
    if (!revision) {
        clearCommitHighlight(editor);
        return;
    }

    const anchorValid =
        anchorLine >= 0 && anchorLine < lines.length && lines[anchorLine].revision === revision;

    const others: DecorationOptions[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (anchorValid && i === anchorLine) continue;
        if (lines[i].revision === revision) others.push({ range: new Range(i, 0, i, 0) });
    }

    editor.setDecorations(commitHighlightDecoration, others);
    editor.setDecorations(
        commitAnchorDecoration,
        anchorValid ? [{ range: new Range(anchorLine, 0, anchorLine, 0) }] : [],
    );
}