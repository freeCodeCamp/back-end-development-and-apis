import { ROOT } from "@freecodecamp/freecodecamp-os/.freeCodeCamp/tooling/env.js";
import { join } from "path";
import { readFile, readdir, constants, access } from "fs/promises";
import { createConnection } from "net";
import { inspect } from "util";
import { logover } from "@freecodecamp/freecodecamp-os/.freeCodeCamp/tooling/logger.js";
import { AssertionError } from "chai";

import { Babeliser } from "babeliser";

function curriculumAssertion(message, error) {
  const details = {};
  if (error && typeof error === "object") {
    for (const key of Object.getOwnPropertyNames(error)) {
      if (typeof error[key] !== "function") details[key] = error[key];
    }
  }
  throw new AssertionError(message, {
    ...details,
    actual: error?.message,
    cause: error,
  });
}

export { Babeliser };

export async function getDir(path) {
  const rootPath = join(ROOT, path);
  try {
    return await readdir(rootPath);
  } catch (error) {
    curriculumAssertion(
      `Expected directory '${path}' to exist and be readable.`,
      error,
    );
  }
}

export async function fileExists(...path) {
  try {
    const withRoot = join(ROOT, ...path);
    await access(withRoot, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export async function getFile(projectDashedName, pathRelativeToProject) {
  const rootPath = join(ROOT, projectDashedName, pathRelativeToProject);
  try {
    return await readFile(rootPath, "utf-8");
  } catch (error) {
    curriculumAssertion(
      `Expected '${join(projectDashedName, pathRelativeToProject)}' to exist and be readable.`,
      error,
    );
  }
}

export async function getCommandOutput(command, path = "") {
  const { exec } = await import("node:child_process");
  const { promisify } = await import("node:util");
  try {
    return await promisify(exec)(command, {
      cwd: join(ROOT, path),
      shell: "/bin/bash",
    });
  } catch (error) {
    curriculumAssertion(
      `Expected '${command}' to run successfully${path ? ` in '${path}'` : ""}.`,
      error,
    );
  }
}

export async function importSansCache(path) {
  try {
    return await import(`${join(ROOT, path)}?update=${Date.now()}`);
  } catch (error) {
    curriculumAssertion(`Expected module '${path}' to load successfully.`, error);
  }
}

export function isServerListening(port) {
  return new Promise((resolve, _reject) => {
    const client = createConnection({ port });
    client.on("connect", () => {
      client.end();
      resolve(true);
    });
    client.on("error", () => {
      resolve(false);
    });
  });
}

/**
 *
 * @param {[string]} command An array of the form `[binary, ...arguments]`
 * @param {string} url URL to fetch
 * @param {Object?} options
 * @param {string?} options.expectedData Data to expect to be received from stdout
 * @param {string?} options.expectedError Data to expect to be received from stderr
 * @param {number} options.fetchTimeout Timeout in milliseconds for the fetch operation. Defaults to 2000.
 * @param {number} options.pollInterval Interval in milliseconds to check if data is `expectedData`. Defaults to 100.
 * @param {number} options.dataTimeout Timeout in milliseconds for the process to emit to stdout. Defaults to 2000.
 * @returns {Object} Object containing `stdout` and `stderr` strings
 */
export async function awaitExecution(
  command,
  url,
  {
    expectedData,
    expectedError,
    fetchTimeout = 2_000,
    pollInterval = 100,
    dataTimeout = 2_000,
  } = {},
) {
  const { execFile } = await import("node:child_process");

  // `execFile` must be used, because it does not spawn a shell by default.
  // Rather, the specified executable file is spawned directly as a new process
  // making it slightly more efficient than `exec`.
  const [bin, ...args] = command;
  const childProcess = execFile(bin, args, {
    cwd: ROOT,
  });

  let stdoutStr = "";
  let stderrStr = "";
  let settled = false;
  let resolveData;
  const dataPromise = new Promise((resolve) => {
    resolveData = resolve;
  });

  const finish = () => {
    if (settled) {
      return;
    }
    settled = true;
    resolveData();
  };

  const dataTimer = setTimeout(finish, dataTimeout);

  childProcess.stdout.on("data", (data) => {
    stdoutStr += data;
    if (expectedData && stdoutStr.includes(expectedData)) {
      finish();
    }
  });

  childProcess.stderr.on("data", (data) => {
    stderrStr += data;
    if (expectedError && stderrStr.includes(expectedError)) {
      finish();
    }
    logover.debug(`stderr: ${data}`);
  });

  let childError = null;
  childProcess.on("error", (error) => {
    logover.debug(`exec error: ${error}`);
    childError = error;
    finish();
  });
  childProcess.on("exit", finish);

  // A freshly spawned process is not listening immediately. Retry the request
  // until it succeeds, rather than firing it once and swallowing the
  // connection error, which made tests that only assert on output pass without
  // ever exercising the server.
  const fetchDeadline = Date.now() + fetchTimeout;
  while (!settled && !childError && Date.now() < fetchDeadline) {
    const controller = new AbortController();
    const attemptTimer = setTimeout(
      () => controller.abort(),
      Math.max(pollInterval, 250),
    );
    try {
      await fetch(url, { signal: controller.signal });
    } catch (_e) {
      // Not listening yet, or the server does not respond to this request.
      // Keep trying until the deadline.
    } finally {
      clearTimeout(attemptTimer);
    }
    if (settled) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  await dataPromise;
  clearTimeout(dataTimer);

  // Ensure to kill the child process to prevent leaving running servers
  childProcess.kill();

  return { stdout: stdoutStr, stderr: stderrStr };
}

/**
 * Parses a CLI string using the most common patterns for CLIs:
 * - `--flag` or `-f` for flags
 * - `-abc` for multiple flags
 * - `--key=value` or `-k=value` for key-value pairs
 * - `"quoted string"` or `'quoted string'` for strings
 * - `"some \"escaped\" string"` for escaped strings
 *
 * **Examples**:
 *
 * ```js
 * parseCli("curl --max-time 2 http://localhost:3000");
 * // => ["curl", "--max-time", "2", "http://localhost:3000"]
 * parseCli("curl -m 2 http://localhost:3000");
 * // => ["curl", "-m", "2", "http://localhost:3000"]
 * parseCli("curl -m=2 http://localhost:3000");
 * // => ["curl", "-m", "2", "http://localhost:3000"]
 * parseCli("git commit -am \"some message=1\"");
 * // => ["git", "commit", "-a", "-m", "some message=1"]
 * ```
 * @param {string} str CLI string including command
 * @returns {string[]} array of arguments where the first element is the command
 */
export function parseCli(str) {
  if (typeof str !== "string" || !str.trim()) {
    curriculumAssertion(
      "Expected a terminal command. Run the command requested by this lesson.",
    );
  }
  const args = [];
  const [command, ...rest] = str.split(" ");
  const iter = rest[Symbol.iterator]();
  let current = iter.next();
  while (!current.done) {
    const arg = current.value;
    if (arg.startsWith("--")) {
      const [key, value] = arg.split("=");
      if (value) {
        args.push(key, value);
      } else {
        args.push(key);
      }
    } else if (arg.startsWith("-")) {
      const [key, value] = arg.split("=");
      if (value) {
        args.push(key, value);
      } else {
        args.push(
          ...key
            .slice(1)
            .split("")
            .map((flag) => `-${flag}`),
        );
      }
    } else if (arg.startsWith('"') || arg.startsWith("'")) {
      const quote = arg[0];
      let string = arg.slice(1);
      current = iter.next();
      while (!string.endsWith(quote) && !current.done) {
        string += ` ${current.value}`;
        current = iter.next();
      }
      args.push(string.slice(0, -1));
    } else {
      args.push(arg);
    }
    current = iter.next();
  }
  return [command, ...args];
}

export async function getRepl() {
  const p = join(ROOT, ".logs", ".repl.log");
  return await readFile(p, "utf-8");
}

import { parse } from "@babel/parser";
import gen_default from "@babel/generator";
import { is } from "@babel/types";

const generate = gen_default.default;

export { generate };

/**
 * Static analysis helpers on top of `Babeliser`, for tests that need to accept
 * any syntax a camper might reasonably write.
 *
 * `Babeliser#getType` does not descend into the receiver of a method chain, so
 * `crypto.createHash("sha256").update(str)` only exposes the `.update` call, and
 * `fs.promises.readFile(p)` never exposes `fs.promises`. Every node is therefore
 * expanded through its chain, so nested calls and member expressions are found
 * wherever they appear, in any scope.
 *
 * **Example**:
 *
 * ```js
 * const i = new Inspector(file);
 * const calls = i.getCalls("fs.readFile");
 * assert.isAbove(calls.length, 0);
 * assert.equal(i.argText(calls.at(0).arguments.at(0)), "assets/poem.txt");
 * assert.isTrue(i.hasCallback(calls.at(0)));
 * ```
 */
export class Inspector extends Babeliser {
  constructor(codeString, options = {}) {
    super(codeString, options);

    const chain = (node) => {
      const nodes = [];
      let current = node;
      while (current) {
        nodes.push(current);
        if (is("CallExpression", current)) {
          current = current.callee;
        } else if (is("MemberExpression", current)) {
          current = current.object;
        } else {
          current = null;
        }
      }
      return nodes;
    };

    const chained = this.getType("CallExpression")
      .concat(this.getType("MemberExpression"))
      .flatMap(chain);

    /** Every call expression, including those chained onto another call. */
    this.calls = chained.filter((n) => is("CallExpression", n));
    /** Every member expression, including the receivers of a chain. */
    this.members = chained.filter((n) => is("MemberExpression", n));
    /** Every variable declarator, in any scope. */
    this.declarators = this.getVariableDeclarations().flatMap(
      (v) => v.declarations,
    );
  }

  /**
   * Calls whose callee is written exactly `calleeCode`.
   * @param {string} calleeCode e.g. `"fs.readFile"`
   */
  getCalls(calleeCode) {
    return this.calls.filter((c) => generate(c.callee).code === calleeCode);
  }

  /**
   * Whether `calleeCode` is called at all.
   * @param {string} calleeCode e.g. `"os.platform"`
   */
  hasCall(calleeCode) {
    return this.getCalls(calleeCode).length > 0;
  }

  /**
   * Calls to a method of any receiver, so the receiver may be named anything.
   * @param {string} methodName e.g. `"toString"` for `buf.toString("hex")`
   */
  getMethodCalls(methodName) {
    return this.calls.filter((c) => c.callee?.property?.name === methodName);
  }

  /**
   * Whether the code reads `memberCode`.
   * @param {string} memberCode e.g. `"process.env.NODE_ENV"`
   */
  hasMember(memberCode) {
    return this.members.some((m) => generate(m).code === memberCode);
  }

  /**
   * The value of a string or simple template literal, else its source. Lets a
   * test compare an argument without caring which quotes were used.
   */
  argText(node) {
    if (!node) {
      return "";
    }
    if (is("StringLiteral", node)) {
      return node.value;
    }
    if (is("TemplateLiteral", node) && node.expressions.length === 0) {
      return node.quasis[0].value.cooked;
    }
    return generate(node).code;
  }

  /** The `argText` of each argument of `call`. */
  argTexts(call) {
    return (call?.arguments ?? []).map((a) => this.argText(a));
  }

  /** The declarator for a variable named `name`, in any scope. */
  getDeclarator(name) {
    return this.declarators.find((d) => d.id?.name === name);
  }

  /**
   * The module `name` is assigned from, or `null` when it is not a `require`.
   * The `node:` prefix is preserved, so compare against both spellings.
   */
  getRequiredModule(name) {
    const init = this.getDeclarator(name)?.init;
    if (init?.callee?.name !== "require") {
      return null;
    }
    return this.argText(init.arguments?.at(0)) || null;
  }

  /**
   * The node of a function `name`, declared with `function`, or assigned as an
   * arrow function or function expression. Lets a test read `params` or the
   * body without caring which form was used.
   */
  getFunction(name) {
    const declared = this.getFunctionDeclarations().find(
      (f) => f.id?.name === name,
    );
    if (declared) {
      return declared;
    }
    const assigned = this.declarators.find(
      (d) =>
        d.id?.name === name &&
        ["ArrowFunctionExpression", "FunctionExpression"].includes(
          d.init?.type,
        ),
    );
    return assigned?.init;
  }

  /**
   * Whether a function `name` exists, declared with `function`, or assigned as
   * an arrow function or function expression.
   */
  hasFunction(name) {
    return Boolean(this.getFunction(name));
  }

  /** The function arguments of `call` - its callbacks, or route handlers. */
  getCallbacks(call) {
    return (call?.arguments ?? []).filter((a) =>
      ["ArrowFunctionExpression", "FunctionExpression"].includes(a.type),
    );
  }

  /** The `import` declarations that load `source`. */
  getImports(source) {
    return this.getImportDeclarations().filter(
      (i) => i.source?.value === source,
    );
  }

  /**
   * Whether `source` is imported as a default import bound to `name`, as in
   * `import express from "express"`.
   */
  hasDefaultImport(name, source) {
    return this.getImports(source).some((i) =>
      i.specifiers?.some(
        (s) => is("ImportDefaultSpecifier", s) && s.local?.name === name,
      ),
    );
  }

  /**
   * Whether `name` is imported from `source` as a named import, as in
   * `import { Router } from "express"`. An alias still counts, because which
   * export is imported is what matters.
   */
  hasNamedImport(name, source) {
    return this.getImports(source).some((i) =>
      i.specifiers?.some(
        (s) => is("ImportSpecifier", s) && s.imported?.name === name,
      ),
    );
  }

  /**
   * The local name `name` is bound to when imported from `source`, so a test
   * can follow `import { Router as makeRouter }` to the `makeRouter` calls.
   * Returns `undefined` when `source` does not export `name` to this file.
   */
  getImportLocal(name, source) {
    for (const declaration of this.getImports(source)) {
      for (const specifier of declaration.specifiers ?? []) {
        if (
          is("ImportSpecifier", specifier) &&
          specifier.imported?.name === name
        ) {
          return specifier.local?.name;
        }
      }
    }
    return undefined;
  }

  /**
   * Whether there is a default export, and when `name` is given, whether that
   * is what it exports.
   */
  hasDefaultExport(name) {
    return this.getType("ExportDefaultDeclaration").some((e) => {
      if (name === undefined) {
        return true;
      }
      const declaration = e.declaration;
      return declaration?.name === name || declaration?.id?.name === name;
    });
  }

  /**
   * Whether `name` is exported by name, as `export { name }`, or inline as
   * `export function name` or `export const name`.
   */
  hasNamedExport(name) {
    return this.getType("ExportNamedDeclaration").some((e) => {
      if (e.specifiers?.some((s) => s.exported?.name === name)) {
        return true;
      }
      const declaration = e.declaration;
      if (declaration?.id?.name === name) {
        return true;
      }
      return Boolean(
        declaration?.declarations?.some((d) => d.id?.name === name),
      );
    });
  }

  /**
   * Whether the last argument of `call` is a callback - inline, or a reference
   * to a function declared elsewhere. Callback-last APIs always take the value
   * being operated on first, so a lone argument is never treated as a callback.
   */
  hasCallback(call) {
    const args = call?.arguments ?? [];
    if (args.length < 2) {
      return false;
    }
    const last = args.at(-1);
    if (["ArrowFunctionExpression", "FunctionExpression"].includes(last.type)) {
      return true;
    }
    return is("Identifier", last) && this.hasFunction(last.name);
  }
}

export class Tower {
  constructor(stringOrAST, options = {}) {
    if (typeof stringOrAST === "string") {
      const parsedThing = parse(stringOrAST, {
        sourceType: "module",
        ...options,
      });
      this.ast = parsedThing.program;
    } else {
      this.ast = stringOrAST;
    }
  }

  // Get all the given types at the current scope
  getType(type, name) {
    const body = this.extractBody(this.ast);
    const ast = body.find((node) => {
      if (node.type === type) {
        if (is("FunctionDeclaration", node)) {
          return node.id?.name === name;
        }

        if (is("VariableDeclaration", node)) {
          const variableDeclarator = node.declarations[0];
          if (!is("VariableDeclarator", variableDeclarator)) {
            return false;
          }

          const identifier = variableDeclarator.id;
          if (is("Identifier", identifier)) {
            return identifier.name === name;
          }

          if (is("ObjectPattern", identifier)) {
            if (generate(identifier, { compact: true }).code === name) {
              return true;
            }

            return identifier.properties.some(
              (p) => is("Identifier", p.key) && p.key.name === name,
            );
          }

          return false;
        }
      }

      if (type === "VariableDeclaration" && is("ImportDeclaration", node)) {
        const matchesSpecifier = node.specifiers.some((s) => {
          if (
            is("ImportDefaultSpecifier", s) ||
            is("ImportNamespaceSpecifier", s) ||
            is("ImportSpecifier", s)
          ) {
            return s.local.name === name;
          }

          return false;
        });
        if (matchesSpecifier) {
          return true;
        }

        if (node.specifiers.every((s) => is("ImportSpecifier", s))) {
          const compact = `{${node.specifiers
            .map((s) => s.local.name)
            .join(",")}}`;
          return compact === name;
        }
      }

      return false;
    });

    return ast ? new Tower(ast) : undefined;
  }

  getFunction(name) {
    return this.getType("FunctionDeclaration", name);
  }

  getVariable(name) {
    return this.getType("VariableDeclaration", name);
  }

  getIfStatements() {
    const body = this.extractBody(this.ast);
    return body.filter((node) => is("IfStatement", node));
  }

  /**
   * The property of an object-literal variable whose key is `key`
   *
   * ```js
   * const mimeTypes = { ".html": "text/html" };
   * getProperty(".html"); // `".html": "text/html"`
   * ```
   */
  getProperty(key) {
    const init =
      this.ast.type === "VariableDeclaration"
        ? this.ast.declarations[0]?.init
        : this.ast;
    if (!is("ObjectExpression", init)) {
      return undefined;
    }

    const property = init.properties.find((p) => {
      if (is("StringLiteral", p.key)) {
        return p.key.value === key;
      }

      if (is("Identifier", p.key)) {
        return p.key.name === key;
      }

      return false;
    });

    return property ? new Tower(property) : undefined;
  }

  getCalls(callSite) {
    const body = this.extractBody(this.ast);
    const calls = body.filter((node) => {
      if (is("ExpressionStatement", node)) {
        const expression = node.expression;
        if (is("CallExpression", expression)) {
          const callee = expression.callee;

          switch (callee.type) {
            case "Identifier":
              return callee.name === callSite;
            case "MemberExpression":
              return generate(callee).code === callSite;
            default:
              return true;
          }
        }
      }

      if (is("VariableDeclarator", node)) {
        const init = node.init;
        if (is("CallExpression", init)) {
          const callee = init.callee;

          switch (callee.type) {
            case "Identifier":
              return callee.name === callSite;
            case "MemberExpression":
              return generate(callee).code === callSite;
            default:
              return true;
          }
        }
      }

      return false;
    });
    return calls.map((call) => new Tower(call));
  }

  extractBody(ast) {
    switch (ast.type) {
      case "Program":
        return ast.body;
      case "FunctionDeclaration":
        return ast.body.body;
      case "VariableDeclaration":
        return ast.declarations;
      case "ArrowFunctionExpression":
        const blockStatement = ast.body;
        if (is("BlockStatement", blockStatement)) {
          return blockStatement.body;
        }

        throw new Error(`Unimplemented for ${ast.type}`);
      case "BlockStatement":
        return ast.body;
      default:
        throw new Error(`Unimplemented for ${ast.type}`);
    }
  }

  get generate() {
    return generate(this.ast).code;
  }

  get compact() {
    return generate(this.ast, { compact: true }).code;
  }
}

/**
 * Express stand-ins, for tests that call a camper's middleware or route handler
 * directly instead of matching its source text. A handler extracted with
 * `Inspector#getFunction` or `Inspector#getCallbacks` and rebuilt with `eval`
 * can then be driven with real requests, so any syntax that behaves correctly
 * passes.
 *
 * **Example**:
 *
 * ```js
 * const handler = eval(`(${i.generateCode(node)})`);
 * const res = __helpers.mockRes();
 * const next = __helpers.mockNext();
 * await handler(__helpers.mockReq({ originalUrl: "/nope" }), res, next);
 * assert.instanceOf(next.error, Error);
 * ```
 */
export function mockReq(overrides = {}) {
  return {
    method: "GET",
    url: "/",
    originalUrl: "/",
    path: "/",
    params: {},
    query: {},
    body: {},
    headers: {},
    get(field) {
      return this.headers[String(field).toLowerCase()];
    },
    ...overrides,
  };
}

/**
 * A `res` stand-in that records what the handler sent. `status` and `set`
 * return it, so `res.status(404).json(...)` chains as it does in Express.
 */
export function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    text: undefined,
    ended: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(field, value) {
      this.headers[String(field).toLowerCase()] = value;
      return this;
    },
    type(value) {
      return this.set("content-type", value);
    },
    json(body) {
      this.body = body;
      this.ended = true;
      return this;
    },
    send(body) {
      if (body !== null && typeof body === "object") {
        this.body = body;
      } else {
        this.text = body;
      }
      this.ended = true;
      return this;
    },
    end(body) {
      if (body !== undefined) {
        this.text = body;
      }
      this.ended = true;
      return this;
    },
  };
}

/**
 * A `next` stand-in. After the handler runs, `next.called` says whether it
 * continued the cycle, `next.error` is the first argument it passed, and
 * `next.calls` holds the arguments of every call.
 */
export function mockNext() {
  const next = (...args) => {
    next.called = true;
    next.calls.push(args);
    if (next.error === undefined) {
      next.error = args[0];
    }
  };
  next.called = false;
  next.error = undefined;
  next.calls = [];
  return next;
}

/**
 * Runs `fn` with the `console` methods captured, and returns everything it
 * logged as one string. Lets a test assert what a handler logged without
 * caring which console method, quotes, or template it used.
 */
export async function captureLogs(fn) {
  const methods = ["log", "info", "warn", "error", "debug", "trace"];
  const original = {};
  const output = [];
  for (const method of methods) {
    original[method] = console[method];
    console[method] = (...args) => {
      output.push(
        args
          .map((arg) => (typeof arg === "string" ? arg : inspect(arg)))
          .join(" "),
      );
    };
  }
  try {
    await fn();
  } finally {
    for (const method of methods) {
      console[method] = original[method];
    }
  }
  return output.join("\n");
}
