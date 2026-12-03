import { createContext, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Copy, Maximize2, MessageSquareText, X } from "lucide-react";
import { createPortal } from "react-dom";
import { MarkdownText } from "../components/MarkdownText";

type AskQuote = (quote: string) => void;
type BoardReadingActions = { onAskQuote?: AskQuote; onReadingChange?: (open: boolean) => void };
export const BoardReadingContext = createContext<BoardReadingActions>({});

type QuoteSelection = { quote: string; x: number; y: number };

function DocReader({ markdown, onAskQuote }: { markdown: string; onAskQuote?: AskQuote }) {
  const root = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<QuoteSelection | null>(null);
  useEffect(() => {
    if (!onAskQuote) return;
    function readSelection() {
      const reader = root.current;
      const selection = window.getSelection();
      if (!reader || !selection?.rangeCount || selection.isCollapsed) {
        setSelection(null);
        return;
      }
      const range = selection.getRangeAt(0);
      const quote = selection.toString().trim();
      if (!quote || !reader.contains(range.startContainer) || !reader.contains(range.endContainer)) {
        setSelection(null);
        return;
      }
      const bounds = reader.getBoundingClientRect();
      const board = !reader.closest("dialog") && reader.closest("[data-board-viewport]")?.getBoundingClientRect();
      const top = Math.max(0, bounds.top, board ? board.top : 0);
      const bottom = Math.min(window.innerHeight, bounds.bottom, board ? board.bottom : window.innerHeight);
      const line = Array.from(range.getClientRects()).find(rect => rect.width > 0 && rect.bottom > top && rect.top < bottom);
      setSelection(line ? {
        quote,
        x: Math.max(55, Math.min(window.innerWidth - 55, (line.left + line.right) / 2)),
        y: line.top >= top + 40 ? line.top - 36 : Math.min(window.innerHeight - 36, line.bottom + 4),
      } : null);
    }
    document.addEventListener("selectionchange", readSelection);
    window.addEventListener("scroll", readSelection, true);
    window.addEventListener("resize", readSelection);
    return () => {
      document.removeEventListener("selectionchange", readSelection);
      window.removeEventListener("scroll", readSelection, true);
      window.removeEventListener("resize", readSelection);
    };
  }, [onAskQuote]);

  return <div ref={root} className="blackboard-doc__reading classroom-rich-text" tabIndex={0} data-board-reading>
    <MarkdownText source={markdown} />
    {selection && onAskQuote && createPortal(<button type="button" className="primary blackboard-doc__quote"
      style={{position:"fixed", top:selection.y, left:selection.x}}
      onPointerDown={event => event.preventDefault()}
      onClick={() => {
        window.getSelection()?.removeAllRanges();
        setSelection(null);
        onAskQuote(selection.quote);
      }}><MessageSquareText aria-hidden="true" />问小Z</button>,
    root.current?.closest("dialog[open]") ?? document.body)}
  </div>;
}

type MarkdownDocBlockProps = BoardReadingActions & {
  elementId: string;
  title: string;
  subtitle?: string;
  markdown: string;
  collapsible?: boolean;
  defaultExpanded?: boolean;
};

export function MarkdownDocBlock({ elementId, title, subtitle, markdown, collapsible = true,
  defaultExpanded = true, onAskQuote, onReadingChange }: MarkdownDocBlockProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [reading, setReading] = useState(false);
  const [copyState, setCopyState] = useState<"copied" | "failed">();
  const heading = title || "长文讲义";
  const showBody = expanded || !collapsible;
  useEffect(() => {
    if (!reading || !onReadingChange) return;
    onReadingChange(true);
    return () => onReadingChange(false);
  }, [reading, onReadingChange]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }
  const copyLabel = copyState === "copied" ? "已复制" : "复制正文";

  return <div className="blackboard-doc" data-board-id={elementId + ":doc"}>
    <header className="blackboard-doc__header">
      <div><h3>{heading}</h3>{subtitle && <p>{subtitle}</p>}</div>
      <div className="blackboard-doc__actions">
        {collapsible && <button type="button" className="blackboard-doc__button" aria-expanded={showBody} aria-controls={id}
          onClick={() => setExpanded(!expanded)}><ChevronDown size={14} aria-hidden="true" />{showBody ? "收起" : "展开"}</button>}
        <button type="button" className="blackboard-doc__button" aria-haspopup="dialog" onClick={() => {
          setCopyState(undefined);
          dialog.current?.showModal();
          setReading(true);
        }}><Maximize2 size={14} aria-hidden="true" />全屏精读</button>
        <button type="button" className="blackboard-doc__button" onClick={() => void copy()}>
          <Copy size={14} aria-hidden="true" />{copyLabel}</button>
      </div>
    </header>
    {!reading && copyState && <p className="blackboard-doc__copy-state" role="status">{copyState === "failed" ? "未能复制，可选中正文手动复制。" : "已复制 Markdown 正文。"}</p>}
    <div id={id} hidden={!showBody}>
      {showBody && <DocReader markdown={markdown} onAskQuote={onAskQuote} />}
    </div>
    <dialog ref={dialog} className="blackboard-doc__dialog" aria-labelledby={id + "-title"} onClose={() => {
      setReading(false);
      setCopyState(undefined);
    }}>
      <header className="blackboard-doc__header">
        <div><h2 id={id + "-title"}>{heading}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <div className="blackboard-doc__actions">
          <button type="button" className="button" onClick={() => void copy()}><Copy aria-hidden="true" />{copyLabel}</button>
          <button type="button" className="icon-btn" aria-label="关闭全屏精读" title="关闭全屏精读" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" />
          </button>
        </div>
      </header>
      {reading && <>
        {copyState && <p className="blackboard-doc__copy-state" role="status">{copyState === "failed" ? "未能复制，可选中正文手动复制。" : "已复制 Markdown 正文。"}</p>}
        <DocReader markdown={markdown} onAskQuote={onAskQuote && (quote => {
          dialog.current?.close();
          onAskQuote(quote);
        })} />
      </>}
    </dialog>
  </div>;
}
