import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'public', 'sandbox');

fs.mkdirSync(outDir, { recursive: true });

// 1. Copy @tailwindcss/browser standalone JIT runtime so preview iframes have ZERO external CDN deps
const twSrc = path.join(root, 'node_modules', '@tailwindcss', 'browser', 'dist', 'index.global.js');
const twDest = path.join(outDir, 'tailwindcss-browser.js');
if (fs.existsSync(twSrc)) {
  fs.copyFileSync(twSrc, twDest);
  console.log('[sandbox] Copied Tailwind browser runtime -> public/sandbox/tailwindcss-browser.js');
} else {
  console.warn('[sandbox] Warning: @tailwindcss/browser not found at', twSrc);
}

// 2. Pre-bundle curated React + UI libraries into a single self-hosted sandbox vendor bundle
const entrySource = `
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as ReactJSXRuntime from 'react/jsx-runtime';
import * as LucideReact from 'lucide-react';
import * as Recharts from 'recharts';
import clsx from 'clsx';

window.__SANDBOX_MODULES__ = {
  'react': React,
  'react-dom': ReactDOM,
  'react-dom/client': ReactDOMClient,
  'react/jsx-runtime': ReactJSXRuntime,
  'lucide-react': LucideReact,
  'recharts': Recharts,
  'clsx': { default: clsx, clsx },
};
`;

await esbuild.build({
  stdin: {
    contents: entrySource,
    resolveDir: root,
    loader: 'js',
  },
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  outfile: path.join(outDir, 'vendor.js'),
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

console.log('[sandbox] Built self-hosted vendor runtime -> public/sandbox/vendor.js');
