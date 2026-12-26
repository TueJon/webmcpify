/*!
 * webmcpify 0.8.0 | https://github.com/TueJon/webmcpify
 * Copyright (c) 2026 Jonas Tüchler | MIT License
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in the
 * Software without restriction, including without limitation the rights to use, copy,
 * modify, merge, publish, distribute, sublicense, and/or sell copies of the Software,
 * and to permit persons to whom the Software is furnished to do so, subject to the
 * following conditions: The above copyright notice and this permission notice shall
 * be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
 * INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
 * PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
 * HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE
 * OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * Tools are written in the shape of the current WebMCP draft (window.toolManager).
 * This file registers them there, or on the older document.modelContext of Chrome's
 * origin trial, and checks the input. Once every browser you care about has
 * window.toolManager, you can call its registerTool() directly and delete this file.
 */

/** The part of JSON Schema that is checked before execute() runs. */
export interface ToolSchema {
  type: 'object';
  properties?: Record<string, { type?: string | string[]; enum?: readonly unknown[]; [keyword: string]: unknown }>;
  required?: readonly string[];
  additionalProperties?: boolean;
  [keyword: string]: unknown;
}

export interface WebMCPTool {
  /** 1 to 128 characters of A-Z a-z 0-9 _ - . and unique on the page. */
  name: string;
  naturalLanguageProperties: {
    title?: string;
    description: string;
    inputSchema: ToolSchema;
    /** `{}` when the result needs no description. */
    outputSchema: object;
    annotations?: {
      /** none = only reads; modifies = changes state; consequential = hard to undo or real-world effect. */
      effectHint?: 'unknown' | 'none' | 'modifies' | 'consequential';
      /** untrusted = the result contains text written by users or third parties. */
      outputTrustHint?: 'unknown' | 'trusted' | 'untrusted';
      audienceHint?: 'unknown' | 'user' | 'developer';
    };
  };
  /** Return a JSON value. Throw an Error to tell the agent what went wrong. */
  execute(input: Record<string, unknown>, options: { signal: AbortSignal }): unknown;
}

interface BrowserApi {
  registerTool?(tool: object, options: { signal: AbortSignal }): Promise<void>;
  waitForToolsUntil?(ready: Promise<unknown>): void;
}

export interface Registration {
  /** Removes the tools. Calls that are already running finish. */
  (): void;
  /** true once all tools are registered; false without WebMCP, after an error or after removal. */
  ready: Promise<boolean>;
}

/** Registers all tools or none. Does nothing in browsers without WebMCP. */
export function registerTools(
  tools: WebMCPTool[],
  onError: (error: unknown) => void = (error) => console.error('WebMCP tools were not registered:', error),
): Registration {
  const page = globalThis as { toolManager?: BrowserApi; document?: { modelContext?: BrowserApi } };
  const isCurrent = !!page.toolManager?.registerTool;
  const api = isCurrent ? page.toolManager : page.document?.modelContext;
  const controller = new AbortController();
  const { signal } = controller;

  const register = async (tool: WebMCPTool) => {
    if (isCurrent) {
      // The draft takes the signal as second argument, Chromium since late
      // December 2026 as a member of the tool. Each ignores the other.
      return api!.registerTool!({ ...tool, signal, execute: checked(tool) }, { signal });
    }
    const { annotations, ...metadata } = tool.naturalLanguageProperties;
    return api!.registerTool!({
      name: tool.name,
      ...metadata,
      annotations: {
        readOnlyHint: annotations?.effectHint === 'none',
        consequentialHint: annotations?.effectHint === 'consequential',
        untrustedContentHint: annotations?.outputTrustHint === 'untrusted',
        debugging: annotations?.audienceHint === 'developer',
      },
      execute: reportingErrors(checked(tool)),
    }, { signal });
  };

  const ready = !api?.registerTool ? Promise.resolve(false) : Promise.all(tools.map(register)).then(
    () => !signal.aborted,
    (error) => {
      if (!signal.aborted) {
        controller.abort();
        onError(error);
      }
      return false;
    },
  );
  api?.waitForToolsUntil?.(ready);
  return Object.assign(() => controller.abort(), { ready });
}

type Execute = (input?: Record<string, unknown>, options?: { signal: AbortSignal }) => Promise<unknown>;

/** Browsers pass the agent's input on without comparing it to the schema. */
function checked(tool: WebMCPTool): Execute {
  const { properties = {}, required = [], additionalProperties } = tool.naturalLanguageProperties.inputSchema;
  return async (input = {}, options) => {
    if (!isType(input, 'object')) throw new TypeError('The input must be an object.');
    const problems = required.filter((name) => !Object.hasOwn(input, name) || input[name] === undefined).map((name) => `"${name}" is required`);
    for (const [name, value] of Object.entries(input)) {
      const rule = Object.hasOwn(properties, name) ? properties[name] : undefined;
      if (!rule) {
        if (additionalProperties === false) problems.push(`"${name}" is not a parameter`);
      } else if (rule.enum && !rule.enum.some((option) => isEqual(option, value))) {
        problems.push(`"${name}" must be one of ${rule.enum.map((option) => typeof option === 'string' ? option : JSON.stringify(option)).join(', ')}`);
      } else if (rule.type && ![rule.type].flat().some((type) => isType(value, type))) {
        problems.push(`"${name}" must be of type ${[rule.type].flat().join(' or ')}`);
      }
    }
    if (problems.length) throw new TypeError(`${problems.join('; ')}.`);
    // Chrome before 153 passes no options.
    return (await tool.execute(input, options ?? { signal: new AbortController().signal })) ?? null;
  };
}

function isType(value: unknown, type: string): boolean {
  if (type === 'null') return value === null;
  if (type === 'array') return Array.isArray(value);
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  return typeof value === type;
}

/** Equality of JSON values, whatever the order of the keys. */
function isEqual(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a === b;
  const keys = Object.keys(a);
  return Array.isArray(a) === Array.isArray(b) && keys.length === Object.keys(b).length
    && keys.every((key) => Object.hasOwn(b, key) && isEqual(a[key as keyof typeof a], b[key as keyof typeof b]));
}

/** The origin trial replaces the message of a thrown error, so hand it over as a result. */
function reportingErrors(execute: Execute): Execute {
  return async (input, options) => {
    try {
      return await execute(input, options);
    } catch (error) {
      if (options?.signal?.aborted) throw error;
      return { toolError: error instanceof Error ? error.message : String(error) };
    }
  };
}
