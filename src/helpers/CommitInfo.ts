import { execFileSync } from "child_process";
import { ExtensionContext, Uri, MarkdownString, workspace } from "vscode";
import { xmlToObject } from '../utils';
import { repoInfo } from "./RepoInfo";
import * as logger from "./logger";
import { dataFormatter } from "./BlameInfo";

export { readCommitInfo, saveCommitInfo, loadCommitInfo, getCommitInfo };


type CommitInfo = {
    author: string;
    date: string;
    msg: string;
};

let commitsInfo: Record<string, CommitInfo> = {};

const saveCommitInfo = (context: ExtensionContext) =>
    context.globalState.update(repoInfo.uuid, commitsInfo);

const loadCommitInfo = (context: ExtensionContext) =>
    commitsInfo = context.globalState.get<Record<string, CommitInfo>>(repoInfo.uuid) ?? {};

const makeCommitInfoText = (rev: string, { author, date, msg }: CommitInfo): MarkdownString => {
    const space = "&nbsp;&nbsp;";
    const newline = `\n\n`;
    const separator = `${space}|${space}`;
    const line = `${newline}---${newline}`;

    const revisionInfo = `$(git-commit)${rev}`;
    const authorInfo = `$(account)${space}${author}`;
    const dateInfo = `${space}${date}`;
    const urlPart = repoInfo.url ? `${separator}[$(globe)](${repoInfo.url})` : "";

    const header = `${authorInfo},${dateInfo}${separator}${revisionInfo}${urlPart}`;
    return new MarkdownString(`[svn lens]${space}${header}${line}${msg}`, true);
};

const readCommitInfo = (rev: string, file: Uri) => {
    const rootPath = workspace.getWorkspaceFolder(file)?.uri.fsPath || ".";
    const filePath = workspace.asRelativePath(file, false);

    try {
        const stdout = execFileSync(
            "svn",
            ["log", "-r", rev, "--xml", filePath],
            { cwd: rootPath, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
        );
        const result = xmlToObject<any>(stdout);
        const entry = result?.log?.logentry;

        commitsInfo[rev] = {
            author: entry?.author?._text ?? "",
            date: entry?.date?._text ? dataFormatter(entry.date._text) : "",
            msg: entry?.msg?._text ?? "",
        };
    } catch (e) {
        // Кэшируем фолбэк, чтобы не пытаться заново на каждый ховер
        logger.error(`svn log -r ${rev} failed`, e);
        commitsInfo[rev] = { author: "", date: "", msg: "Failed to load commit info" };
    }
};

const getCommitInfo = (
    context: ExtensionContext,
    rev: string | undefined,
    file: Uri,
): MarkdownString | string => {
    if (!rev) return "Uncommitted changes";

    if (commitsInfo[rev] === undefined) {
        logger.log("read info", rev);
        readCommitInfo(rev, file);
        saveCommitInfo(context);
    }
    return makeCommitInfoText(rev, commitsInfo[rev]);
};