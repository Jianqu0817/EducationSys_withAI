import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronDown, ChevronUp, Lightbulb, MessageSquareText, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useClassroomStore } from "../../app/classroomStore";
import type { ToolStatus } from "../../app/protocol";
import { MarkdownText } from "../MarkdownText";
import { mathTypewriterUnits } from "../markdownMath";
import { Transcript } from "./Transcript";
import "../../theme/galgame-dialog.css";

const emotions: Record<string, string> = {
  neutral: "平静", warm: "温和", focused: "专注", thinking: "思考", encouraging: "鼓励",
  happy: "欣喜", concerned: "关切", curious: "好奇", thoughtful: "思考", smile: "微笑",
  explaining: "讲解", point_board: "指向板书", empathetic: "安抚", explain: "讲解", think: "思考",
};

type ClassroomActions = {
  onContinue?: () => void;
  onMoreExample?: () => void;
  toolStatus?: ToolStatus | null;
};

export const ClassroomActionsContext = createContext<ClassroomActions>({});

type GalgameDialogProps = ClassroomActions & {
  teacher: string;
  portrait?: ReactNode;
  pointing: boolean;
  modalOpen: boolean;
  onLog: () => void;
  onReplay: () => void;
  isDemo: boolean;
  voiceOn: boolean;
  voiceBusy: boolean;
  voiceRead: boolean;
  voiceFailed: boolean;
  onVoice: () => void;
};

export type ClassroomTiming = {
  typewriter_speed: "normal" | "fast" | "off";
  auto_advance_speed: "slow" | "normal" | "fast";
};

export const defaultClassroomTiming: ClassroomTiming = { typewriter_speed: "normal", auto_advance_speed: "normal" };
export const ClassroomTimingContext = createContext(defaultClassroomTiming);
const advanceScale = { slow: 1.5, normal: 1, fast: 0.65 } as const;

function useReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const preference = window.matchMedia(query);
    const changed = () => setReduced(preference.matches);
    preference.addEventListener("change", changed);
    return () => preference.removeEventListener("change", changed);
  }, []);
  return reduced;
}

export function GalgameDialogBox({ teacher, portrait, pointing, modalOpen, onLog, onReplay, isDemo,
  voiceOn, voiceBusy, voiceRead, voiceFailed, onVoice, onContinue, onMoreExample, toolStatus }: GalgameDialogProps) {
  const { beats, at, stage, next, settle, auto, skip, toggleAuto, running, log } = useClassroomStore();
  const [expanded, setExpanded] = useState(false);
  const transcriptId = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const entries = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const actions = useContext(ClassroomActionsContext);
  const continueLesson = onContinue ?? actions.onContinue;
  const moreExample = onMoreExample ?? actions.onMoreExample;
  const progressStatus = running ? toolStatus ?? actions.toolStatus : null;
  const beat = beats[at];
  const text = beat?.text || (beat ? "请看板书。" : running ? progressStatus?.label ?? "老师正在组织讲解…" :
    isDemo ? "正在翻开讲义…" : "写下你的问题，开始这一课。");
  const [progress, setProgress] = useState({ beat, count: 0 });
  const reducedMotion = useReducedMotion();
  const { typewriter_speed, auto_advance_speed } = useContext(ClassroomTimingContext);
  const instant = reducedMotion || typewriter_speed === "off";
  const units = useMemo(() => mathTypewriterUnits(text), [text]);
  const count = expanded || skip || instant || !beat ? units.length : progress.beat === beat ? progress.count : 0;
  const full = count >= units.length;
  const hasNext = at >= 0 && at + 1 < beats.length;
  const showContinue = full && !hasNext && !running && !isDemo && !!beat && !!continueLesson;
  const teacherSpeaking = beat?.role !== "user";
  const speaker = teacherSpeaking ? teacher : isDemo ? "示范学生" : "你";
  const { emotion, pose } = stage.directive;
  const teacherEmotion = pointing ? emotions.point_board : (emotion === "neutral" ? emotions[pose] : undefined) ?? emotions[emotion] ?? emotions.neutral;

  const advance = () => {
    if (!full) setProgress({ beat, count: units.length });
    else if (hasNext) next();
  };

  const keyboardAction = useRef<(() => void) | undefined>(undefined);
  keyboardAction.current = showContinue ? continueLesson : !full || hasNext ? advance : undefined;
  useEffect(() => {
    if (!beat || skip || instant || modalOpen || full) return;
    const step = typewriter_speed === "fast" ? 4 : 2;
    const timer = window.setInterval(() => {
      setProgress(previous => ({
        beat,
        count: Math.min(units.length, (previous.beat === beat ? previous.count : 0) + step),
      }));
    }, 28);
    return () => window.clearInterval(timer);
  }, [beat, skip, instant, modalOpen, full, units.length, typewriter_speed]);

  useEffect(() => {
    if (!auto || !full || !hasNext || expanded || modalOpen || voiceBusy) return;
    const wait = voiceRead ? 360 : Math.min(6000, Math.max(1100, units.length * 60));
    const timer = window.setTimeout(next, wait * advanceScale[auto_advance_speed]);
    return () => window.clearTimeout(timer);
  }, [auto, full, hasNext, next, units.length, expanded, modalOpen, beat, voiceRead, voiceBusy, auto_advance_speed]);

  useEffect(() => {
    if (modalOpen || expanded) return;
    const press = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      if (event.target instanceof Element && event.target.closest(
        "input, textarea, button, select, a, summary, [contenteditable], [role='button'], [role='tab'], [data-board-reading]",
      )) return;
      const action = keyboardAction.current;
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [modalOpen, expanded]);

  useLayoutEffect(() => {
    const panel = scroller.current;
    const content = entries.current;
    if (!expanded || !panel || !content) return;
    const follow = () => {
      if (following.current) panel.scrollTop = panel.scrollHeight;
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [expanded]);

  useLayoutEffect(() => {
    const panel = scroller.current;
    if (panel && following.current) panel.scrollTop = panel.scrollHeight;
  }, [log]);

  const toggleTranscript = () => {
    if (!expanded) {
      following.current = true;
      settle();
    }
    setExpanded(!expanded);
  };
  const transcriptLabel = expanded ? "收起对话框" : "展开对话框";

  return <section className="galgame-dialog" aria-label="课堂对话">
    {expanded && <div id={transcriptId} ref={scroller} tabIndex={0} role="region" aria-label="完整课堂对话"
      className="galgame-dialog__transcript" onScroll={event => {
        const panel = event.currentTarget;
        following.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 48;
      }}>
      <div ref={entries}><Transcript teacher={teacher} isDemo={isDemo} formatLearner /></div>
    </div>}
    <header className="galgame-dialog__meta">
      {portrait && <div className="galgame-dialog__portrait" aria-hidden="true">{portrait}</div>}
      <strong className="galgame-dialog__speaker">{!portrait && <span aria-hidden="true" />}{speaker}</strong>
      {teacherSpeaking && beat && <span className="galgame-dialog__emotion">{teacherEmotion}</span>}
      {beats.length > 0 && <span className="galgame-dialog__position" aria-label={`第 ${at + 1} 句，共 ${beats.length} 句`}>
        {at + 1} <span>/</span> {beats.length}
      </span>}
    </header>
    <div className="galgame-dialog__body" hidden={expanded}>
      <div key={at} className="galgame-dialog__line" onClick={advance}>
        <button type="button" className="galgame-dialog__line-action"
          aria-label={full ? hasNext ? "播放下一句" : "本句已读完" : "显示整句"} />
        <div className="galgame-dialog__reserve classroom-rich-text" aria-hidden="true"><MarkdownText inline source={text} /></div>
        <div className="galgame-dialog__speech classroom-rich-text" aria-hidden="true">
          <MarkdownText inline source={full ? text : units.slice(0, count).join("")} />
          {!full && <i className="galgame-dialog__caret" />}
        </div>
      </div>
      <span className="galgame-dialog__accessible" aria-live="polite">{speaker}：{text}</span>
      {progressStatus && beat && <p className="galgame-tool-progress" role="status">
        <span className="classroom-tool-progress" data-status={progressStatus.status}>{progressStatus.label}</span>
      </p>}
    </div>
    <footer className="galgame-dialog__controls">
      <div className="galgame-dialog__tools">
        <button type="button" onClick={onVoice} aria-pressed={voiceOn} aria-label={voiceFailed ? "重试朗读" : voiceOn ? "暂停朗读" : "开启朗读"}
          title={voiceFailed ? "重试朗读" : voiceOn ? "暂停朗读" : "开启朗读"}>{voiceOn ? <Volume2/> : <VolumeX/>}</button>
        <button type="button" onClick={toggleAuto} aria-pressed={auto} title="自动连播" aria-label="自动连播">{auto ? <Pause /> : <Play />}</button>
        <button type="button" onClick={toggleTranscript} aria-expanded={expanded} aria-controls={expanded ? transcriptId : undefined}
          disabled={!expanded && !beat && !log.length} title={transcriptLabel} aria-label={transcriptLabel}>
          {expanded ? <ChevronDown /> : <ChevronUp />}
        </button>
        <button type="button" onClick={onLog} title="对话记录" aria-label="对话记录"><MessageSquareText /></button>
      </div>
      {full && !hasNext && !running && isDemo && beat
        ? <button type="button" className="galgame-dialog__next" onClick={onReplay}>重新播放 <ArrowRight /></button>
        : showContinue ? <div className="galgame-dialog__actions">
          {moreExample && <button type="button" onClick={moreExample} title="举个例子" aria-label="举个例子"><Lightbulb /></button>}
          <button type="button" className="galgame-dialog__next galgame-dialog__continue" onClick={continueLesson}
            aria-keyshortcuts={expanded ? undefined : "Space"}>
            继续讲课 {!expanded && <kbd aria-hidden="true">Space</kbd>}<ArrowRight aria-hidden="true" />
          </button>
        </div>
        : <button type="button" className="galgame-dialog__next" disabled={full && !hasNext} onClick={advance}>
          {!full ? "显示整句" : hasNext ? "下一句" : running ? "聆听中" : "已读完"}
          {hasNext && !expanded && <kbd>Space</kbd>}<ArrowRight />
        </button>}
    </footer>
  </section>;
}
