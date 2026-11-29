import { execFile } from "child_process";
import { promisify } from "util";
import { ExtensionContext, TextDocument, workspace } from "vscode";
import { xmlToObject } from '../utils';
import { updateRepoInfo } from "./RepoInfo";
import { fileExists, isBinaryFile } from "./FShelper";
import * as logger from "./logger";
import dayjs from 'dayjs';  
import localizedFormat from 'dayjs/plugin/localizedFormat'; 

export {
    blameLines,
    updateBlameInfo,
    resetFileName,
    resetBlameInfo,
    setBlameFormat,
    dataFormatter,
};

const execFileAsync = promisify(execFile);
dayjs.extend(localizedFormat);

type BlameXMLInfo = {
    _attributes: { "line-number": string };
    commit?: {
        _attributes: { revision: string };
        author?: { _text: string };
        date?: { _text: string };
    };
};

export type BlameInfo = {
    author?: string;
    date?: string;
    revision?: string;
    text: string;
    stub?: boolean;
};

let dateFormat = "ll";
let blameFormat = "${author}, ${date} • ⧟r${revision}";
let blameLines: BlameInfo[] = [];
let currentFileKey = "";
let lastFailedKey = "";
let updateGen = 0;

const dataFormatter = (date: string): string => dayjs(date).format(dateFormat);

const setBlameFormat = (text: string | undefined, date: string | undefined) => {
    dateFormat = date ?? "ll";
    blameFormat = text ?? "${author}, ${date} • ⧟r${revision}";
};

const resetFileName = () => {
    currentFileKey = "";
    lastFailedKey = "";
};

const resetBlameInfo = () => {
    blameLines = [];
    currentFileKey = "";
    lastFailedKey = "";
    logger.log("Blame info reset");
};

const buildText = (author: string, date: string, revision: string): string =>
    blameFormat
        .replace(/\$\{\s*author\s*\}/g, author)
        .replace(/\$\{\s*date\s*\}/g, date)
        .replace(/\$\{\s*revision\s*\}/g, revision);

/**
 * @returns готовые строки blame, если они относятся к текущему документу;
 *          null — если запрос устарел/упал (декорации не выставляем).
 */
const updateBlameInfo = async (
    context: ExtensionContext,
    document: TextDocument,
    force = false,
): Promise<BlameInfo[] | null> => {
    const file = document.uri;

    if (!fileExists(file) || isBinaryFile(file)) {
        resetBlameInfo();
        return null;
    }

    const fileKey = file.fsPath;
    if (!force && (fileKey === currentFileKey || fileKey === lastFailedKey)) {
        return blameLines;
    }

    const myGen = ++updateGen;
    currentFileKey = fileKey;

    const relativePath = workspace.asRelativePath(file, false);
    const rootPath = workspace.getWorkspaceFolder(file)?.uri.fsPath || ".";
    logger.log("file", relativePath);
    updateRepoInfo(relativePath, rootPath, context);

    try {
        const { stdout } = await execFileAsync(
            "svn",
            ["blame", "--xml", relativePath],
            { cwd: rootPath, encoding: "utf8", maxBuffer: 100 * 1024 * 1024 },
        );

        if (myGen !== updateGen) return null; // устарел — кто-то обогнал

        const entries: BlameXMLInfo[] = xmlToObject<any>(stdout)?.blame?.target?.entry ?? [];

        const lines: BlameInfo[] = entries.map(x => {
            if (!x.commit) return { text: "Uncommitted changes" };
            const author = x.commit.author?._text ?? "";
            const date = x.commit.date?._text ? dataFormatter(x.commit.date._text) : "";
            const revision = x.commit._attributes.revision;
            return { author, date, revision, text: buildText(author, date, revision) };
        });

        // svn blame не возвращает финальную пустую строку — добавляем заглушку,
        // но только если её реально не хватает.
        if (document.lineCount > lines.length) {
            lines.push({ text: "Last empty line is missing from blame", stub: true });
        }

        blameLines = lines;
        lastFailedKey = "";
        return lines;
    } catch (e) {
        if (myGen !== updateGen) return null;
        lastFailedKey = fileKey;
        blameLines = [];
        logger.error(`svn blame failed for ${relativePath}`, e);
        return null;
    }
};