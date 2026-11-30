import { execFile } from "child_process";
import {
    ThemeColor, workspace, ExtensionContext, window, commands, languages,
    Range, DecorationOptions, TextEditor, Uri, Disposable,
} from 'vscode';
import { getCommitInfo, prefetchCommitInfo, invalidateCommitCache } from "./helpers/CommitInfo";
import {
    BlameInfo, blameLines, updateBlameInfo, setBlameFormat,
    hasBlameFor, formatBlameLine, invalidateBlameCache, getCurrentFileName,
} from "./helpers/BlameInfo";
import { fileExists, isBinaryFile } from './helpers/FShelper';
import { clearRevisionColumn, renderRevisionColumn } from "./ui/RevisionColumn";
import { clearCommitHighlight, renderCommitHighlight } from "./ui/CommitHighlight";
import { RevisionCodeLensProvider } from "./providers/RevisionCodeLensProvider";
import * as logger from "./helpers/logger";

const svnBlameDecoration = window.createTextEditorDecorationType({});
const COLUMN_STATE_KEY = "svnlens.revisionColumn.enabled";

let columnEnabled = false;
let codeLensProvider: RevisionCodeLensProvider | undefined;
let selectionTimer: NodeJS.Timeout | undefined;
const lastRenderedLine = new Map<string, number>();

const getConfig = () => {
    setBlameFormat(
        workspace.getConfiguration().get<string>("svnlens.currentLine.format"),
        workspace.getConfiguration().get<string>("svnlens.currentLine.dateFormat"),
    );
};

const getDebounceMs = () => workspace.getConfiguration().get<number>("svnlens.debounceMs") ?? 100;

const colorForLine = (info: BlameInfo): ThemeColor => {
    if (info.kind === "stub") return new ThemeColor("disabledForeground");
    if (info.kind === "uncommitted") return new ThemeColor("editorWarning.foreground");
    return new ThemeColor("editorLineNumber.foreground");
};

const buildDecorations = (context: ExtensionContext, editor: TextEditor, lines: BlameInfo[]): DecorationOptions[] => {
    if (editor.document.isDirty) return [];
    if (!fileExists(editor.document.uri) || isBinaryFile(editor.document.uri)) return [];
    if (lines.length === 0) return [];

    const path = editor.document.uri;
    const seen = new Set<number>();
    const options: DecorationOptions[] = [];

    for (const sel of editor.selections) {
        const line = sel.active.line;
        if (seen.has(line)) continue;
        seen.add(line);
        if (line < 0 || line >= lines.length) continue;

        const info = lines[line];
        options.push({
            renderOptions: {
                after: {
                    contentText: formatBlameLine(info),
                    color: colorForLine(info),
                    margin: "0 0 0 2rem",
                },
            },
            hoverMessage: getCommitInfo(context, info.revision, path),
            range: new Range(line, Number.MAX_VALUE, line, Number.MAX_VALUE),
        });
    }
    return options;
};

const applyFor = (context: ExtensionContext, editor: TextEditor) => {
    if (!editor) return;
    const doc = editor.document;

    // Защита от отрисовки чужих данных
    if (!fileExists(doc.uri) || isBinaryFile(doc.uri) || doc.isDirty || getCurrentFileName() !== doc.uri.fsPath) {
        editor.setDecorations(svnBlameDecoration, []);
        clearRevisionColumn(editor);
        clearCommitHighlight(editor);
        return;
    }

    editor.setDecorations(svnBlameDecoration, buildDecorations(context, editor, blameLines));
    renderRevisionColumn(editor, blameLines, columnEnabled);

    if (!columnEnabled) {
        clearCommitHighlight(editor);
        return;
    }

    const activeLine = editor.selection.active.line;
    const rev = blameLines[activeLine]?.revision;
    if (!rev) {
        clearCommitHighlight(editor);
    } else {
        renderCommitHighlight(editor, blameLines, rev, activeLine);
    }
};

const setColumnState = async (context: ExtensionContext, enabled: boolean) => {
    columnEnabled = enabled;
    await context.workspaceState.update(COLUMN_STATE_KEY, enabled);
    for (const editor of window.visibleTextEditors) {
        applyFor(context, editor);
    }
    codeLensProvider?.refresh();
};

const refresh = async (context: ExtensionContext, editor: TextEditor, force = false) => {
    if (!editor) return;
    const doc = editor.document;

    if (!fileExists(doc.uri) || isBinaryFile(doc.uri) || doc.isDirty) {
        editor.setDecorations(svnBlameDecoration, []);
        clearRevisionColumn(editor);
        clearCommitHighlight(editor);
        return;
    }

    const cached = !force && hasBlameFor(doc.uri) && blameLines.length > 0 && getCurrentFileName() === doc.uri.fsPath;
    let status: Disposable | undefined;
    if (!cached) status = window.setStatusBarMessage("$(sync~spin) SVN Lens: loading blame…");

    try {
        const lines = await updateBlameInfo(context, doc, force);
        if (lines === null) {
            editor.setDecorations(svnBlameDecoration, []);
            clearRevisionColumn(editor);
            clearCommitHighlight(editor);
            codeLensProvider?.refresh();
            return;
        }
        applyFor(context, editor);
        codeLensProvider?.refresh();

        const revs = [...new Set(lines.map(l => l.revision).filter((r): r is string => !!r))];
        if (revs.length > 0) prefetchCommitInfo(context, doc.uri, revs);
    } finally {
        status?.dispose();
    }
};

const handleSelectionChange = async (context: ExtensionContext, editor: TextEditor) => {
    const doc = editor.document;
    if (!fileExists(doc.uri) || isBinaryFile(doc.uri)) return;
    if (doc.isDirty) {
        editor.setDecorations(svnBlameDecoration, []);
        clearRevisionColumn(editor);
        clearCommitHighlight(editor);
        return;
    }

    const activeLine = editor.selection.active.line;
    const key = doc.uri.fsPath;
    
    if (lastRenderedLine.get(key) === activeLine && blameLines.length > 0 && getCurrentFileName() === doc.uri.fsPath) {
        return;
    }
    lastRenderedLine.set(key, activeLine);

    if (blameLines.length === 0 || getCurrentFileName() !== doc.uri.fsPath) {
        await refresh(context, editor);
    } else {
        applyFor(context, editor);
    }
};

export const activate = (context: ExtensionContext) => {
    logger.activateLogger(context, 'SVN Lens');
    getConfig();

    columnEnabled = context.workspaceState.get<boolean>(COLUMN_STATE_KEY) ?? workspace.getConfiguration().get<boolean>("svnlens.revisionColumn.enabled") ?? false;

    execFile("svn", ["--version", "--quiet", "--non-interactive"], (err: Error | null) => {
        if (!err) return;
        logger.error("svn not found in PATH", err);
        window.showWarningMessage(
            "SVN Lens: команда `svn` не найдена в PATH. Расширение не будет работать.",
            "Как установить",
        ).then(choice => {
            if (choice === "Как установить") {
                commands.executeCommand("vscode.open", "https://subversion.apache.org/packages.html");
            }
        });
    });

    codeLensProvider = new RevisionCodeLensProvider(
        () => columnEnabled,
        (uri: Uri) => hasBlameFor(uri),
    );

    context.subscriptions.push(
        svnBlameDecoration,
        languages.registerCodeLensProvider({ scheme: 'file' }, codeLensProvider),

        commands.registerCommand('svnlens.updateBlame', async () => {
            if (window.activeTextEditor) await refresh(context, window.activeTextEditor, true);
        }),

        commands.registerCommand('svnlens.toggleRevisionColumn', async () => {
            await setColumnState(context, !columnEnabled);
        }),

        workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration("svnlens.currentLine.format") || e.affectsConfiguration("svnlens.currentLine.dateFormat")) {
                getConfig();
                invalidateBlameCache(context);
                invalidateCommitCache(context);
                for (const editor of window.visibleTextEditors) void refresh(context, editor, true);
            }
            if (e.affectsConfiguration("svnlens.revisionColumn.format")) {
                for (const editor of window.visibleTextEditors) applyFor(context, editor);
            }
            if (e.affectsConfiguration("svnlens.revisionColumn.enabled")) {
                void setColumnState(context, workspace.getConfiguration().get<boolean>("svnlens.revisionColumn.enabled") ?? false);
            }
        }),

        window.onDidChangeActiveTextEditor(async (editor) => {
            if (editor) await refresh(context, editor);
        }),

        workspace.onDidChangeTextDocument(ev => {
            if (ev.contentChanges.length > 0 && ev.document.isDirty) {
                const editor = window.visibleTextEditors.find(e => e.document === ev.document);
                if (editor) {
                    editor.setDecorations(svnBlameDecoration, []);
                    clearRevisionColumn(editor);
                    clearCommitHighlight(editor);
                }
            }
        }),

        workspace.onDidSaveTextDocument(async (document) => {
            const editor = window.visibleTextEditors.find(e => e.document === document);
            if (editor) await refresh(context, editor, true);
        }),

        window.onDidChangeTextEditorSelection((ev) => {
            const editor = ev.textEditor;
            if (selectionTimer) clearTimeout(selectionTimer);
            const delay = getDebounceMs();
            if (delay <= 0) {
                void handleSelectionChange(context, editor);
            } else {
                selectionTimer = setTimeout(() => { void handleSelectionChange(context, editor); }, delay);
            }
        }),
    );
};

export const deactivate = () => {
    if (selectionTimer) clearTimeout(selectionTimer);
};