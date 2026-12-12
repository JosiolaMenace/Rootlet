// Low-level GEDCOM parsing / serialization (line based, levels, CONC/CONT).
import type { GedNode } from '../model/types';
import { decodeAnsel } from './ansel';

export interface GedRecord extends GedNode { children: GedNode[] }

/** Decode raw bytes, detecting UTF-8/UTF-16 BOMs and the CHAR header (ANSEL, ANSI...). */
export function decodeGedcom(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes[0] === 0x30 && bytes[1] === 0x00) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0x00 && bytes[1] === 0x30) return new TextDecoder('utf-16be').decode(bytes);
  // Peek at header for CHAR
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 4000)));
  const m = head.match(/\n\s*1\s+CHAR\s+(\S+)/i);
  const charset = (m?.[1] ?? '').toUpperCase();
  if (charset === 'ANSEL') return decodeAnsel(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    if (charset === 'IBMPC' || charset === 'IBM-PC' || charset === 'CP850') {
      try { return new TextDecoder('ibm866').decode(bytes); } catch { /* fallthrough */ }
    }
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const LINE_RE = /^\s*(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/;

/** Parse GEDCOM text into top-level records. Tolerant of blank lines and bad levels. */
export function parseGedcom(text: string): GedRecord[] {
  const lines = text.split(/\r\n|\r|\n/);
  const roots: GedRecord[] = [];
  const stack: GedNode[] = [];
  for (let raw of lines) {
    if (!raw) continue;
    raw = raw.replace(/^﻿/, '');
    const m = LINE_RE.exec(raw);
    if (!m) {
      // Continuation of a broken long line: append to previous value.
      const last = stack[stack.length - 1];
      if (last && raw.trim()) last.value = (last.value ?? '') + '\n' + raw.trim();
      continue;
    }
    const level = +m[1];
    const node: GedNode = { tag: m[3].toUpperCase() };
    if (m[2]) node.xref = m[2];
    if (m[4] !== undefined && m[4] !== '') node.value = m[4];
    if (level === 0) {
      const rec = node as GedRecord;
      rec.children = [];
      roots.push(rec);
      stack.length = 0;
      stack.push(rec);
      continue;
    }
    while (stack.length > level) stack.pop();
    const parent = stack[stack.length - 1];
    if (!parent) continue;
    if (node.tag === 'CONC') { parent.value = (parent.value ?? '') + (node.value ?? ''); continue; }
    if (node.tag === 'CONT') { parent.value = (parent.value ?? '') + '\n' + (node.value ?? ''); continue; }
    (parent.children ??= []).push(node);
    stack.length = level;
    stack.push(node);
  }
  return roots;
}

export function child(n: GedNode | undefined, tag: string): GedNode | undefined {
  return n?.children?.find((c) => c.tag === tag);
}
export function childVal(n: GedNode | undefined, tag: string): string | undefined {
  const v = child(n, tag)?.value;
  return v === undefined ? undefined : v.trim();
}
export function children(n: GedNode | undefined, tag: string): GedNode[] {
  return n?.children?.filter((c) => c.tag === tag) ?? [];
}

/** Serialize nodes to GEDCOM lines, splitting long values with CONC and newlines with CONT. */
export function writeNode(out: string[], n: GedNode, level: number) {
  const head = `${level}${n.xref ? ' ' + n.xref : ''} ${n.tag}`;
  const value = n.value ?? '';
  const parts = value.split('\n');
  const MAX = 200;
  const first = parts[0];
  const chunk = (s: string) => {
    const res: string[] = [];
    let i = 0;
    while (i < s.length) {
      let end = Math.min(s.length, i + MAX);
      // avoid splitting on a space (GEDCOM forbids leading/trailing spaces in CONC)
      while (end < s.length && end > i + 1 && (s[end] === ' ' || s[end - 1] === ' ')) end--;
      res.push(s.slice(i, end));
      i = end;
    }
    return res.length ? res : [''];
  };
  const firstChunks = chunk(first);
  out.push(firstChunks[0] ? `${head} ${firstChunks[0]}` : head);
  for (const c of firstChunks.slice(1)) out.push(`${level + 1} CONC ${c}`);
  for (const p of parts.slice(1)) {
    const cs = chunk(p);
    out.push(cs[0] ? `${level + 1} CONT ${cs[0]}` : `${level + 1} CONT`);
    for (const c of cs.slice(1)) out.push(`${level + 1} CONC ${c}`);
  }
  for (const c of n.children ?? []) writeNode(out, c, level + 1);
}
