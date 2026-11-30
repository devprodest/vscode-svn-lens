import { execFileSync } from "child_process";
import { ExtensionContext } from "vscode";
import { loadCommitInfo } from "./CommitInfo";
import { xmlToObject } from '../utils';
import * as logger from "./logger";

export type RepoInfoType = {
    url: string;
    uuid: string;
};

export const repoInfo: RepoInfoType = { url: "", uuid: "" };

export const resetRepoInfo = () => {
    repoInfo.url = "";
    repoInfo.uuid = "";
};

export const updateRepoInfo = (relativePath: string, rootPath: string, context: ExtensionContext) => {
    try {
        const stdout = execFileSync(
            "svn",
            ["info", "--xml", "--non-interactive", relativePath],
            { cwd: rootPath, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
        );
        const result = xmlToObject<any>(stdout);

        repoInfo.url = result?.info?.entry?.url?._text ?? "";
        repoInfo.uuid = result?.info?.entry?.repository?.uuid?._text ?? "";

        logger.log("repo info", repoInfo);
        loadCommitInfo(context, repoInfo.uuid);
    } catch (e) {
        resetRepoInfo();
        logger.error(`svn info failed for ${relativePath}`, e);
    }
};