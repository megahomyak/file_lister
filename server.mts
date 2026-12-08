import { downloadZip } from "npm:client-zip@2";

type URL = string;
type PathComponent = string;
type NodeMap = Map<PathComponent, Node_>;
type Node_ = <T>(types: { map: (contents: NodeMap) => T, url: (contents: URL) => T }) => T;
type Option<S> = <T>(types: { some: (contents: S) => T, none: () => T }) => T;
type Result<S, F> = <T>(types: { success: (contents: S) => T, failure: (contents: F) => T }) => T;
type URLTree = { get: (pathComponents: Array<string>) => Option<Node_> };
type CollisionErrorMessage = string;

const loop = <T, BreakValue>(iterable: Iterable<T>, body: (item: T) => Option<BreakValue>): Option<BreakValue> => {
    let iterator = iterable[Symbol.iterator]();
    let next = iterator.next();
    return next.done ? optionTypes => optionTypes.none() : body(next.value)({ none: () => loop(iterator, body), some: (breakValue) => optionTypes => optionTypes.some(breakValue) })
};

const makeUrlTree = (urls: Array<string>): Result<URLTree, CollisionErrorMessage> => {
    const root: NodeMap = new Map();
    for (const url_ of urls) {
        const pathComponents = url_.split("/").slice(3);
        const lastPathComponent = pathComponents.pop();
        if (lastPathComponent != undefined) {
            let cur = root;
            for (const pathComponent of pathComponents) {
                cur.getOrInsertComputed(pathComponent, () => {
                    const map = new Map();
                    return nodeTypes => nodeTypes.map(map);
                })({
                    map: (map) => {
                        cur = map;
                        return optionTypes => optionTypes.none();
                    },
                    url: (otherUrl) => 
                    url: (url) => {
                        throw new Error(`${url} collides with ${url_}`);
                    },
                })
            }
            cur.set(lastPathComponent, nodeTypes => nodeTypes.url(url_));
        }
    }
    return {
        get: (pathComponents) => {
            let cur = root;
            for (const pathComponent of pathComponents) {
                if (!cur.has(pathComponent)) { return optionTypes => optionTypes.none(); }
            }
            return optionTypes => optionTypes.some();
        },
    };
};

const makeURLTree = (rootName: string, urls: Array<string>) => {
    type Node = Map<string, Node> | string;
    type Node = {
        children: Map<string, Node>,
        value: string | null,
    };
    const makeNode = (): Node => ({ children: new Map(), value: null });
    const root = makeNode();
    urls.forEach(url_ => url_.split("/").slice(3).reduce(
        (curNode, pathComponent) => curNode.children.getOrInsertComputed(pathComponent, makeNode),
        root,
    ).value = url_);
    return {
        find: (path: string) => path.split("/").filter(Boolean).reduce(
            (curNode, pathComponent) => ({ node: curNode.node.children.get(pathComponent) || makeNode(), name: pathComponent }),
            { node: root, name: rootName },
        ),
    };
};

{
    const tree = makeURLTree(Deno.readTextFileSync("root_name.txt"), Deno.readTextFileSync("urls.txt").match(/[^\r\n]+/g));
    Deno.serve(request => {
        const url_ = new URL(request.url);
        const result = tree.find(url_.pathname);
        if (result.node.children.size == 0 && result.node.value == null) {
            return makeNotFound(); //todo
        } else if (result.node.value == null) {
            return makeDirectoryResponse({
                name: ,
                children: resultNode.children,
                isDownload: url_.searchParams.has("zip"),
            }); // todo
        } else {
            return proxyFile(resultNode.value); //todo
        }
    });
}
