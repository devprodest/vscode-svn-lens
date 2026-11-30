import { execFile, execFileSync } from "child_process";
import { promisify } from "util";
import { ExtensionContext, Uri, MarkdownString, workspace } from "vscode";
import { xmlToObject } from '../utils';
import { repoInfo } from "./RepoInfo";
import * as logger from "./logger";
import { dataFormatter } from "./BlameInfo";

const execFileAsync = promisify(execFile);

export type CommitInfo = {
    author: string;
    dateRaw: string;
    msg: string;
};

const commitsInfo: Record<string, Record<string, CommitInfo>> = {};
const loadedUuids = new Set<string>();
const pendingRevs = new Set<string>();
let saveTimer: NodeJS.Timeout | undefined;

const scheduleSave = (context: ExtensionContext) => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        for (const uuid of Object.keys(commitsInfo)) {
            void context.globalState.update(uuid, commitsInfo[uuid]);
        }
    }, 1000);
};

export const loadCommitInfo = (context: ExtensionContext, uuid: string) => {
    if (loadedUuids.has(uuid)) return;
    const stored = context.globalState.get<Record<string, CommitInfo>>(uuid);
    commitsInfo[uuid] = stored ?? {};
    loadedUuids.add(uuid);
};

export const saveCommitInfo = (context: ExtensionContext, uuid: string) => {
    if (commitsInfo[uuid]) scheduleSave(context);
};

export const invalidateCommitCache = (context: ExtensionContext) => {
    for (const uuid of Object.keys(commitsInfo)) {
        delete commitsInfo[uuid];
        void context.globalState.update(uuid, {});
    }
    loadedUuids.clear();
    pendingRevs.clear();
    logger.log("Commit cache invalidated");
};

export const makeCommitInfoText = (rev: string, info: CommitInfo): MarkdownString => {
    const space = "&nbsp;&nbsp;";
    const newline = `\n\n`;
    const separator = `${space}|${space}`;
    const line = `${newline}---${newline}`;

    const revisionInfo = `$(git-commit)${rev}`;
    const authorInfo = `$(account)${space}${info.author}`;
    const dateInfo = `${space}${dataFormatter(info.dateRaw)}`;
    const urlPart = repoInfo.url ? `${separator}[$(globe)](${repoInfo.url})` : "";

    const header = `${authorInfo},${dateInfo}${separator}${revisionInfo}${urlPart}`;
    return new MarkdownString(`[svn lens]${space}${header}${line}${info.msg}`, true);
};

const readCommitInfoSync = (rev: string, file: Uri, uuid: string): CommitInfo => {
    const rootPath = workspace.getWorkspaceFolder(file)?.uri.fsPath || ".";
    const filePath = workspace.asRelativePath(file, false);

    try {
        const stdout = execFileSync(
            "svn",
            ["log", "-r", rev, "--xml", "--non-interactive", filePath],
            { cwd: rootPath, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
        );
        const entry = xmlToObject<any>(stdout)?.log?.logentry;
        const info: CommitInfo = {
            author: entry?.author?._text ?? "",
            dateRaw: entry?.date?._text ?? "",
            msg: entry?.msg?._text ?? "",
        };
        commitsInfo[uuid] = commitsInfo[uuid] || {};
        commitsInfo[uuid][rev] = info;
        return info;
    } catch (e) {
        logger.error(`svn log -r ${rev} failed (sync)`, e);
        const fallback: CommitInfo = { author: "", dateRaw: "", msg: "Failed to load commit info" };
        commitsInfo[uuid] = commitsInfo[uuid] || {};
        commitsInfo[uuid][rev] = fallback;
        return fallback;
    }
};

export const prefetchCommitInfo = (context: ExtensionContext, file: Uri, revisions: string[]): void => {
    const uuid = repoInfo.uuid;
    if (!uuid) return;

    loadCommitInfo(context, uuid);

    const unique = [...new Set(revisions)].filter(r => r && !commitsInfo[uuid]?.[r]);
    if (unique.length === 0) return;

    const rootPath = workspace.getWorkspaceFolder(file)?.uri.fsPath || ".";
    const filePath = workspace.asRelativePath(file, false);

    logger.log(`prefetching ${unique.length} commits`);

    let dirty = false;

    for (const rev of unique) {
        const key = `${uuid}:${rev}`;
        if (pendingRevs.has(key)) continue;
        pendingRevs.add(key);

        execFileAsync(
            "svn",
            ["log", "-r", rev, "--xml", "--non-interactive", filePath],
            { cwd: rootPath, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
        )
            .then(({ stdout }) => {
                const entry = xmlToObject<any>(stdout)?.log?.logentry;
                commitsInfo[uuid] = commitsInfo[uuid] || {};
                commitsInfo[uuid][rev] = {
                    author: entry?.author?._text ?? "",
                    dateRaw: entry?.date?._text ?? "",
                    msg: entry?.msg?._text ?? "",
                };
                dirty = true;
            })
            .catch(e => logger.error(`prefetch svn log -r ${rev} failed`, e))
            .finally(() => {
                pendingRevs.delete(key);
                if (dirty) saveCommitInfo(context, uuid);
            });
    }
};

export const getCommitData = (uuid: string, rev: string): CommitInfo | undefined => {
    if (!uuid) return undefined;
    return commitsInfo[uuid]?.[rev];
};

export const getCommitInfo = (context: ExtensionContext, rev: string | undefined, file: Uri): MarkdownString | string => {
    if (!rev) return "Uncommitted changes";

    const uuid = repoInfo.uuid;
    if (!uuid) return "No repository info";

    loadCommitInfo(context, uuid);

    let info = commitsInfo[uuid]?.[rev];
    if (!info) {
        info = readCommitInfoSync(rev, file, uuid);
        saveCommitInfo(context, uuid);
    }
    return makeCommitInfoText(rev, info);
};