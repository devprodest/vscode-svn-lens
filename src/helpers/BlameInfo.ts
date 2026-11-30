import { execFile } from "child_process";
import { promisify } from "util";
import { statSync } from "fs";
import { ExtensionContext, TextDocument, Uri, workspace } from "vscode";
import { xmlToObject } from '../utils';
import { updateRepoInfo, repoInfo } from "./RepoInfo";
import { fileExists, isBinaryFile } from "./FShelper";
import * as logger from "./logger";
import dayjs from 'dayjs';
import localizedFormat from 'dayjs/plugin/localizedFormat';

const execFileAsync = promisify(execFile);
dayjs.extend(localizedFormat);

export type BlameKind = "committed" | "uncommitted" | "stub";

export type BlameInfo = {
    kind: BlameKind;
    author?: string;
    dateRaw?: string;
    revision?: string;
};

const CACHE_STATE_KEY = "svnlens.blameCache.v1";
const CACHE_MAX_ENTRIES = 200;

type CacheEntry = { mtime: number; uuid: string; lines: BlameInfo[] };

let formatStr = "${author}, ${date} • ⧟r${revision}";
let dateFormat = "ll";
export let blameLines: BlameInfo[] = [];
let currentFileKey = "";
let lastFailedKey = "";
let updateGen = 0;

const blameCache = new Map<string, CacheEntry>();
let cacheLoaded = false;
let saveTimer: NodeJS.Timeout | undefined;

export const setBlameFormat = (text: string | undefined, date: string | undefined) => {
    dateFormat = date ?? "ll";
    formatStr = text ?? "${author}, ${date} • ⧟r${revision}";
};

export const dataFormatter = (raw?: string): string =>
    raw ? dayjs(raw).format(dateFormat) : "";

export const formatBlameLine = (info: BlameInfo, format: string = formatStr, df: string = dateFormat, stubText: string = "Last empty line is missing from blame"): string => {
    if (info.kind === "uncommitted") return "Uncommitted changes";
    if (info.kind === "stub") return stubText;
    const date = info.dateRaw ? dayjs(info.dateRaw).format(df) : "";
    return format
        .replace(/\$\{\s*author\s*\}/g, info.author ?? "")
        .replace(/\$\{\s*date\s*\}/g, date)
        .replace(/\$\{\s*revision\s*\}/g, info.revision ?? "");
};

const loadCache = (context: ExtensionContext) => {
    if (cacheLoaded) return;
    cacheLoaded = true;
    const arr = context.globalState.get<Array<[string, CacheEntry]>>(CACHE_STATE_KEY) ?? [];
    for (const [k, v] of arr) blameCache.set(k, v);
    logger.log(`blame cache loaded (${blameCache.size} entries)`);
};

const persistCache = (context: ExtensionContext) => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        const arr = Array.from(blameCache.entries());
        void context.globalState.update(CACHE_STATE_KEY, arr);
    }, 2000);
};

const evictIfNeeded = () => {
    if (blameCache.size <= CACHE_MAX_ENTRIES) return;
    const sorted = [...blameCache.entries()].sort((a, b) => a[1].mtime - b[1].mtime);
    const drop = sorted.slice(0, blameCache.size - CACHE_MAX_ENTRIES);
    for (const [k] of drop) blameCache.delete(k);
    logger.log(`blame cache evicted ${drop.length} entries`);
};

export const hasBlameFor = (uri: Uri): boolean => blameCache.has(uri.fsPath);

export const getCachedBlameLines = (uri: Uri): { uuid: string; lines: BlameInfo[] } | null => {
    const entry = blameCache.get(uri.fsPath);
    return entry ? { uuid: entry.uuid, lines: entry.lines } : null;
};

export const getCurrentFileName = (): string => currentFileKey;

export const invalidateBlameCache = (context: ExtensionContext) => {
    blameCache.clear();
    void context.globalState.update(CACHE_STATE_KEY, []);
    blameLines = [];
    currentFileKey = "";
    lastFailedKey = "";
    logger.log("Blame cache invalidated");
};

export const resetFileName = () => {
    currentFileKey = "";
    lastFailedKey = "";
};

export const resetBlameInfo = () => {
    blameLines = [];
    currentFileKey = "";
    lastFailedKey = "";
};

export const updateBlameInfo = async (context: ExtensionContext, document: TextDocument, force = false): Promise<BlameInfo[] | null> => {
    const file = document.uri;
    const fileKey = file.fsPath;

    // Сбрасываем старые данные, если сменился файл, чтобы не рисовать чужой блэйм
    if (fileKey !== currentFileKey) {
        blameLines = [];
    }

    if (!fileExists(file) || isBinaryFile(file)) {
        resetBlameInfo();
        return null;
    }

    loadCache(context);

    if (!force && (fileKey === currentFileKey || fileKey === lastFailedKey)) {
        return blameLines;
    }

    const myGen = ++updateGen;
    currentFileKey = fileKey;

    const relativePath = workspace.asRelativePath(file, false);
    const rootPath = workspace.getWorkspaceFolder(file)?.uri.fsPath || ".";
    updateRepoInfo(relativePath, rootPath, context);

    if (!force) {
        try {
            const mtime = statSync(fileKey).mtimeMs;
            const cached = blameCache.get(fileKey);
            if (cached && cached.uuid === repoInfo.uuid && cached.mtime === mtime) {
                logger.log("blame cache hit", relativePath);
                blameLines = cached.lines;
                lastFailedKey = "";
                return blameLines;
            }
        } catch { /* ignore */ }
    }

    logger.log("svn blame", relativePath);

    try {
        const { stdout } = await execFileAsync(
            "svn",
            ["blame", "--xml", "--non-interactive", relativePath],
            { cwd: rootPath, encoding: "utf8", maxBuffer: 100 * 1024 * 1024 },
        );
        if (myGen !== updateGen) return null;

        const entries: any[] = xmlToObject<any>(stdout)?.blame?.target?.entry ?? [];

        const lines: BlameInfo[] = entries.map(x => {
            if (!x.commit) return { kind: "uncommitted" as const };
            return {
                kind: "committed" as const,
                author: x.commit.author?._text ?? "",
                dateRaw: x.commit.date?._text,
                revision: x.commit._attributes.revision,
            };
        });

        if (document.lineCount > lines.length) {
            lines.push({ kind: "stub" });
        }

        blameLines = lines;
        lastFailedKey = "";

        try {
            const mtime = statSync(fileKey).mtimeMs;
            blameCache.set(fileKey, { mtime, uuid: repoInfo.uuid, lines });
            evictIfNeeded();
            persistCache(context);
        } catch { /* ignore stat errors */ }

        return lines;
    } catch (e) {
        if (myGen !== updateGen) return null;
        lastFailedKey = fileKey;
        blameLines = [];
        logger.error(`svn blame failed for ${relativePath}`, e);
        return null;
    }
};