/// <reference types="vite/client" />
declare const __DEMO__: boolean;
declare module '*.css';
declare namespace React.JSX {
  interface IntrinsicElements {
    'claude-share': object;
  }
}
