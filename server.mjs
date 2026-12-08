import { downloadZip } from "npm:client-zip@2.6.0";
import { html } from "jsr:@hono/hono@4.13.23/html";
import { create as createAttachment } from "npm:content-disposition@3.1.0";

const getPathComponents = (url) => url.pathname.split("/").filter(Boolean);

const fetchFile = async (url) => {
    const response = await fetch(url);
    if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Failed to fetch ${url}: ${response.status}`);
    }
    return response;
};

const makeProxyFileDownload = async ({ fileNode }) => {
    const response = await fetchFile(fileNode.url);
    const name = decodeURIComponent(getPathComponents(new URL(fileNode.url)).pop());

    return new Response(response.body, {
        headers: {
            "Content-Length": String(fileNode.size),
            "Content-Type": response.headers.get("Content-Type") ?? "application/octet-stream",
            "Content-Disposition": createAttachment(name),
        },
    });
};

const makeDirectoryDownload = ({ collectionName, root }) => {
    const listFiles = () => (function* listFiles(root, prefix) {
        for (const [pathComponent, node] of root) {
            const name = prefix + decodeURIComponent(pathComponent);

            if (node.type == "file") {
                yield { name, node };
            } else if (node.type == "directory") {
                yield* listFiles(node.root, name + "/");
            }
        }
    })(root, "");

    const transferFiles = async function*() {
        for (const { name, node } of listFiles()) {
            yield { name, input: await fetchFile(node.url) };
        }
    };

    const listFileSizes = function*() {
        for (const { name, node } of listFiles()) {
            yield { name, size: node.size };
        }
    };

    const response = downloadZip(transferFiles(), { metadata: listFileSizes() });
    response.headers.set(
        "Content-Disposition",
        createAttachment(collectionName + ".zip"),
    );
    return response;
};

const makeDirectoryListing = ({ collectionName, root }) =>
    new Response(String(html`
        <!DOCTYPE html>
        <html>
        <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${collectionName}</title>
        </head>
        <body>
        <h1>${collectionName}</h1>
        <a href="?zip">Download as ZIP</a><br>
        <a href="../">Go up</a>
        <hr>
        <ul>
            ${[...root].map(([component, node]) => {
                const suffix = node.type == "directory" ? "/" : "";
                return html`
                    <li>
                        <a href="./${component}${suffix}">
                            ${decodeURIComponent(component)}${suffix}
                        </a>
                    </li>
                `;
            })}
        </ul>
        <hr>
        </body>
        </html>
    `), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
    });

const makeUrlTree = ({ rootName, files }) => {
    const getFirstUrl = (node) => {
        while (node.type == "directory") {
            node = node.root.values().next().value;
        }
        return node.url;
    };
    const root = new Map();
    for (const { url, size } of files) {
        const pathComponents = getPathComponents(new URL(url));
        const lastPathComponent = pathComponents.pop();
        if (lastPathComponent != undefined) {
            let curRoot = root;
            for (const pathComponent of pathComponents) {
                const node = curRoot.getOrInsertComputed(pathComponent, () => ({ type: "directory", root: new Map() }));
                if (node.type == "file") {
                    return { type: "collision_error", collidingUrls: [node.url, url] };
                } else if (node.type == "directory") {
                    curRoot = node.root;
                }
            }
            const existingNode = curRoot.get(lastPathComponent);
            if (existingNode != undefined) return { type: "collision_error", collidingUrls: [getFirstUrl(existingNode), url] };
            curRoot.set(lastPathComponent, { type: "file", url, size });
        }
    }
    return {
        type: "success",
        tree: {
            get: (pathComponents) => {
                let curNode = { type: "directory", root };
                let name = null;
                for (const pathComponent of pathComponents) {
                    if (curNode.type == "directory") {
                        const nextNode = curNode.root.get(pathComponent);
                        if (nextNode == undefined) return { type: "not_found" };
                        else curNode = nextNode;
                    } else if (curNode.type == "file") {
                        return { type: "not_found" };
                    }
                    name = pathComponent;
                }
                return { type: "found", node: curNode, name: name == null ? rootName : decodeURIComponent(name) };
            },
        },
    };
};

{
    const parseFileLines = (lines) => lines.map(line => {
        const match = line.match(/^([0-9]+)\t(.+)$/);
        if (match == null) throw new Error(`Incorrect line: not in "file_size_bytes\\tfile_url" format: ${line}`);
        return { size: parseInt(match[1]), url: match[2] };
    });
    const treeMakingResult = makeUrlTree({
        rootName: Deno.readTextFileSync("root_name.txt").trim(),
        files: parseFileLines(Deno.readTextFileSync("files.txt").match(/[^\r\n]+/g) || []),
    });
    if (treeMakingResult.type == "collision_error") {
        throw new Error(`Some urls collide: ${treeMakingResult.collidingUrls}`);
    } else if (treeMakingResult.type == "success") {
        const tree = treeMakingResult.tree;
        Deno.serve({ port: 80 }, request => {
            const url = new URL(request.url);
            const searchResult = tree.get(getPathComponents(url));
            if (searchResult.type == "not_found") {
                return new Response("Not found", { status: 404 });
            } else if (searchResult.type == "found") {
                const node = searchResult.node;
                const name = searchResult.name;
                if (node.type == "file") {
                    return makeProxyFileDownload({ fileNode: node });
                } else if (node.type == "directory") {
                    if (!url.pathname.endsWith("/")) {
                        url.pathname += "/";
                        return Response.redirect(url.href);
                    } else if (url.searchParams.has("zip")) {
                        return makeDirectoryDownload({ collectionName: name, root: node.root });
                    } else {
                        return makeDirectoryListing({ collectionName: name, root: node.root });
                    }
                }
            }
        });
    }
}
