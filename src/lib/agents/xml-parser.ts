export interface ParsedFileOp {
  path: string;
  action: 'write' | 'delete';
  content: string;
}

export interface ParsedDbInit {
  collection: string;
  records: Record<string, unknown>[];
}

export interface StreamParserCallbacks {
  onThoughtDelta?: (chunk: string) => void;
  onFileStart?: (path: string, action: 'write' | 'delete') => void;
  onFileDelta?: (path: string, chunk: string) => void;
  onFileDone?: (op: ParsedFileOp) => void;
  onDbInit?: (init: ParsedDbInit) => void;
  onSummaryDelta?: (chunk: string) => void;
}

type ParserState =
  | { kind: 'idle' }
  | { kind: 'thought' }
  | { kind: 'file'; path: string; action: 'write' | 'delete'; content: string }
  | { kind: 'db_init'; collection: string; content: string }
  | { kind: 'summary' }
  | { kind: 'suggestions'; content: string };

function stripCodeFences(raw: string): string {
  let code = raw.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  const fenceMatch = code.match(/^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```\s*$/);
  if (fenceMatch) {
    code = fenceMatch[1];
  }
  return code;
}

/**
 * Resilient incremental XML-tag stream parser for Alex's output protocol.
 * Safely handles tag boundaries split across arbitrary SSE chunks and strips
 * accidental markdown code fences inside <file> blocks.
 */
export class AgentStreamParser {
  private buffer = '';
  private state: ParserState = { kind: 'idle' };

  public thought = '';
  public summary = '';
  public files: ParsedFileOp[] = [];
  public dbInits: ParsedDbInit[] = [];
  public suggestions: string[] = [];

  constructor(private readonly callbacks: StreamParserCallbacks = {}) {}

  push(chunk: string): void {
    this.buffer += chunk;
    this.process();
  }

  flush(): void {
    // Handle any remaining partial content cleanly
    if (this.state.kind === 'thought' && this.buffer) {
      this.thought += this.buffer;
      this.callbacks.onThoughtDelta?.(this.buffer);
      this.buffer = '';
    } else if (this.state.kind === 'summary' && this.buffer) {
      this.summary += this.buffer;
      this.callbacks.onSummaryDelta?.(this.buffer);
      this.buffer = '';
    } else if (this.state.kind === 'file') {
      const content = stripCodeFences(this.state.content + this.buffer);
      const op: ParsedFileOp = {
        path: this.state.path,
        action: this.state.action,
        content,
      };
      this.files.push(op);
      this.callbacks.onFileDone?.(op);
      this.buffer = '';
      this.state = { kind: 'idle' };
    } else if (this.state.kind === 'suggestions') {
      this.parseSuggestions(this.state.content + this.buffer);
      this.buffer = '';
      this.state = { kind: 'idle' };
    }
  }

  private process(): void {
    let madeProgress = true;
    while (madeProgress) {
      madeProgress = false;

      if (this.state.kind === 'idle') {
        const tagMatch = this.buffer.match(
          /<(thought|summary|suggestions|file\b[^>]*|db_init\b[^>]*)>/
        );
        if (!tagMatch || tagMatch.index === undefined) {
          // Keep at most the tail starting at last '<' in case a tag is split across chunks
          const lastLt = this.buffer.lastIndexOf('<');
          if (lastLt > 0) {
            this.buffer = this.buffer.slice(lastLt);
          } else if (lastLt === -1 && this.buffer.length > 200) {
            this.buffer = '';
          }
          return;
        }

        const fullTag = tagMatch[0];
        const inner = tagMatch[1];
        this.buffer = this.buffer.slice(tagMatch.index + fullTag.length);
        madeProgress = true;

        if (inner === 'thought') {
          this.state = { kind: 'thought' };
        } else if (inner === 'summary') {
          this.state = { kind: 'summary' };
        } else if (inner === 'suggestions') {
          this.state = { kind: 'suggestions', content: '' };
        } else if (inner.startsWith('file')) {
          const pathMatch = inner.match(/path=["']([^"']+)["']/);
          const actionMatch = inner.match(/action=["'](write|delete)["']/);
          const filePath = (pathMatch?.[1] || 'src/App.tsx').replace(/^\/+/, '');
          const action = (actionMatch?.[1] as 'write' | 'delete') || 'write';
          this.state = { kind: 'file', path: filePath, action, content: '' };
          this.callbacks.onFileStart?.(filePath, action);
        } else if (inner.startsWith('db_init')) {
          const colMatch = inner.match(/collection=["']([^"']+)["']/);
          const collection = (colMatch?.[1] || 'items')
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '_');
          this.state = { kind: 'db_init', collection, content: '' };
        }
        continue;
      }

      const closeTag = `</${this.state.kind}>`;
      const closeIdx = this.buffer.indexOf(closeTag);

      if (closeIdx !== -1) {
        const segment = this.buffer.slice(0, closeIdx);
        this.buffer = this.buffer.slice(closeIdx + closeTag.length);
        madeProgress = true;

        if (this.state.kind === 'thought') {
          if (segment) {
            this.thought += segment;
            this.callbacks.onThoughtDelta?.(segment);
          }
        } else if (this.state.kind === 'summary') {
          if (segment) {
            this.summary += segment;
            this.callbacks.onSummaryDelta?.(segment);
          }
        } else if (this.state.kind === 'file') {
          if (segment) {
            this.state.content += segment;
            this.callbacks.onFileDelta?.(this.state.path, segment);
          }
          const op: ParsedFileOp = {
            path: this.state.path,
            action: this.state.action,
            content: stripCodeFences(this.state.content),
          };
          this.files.push(op);
          this.callbacks.onFileDone?.(op);
        } else if (this.state.kind === 'db_init') {
          const raw = (this.state.content + segment).trim();
          this.parseDbInit(this.state.collection, raw);
        } else if (this.state.kind === 'suggestions') {
          this.parseSuggestions(this.state.content + segment);
        }

        this.state = { kind: 'idle' };
      } else {
        // Hold back enough chars to avoid splitting the closing tag
        const safeLen = this.buffer.length - closeTag.length;
        if (safeLen <= 0) return;

        const safeChunk = this.buffer.slice(0, safeLen);
        this.buffer = this.buffer.slice(safeLen);

        if (this.state.kind === 'thought') {
          this.thought += safeChunk;
          this.callbacks.onThoughtDelta?.(safeChunk);
        } else if (this.state.kind === 'summary') {
          this.summary += safeChunk;
          this.callbacks.onSummaryDelta?.(safeChunk);
        } else if (this.state.kind === 'file') {
          this.state.content += safeChunk;
          this.callbacks.onFileDelta?.(this.state.path, safeChunk);
        } else if (this.state.kind === 'db_init') {
          this.state.content += safeChunk;
        } else if (this.state.kind === 'suggestions') {
          this.state.content += safeChunk;
        }
      }
    }
  }

  private parseDbInit(collection: string, raw: string): void {
    try {
      const cleaned = stripCodeFences(raw);
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) {
        const records = parsed.filter(
          (item): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null && !Array.isArray(item)
        );
        if (records.length > 0) {
          const init = { collection, records: records.slice(0, 12) };
          this.dbInits.push(init);
          this.callbacks.onDbInit?.(init);
        }
      }
    } catch {
      // Non-fatal: ignore malformed seed JSON rather than crashing the build
    }
  }

  private parseSuggestions(raw: string): void {
    try {
      const cleaned = stripCodeFences(raw).trim();
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) {
        this.suggestions = parsed
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .slice(0, 4);
      }
    } catch {
      // Ignore malformed suggestions
    }
  }
}
