/**
 * webmcpify | https://github.com/TueJon/webmcpify | Copyright (c) 2026 Jonas Tüchler | MIT License
 * Lets React's TypeScript accept the attributes that turn a form into a WebMCP tool.
 */
import 'react';

declare module 'react' {
  interface FormHTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
    /** Write `toolautosubmit=""`, and only on forms that search or filter. */
    toolautosubmit?: string;
  }
  interface InputHTMLAttributes<T> { toolparamdescription?: string }
  interface SelectHTMLAttributes<T> { toolparamdescription?: string }
  interface TextareaHTMLAttributes<T> { toolparamdescription?: string }
  interface FieldsetHTMLAttributes<T> { toolparamdescription?: string }
}

declare global {
  interface SubmitEvent {
    /** true if an agent submitted the form. */
    readonly agentInvoked?: boolean;
    /** The answer for the agent, after preventDefault(). */
    respondWith?(result: Promise<unknown>): void;
  }
}
