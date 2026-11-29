import { execFile } from "child_process";
import {
    ThemeColor, workspace, ExtensionContext, window, commands,
    Range, DecorationOptions, TextEditor,
} from 'vscode';
import { getCommitInfo } from "./helpers/CommitInfo";
import {
    BlameInfo, blameLines, updateBlameInfo, setBlameFormat,
} from "./helpers/BlameInfo";
import { fileExists, isBinaryFile } from './helpers/FShelper';
import * as logger from "./helpers/logger";


const svnBlameDecoration = window.createTextEditorDecorationType({});

const getConfig = () => {
    setBlameFormat(
        workspace.getConfiguration().get<string>("svnlens.currentLine.format"),
        workspace.getConfiguration().get<string>("svnlens.currentLine.dateFormat"),
    );
};

const colorForLine = (info: BlameInfo): ThemeColor => {
    if (info.stub) return new ThemeColor("disabledForeground");
    if (!info.revision) return new ThemeColor("editorWarning.foreground");
    return new ThemeColor("editorLineNumber.foreground");
};

const buildDecorations = (
    context: ExtensionContext,
    editor: TextEditor,
    lines: BlameInfo[],
): DecorationOptions[] => {
    if (editor.document.isDirty) return [];
    if (!fileExists(editor.document.uri)) return [];
    if (isBinaryFile(editor.document.uri)) return [];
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
                    contentText: info.text,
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

const refresh = async (context: ExtensionContext, editor: TextEditor, force = false) => {
    if (!editor) return;
    const doc = editor.document;

    if (!fileExists(doc.uri) || isBinaryFile(doc.uri) || doc.isDirty) {
        editor.setDecorations(svnBlameDecoration, []);
        return;
    }

    const lines = await updateBlameInfo(context, doc, force);
    if (lines === null) {
        editor.setDecorations(svnBlameDecoration, []);
        return;
    }
    editor.setDecorations(svnBlameDecoration, buildDecorations(context, editor, lines));
};

export function activate(context: ExtensionContext) {
    logger.activateLogger(context, 'SVN Lens');
    getConfig();

    // Проверка наличия svn в PATH (не блокирует activate)
    execFile("svn", ["--version", "--quiet"], (err: Error | null) => {
        if (!err) return;
        logger.error("svn not found in PATH", err);
        window.showWarningMessage(
            "SVN Lens: команда `svn` не найдена в PATH. Расширение не будет работать.",
            "Как установить"
        ).then(choice => {
            if (choice === "Как установить") {
                commands.executeCommand(
                    "vscode.open",
                    "https://subversion.apache.org/packages.html",
                );
            }
        });
    });

    context.subscriptions.push(
        svnBlameDecoration,

        commands.registerCommand('svnlens.updateBlame', async () => {
            if (window.activeTextEditor) {
                await refresh(context, window.activeTextEditor, true);
            }
        }),

        workspace.onDidChangeConfiguration(() => {
            getConfig();
            const editor = window.activeTextEditor;
            if (editor) {
                editor.setDecorations(
                    svnBlameDecoration,
                    buildDecorations(context, editor, blameLines),
                );
            }
        }),

        window.onDidChangeActiveTextEditor(async (editor) => {
            if (!editor) return;
            await refresh(context, editor);
        }),

        // Файл стал dirty — мгновенно убираем декорации
        workspace.onDidChangeTextDocument(ev => {
            if (ev.contentChanges.length > 0 && ev.document.isDirty) {
                const editor = window.visibleTextEditors.find(e => e.document === ev.document);
                editor?.setDecorations(svnBlameDecoration, []);
            }
        }),

        // После сохранения — обновляемся (заменили setTimeout-костыль)
        workspace.onDidSaveTextDocument(async (document) => {
            const editor = window.visibleTextEditors.find(e => e.document === document);
            if (editor) await refresh(context, editor, true);
        }),

        window.onDidChangeTextEditorSelection(async (ev) => {
            const editor = ev.textEditor;
            const doc = editor.document;

            if (!fileExists(doc.uri) || isBinaryFile(doc.uri)) return;
            if (doc.isDirty) {
                editor.setDecorations(svnBlameDecoration, []);
                return;
            }
            if (blameLines.length === 0) {
                await refresh(context, editor);
            } else {
                editor.setDecorations(
                    svnBlameDecoration,
                    buildDecorations(context, editor, blameLines),
                );
            }
        }),
    );
}

export function deactivate() {}