import { execFileSync } from "child_process";
import { ExtensionContext } from "vscode";
import { loadCommitInfo } from "./CommitInfo";
import { xmlToObject } from '../utils';
import * as logger from "./logger";

export { updateRepoInfo, resetRepoInfo, repoInfo };


type RepoInfoType = {
    url: string;
    uuid: string;
};

const repoInfo: RepoInfoType = { url: "", uuid: "" };

const resetRepoInfo = () => {
    repoInfo.url = "";
    repoInfo.uuid = "";
};

const updateRepoInfo = (relativePath: string, rootPath: string, context: ExtensionContext) => {
    try {
        const stdout = execFileSync(
            "svn",
            ["info", "--xml", relativePath],
            { cwd: rootPath, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
        );
        const result = xmlToObject<any>(stdout);

        repoInfo.url = result?.info?.entry?.url?._text ?? "";
        repoInfo.uuid = result?.info?.entry?.repository?.uuid?._text ?? "";

        logger.log("repo info", repoInfo);
        loadCommitInfo(context);
    } catch (e) {
        resetRepoInfo();
        logger.error(`svn info failed for ${relativePath}`, e);
    }
};