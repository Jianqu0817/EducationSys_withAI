import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ClipboardCheck, LampDesk, X } from "lucide-react";
import { useClassroomStore } from "../../app/classroomStore";
import { AvatarRenderer } from "../../theme/AvatarRenderer";
import { PointerOverlay } from "../../theme/PointerOverlay";
import { BlackboardStage } from "../../whiteboard/BlackboardStage";
import type { SubmitConceptMap } from "../../whiteboard/conceptBuilder";
import { GalgameDialogBox } from "./GalgameDialogBox";
import { GlassCard } from "@/components/liquid-glass";
import type { ThemeConfig } from "@/theme/themes";
import "../../theme/galgame.css";

type GalgameStageViewProps = {
  title: string;
  subtitle?: string;
  context?: string;
  welcome?: ReactNode;
  sceneId: string;
  sceneName: string;
  status: string;
  personaId: string;
  teacher: string;
  modalOpen: boolean;
  boardExpanded: boolean;
  onToggleBoardExpanded: () => void;
  isDemo: boolean;
  onLog: () => void;
  onReplay: () => void;
  voiceOn: boolean;
  voiceBusy: boolean;
  voiceRead: boolean;
  voiceFailed: boolean;
  onVoice: () => void;
  onSubmitConceptMap?: SubmitConceptMap;
  conceptSubmitBusy?: boolean;
  composer?: ReactNode;
  exercise?: { id: string; card: ReactNode };
  practiceAction?: ReactNode;
  notice?: ReactNode;
  variant: "chalk" | "paper";
  specialPage?: boolean;
  boardContent?: ReactNode;
  onQuiz?: () => void;
  theme: ThemeConfig;
  sessionId?: string;
  stageActions?: ReactNode;
};

const sceneImages: Record<string, string> = {
  study_warm: "/assets/scenes/study_warm.webp",
  seminar_day: "/assets/scenes/seminar_day.webp",
};

export function GalgameStageView({
  title, subtitle, context, welcome, sceneId, sceneName, status, personaId, teacher,
  modalOpen, boardExpanded, onToggleBoardExpanded, isDemo, onLog, onReplay, voiceOn, voiceBusy, voiceRead, voiceFailed, onVoice, onSubmitConceptMap, conceptSubmitBusy,
  composer, exercise, practiceAction, notice, variant, specialPage, boardContent, onQuiz, theme, sessionId, stageActions,
}: GalgameStageViewProps) {
  const titleId = useId();
  const exerciseId = useId();
  const exercisePanel = useRef<HTMLDivElement>(null);
  const [openExercise, setOpenExercise] = useState<string>();
  const exerciseOpen = !!exercise && openExercise === exercise.id;
  const stageRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [boardFocus, setBoardFocus] = useState<boolean>();
  useLayoutEffect(() => {
    const stage = stageRef.current!;
    const resize = () => setNarrow(stage.clientWidth < 680);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const ledge = dockRef.current;
    if (!stage || !ledge) return;
    const resize = () => stage.style.setProperty("--stage-dock-height", ledge.offsetHeight + "px");
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(ledge);
    return () => {
      observer.disconnect();
      stage.style.removeProperty("--stage-dock-height");
    };
  }, [!!welcome]);
  const focused = !welcome && (boardFocus ?? narrow);
  const presentation = welcome ? "welcome" : focused ? "board" : "standing";
  const board = useClassroomStore(state => state.stage.board);
  const { emotion, pose, pointer } = useClassroomStore(state => state.stage.directive);
  const selectPage = useClassroomStore(state => state.selectPage);
  const background = sceneImages[sceneId];
  const pointing = Boolean(pointer) || emotion === "point_board" || ["point", "pointing", "point_board"].includes(pose);

  const glass = {tint:theme.glassTint, optics:{tintColor:theme.glassTintColor, borderColor:theme.glassBorderColor, borderAlpha:0.2}};
  const dock = !welcome && <div className="galgame-stage__dock" ref={dockRef}>
    {notice && <div className="galgame-stage__notice">{notice}</div>}
    <GlassCard blur={16} {...glass} className={"redesign-dialog-card rounded-[28px] " + theme.cardClass}>
    <GalgameDialogBox teacher={teacher} pointing={pointing} modalOpen={modalOpen || exerciseOpen}
      onQuiz={onQuiz}
      portrait={focused && personaId ? <AvatarRenderer compact personaId={personaId} /> : undefined}
      onLog={onLog} onReplay={onReplay} isDemo={isDemo} voiceOn={voiceOn} voiceBusy={voiceBusy} voiceRead={voiceRead} voiceFailed={voiceFailed} onVoice={onVoice} />
    {(composer || exercise || practiceAction) && <div className="galgame-stage__response">
      {composer && <div className="galgame-stage__composer">{composer}</div>}
      <div className="galgame-stage__response-actions">
        {practiceAction}
        {exercise && <>
          <button type="button" className="icon-btn galgame-stage__exercise-trigger" popoverTarget={exerciseId}
            aria-label="课堂练习" title="查看课堂练习"><ClipboardCheck aria-hidden="true" /></button>
          <div key={exercise.id} className="galgame-stage__exercise" id={exerciseId} ref={exercisePanel} popover="auto"
            role="region" aria-label="课堂练习" onToggle={event => setOpenExercise(event.newState === "open" ? exercise.id : undefined)}>
            <button type="button" className="icon-btn galgame-stage__exercise-close" aria-label="收起课堂练习"
              onClick={() => exercisePanel.current?.hidePopover()}><X aria-hidden="true" /></button>
            {exercise.card}
          </div>
        </>}
      </div>
    </div>}
    </GlassCard>
  </div>;

  return <section ref={stageRef} aria-labelledby={boardExpanded ? undefined : titleId} aria-label={boardExpanded ? title : undefined}
    className="galgame-stage redesign-stage" data-board-expanded={boardExpanded}
    data-setting={background ? "illustrated" : "clean"} data-cast={!!personaId} data-presentation={presentation}>
    {background && <div className="galgame-stage__backdrop" aria-hidden="true" style={{ backgroundImage: `url("${background}")` }} />}
    <div className="galgame-stage__frame">
      <header className="galgame-stage__heading">
        <div className="galgame-stage__title">
          {context && <div className="galgame-stage__context">{context}</div>}
          <h1 id={titleId}>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="redesign-stage__actions">{stageActions}
        <div className="galgame-stage__location">
          <LampDesk aria-hidden="true" />
          <span>{sceneName}</span>
          <span className="galgame-stage__status">{status}</span>
        </div>
        </div>
      </header>
      <div className="galgame-stage__set" data-cast={!!personaId}>
        <GlassCard blur={12} {...glass} className={"galgame-stage__board redesign-board-card rounded-[28px] " + theme.cardClass}>
          {welcome || <BlackboardStage pages={board.pages} activePageId={board.activePageId}
            onPageChange={selectPage} onSubmitConceptMap={onSubmitConceptMap}
            conceptSubmitBusy={conceptSubmitBusy} variant={variant} surface={boardContent} showSource sessionId={sessionId}
            boardFocus={focused} onToggleBoardFocus={personaId ? () => setBoardFocus(!focused) : undefined}
            boardExpanded={boardExpanded} onToggleBoardExpanded={onToggleBoardExpanded}
            compactTitle={boardExpanded ? title : undefined} />}
        </GlassCard>
        {personaId && !focused && <div className="galgame-stage__cast">
          <span className={'redesign-cast-status ' + theme.cardClass}>{teacher} · {({neutral:'准备上课', explaining:'正在讲解',
            point_board:'请看板书', encouraging:'加油', curious:'一起想想', empathetic:'慢慢来'} as Record<string,string>)[emotion] ?? '老师在这里'}</span>
          <AvatarRenderer personaId={personaId} emotion={emotion} pose={pose} pointing={pointing} />
        </div>}
      </div>
      {dock}
      {welcome && notice}
    </div>
    {!modalOpen && !exerciseOpen && !specialPage && <PointerOverlay pointer={pointer} personaId={personaId} onStage spriteVisible={!focused} paper={variant === "paper"} />}
  </section>;
}
