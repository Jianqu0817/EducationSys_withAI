import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LampDesk } from "lucide-react";
import { useClassroomStore } from "../../app/classroomStore";
import { AvatarRenderer } from "../../theme/AvatarRenderer";
import { PointerOverlay } from "../../theme/PointerOverlay";
import { BlackboardStage } from "../../whiteboard/BlackboardStage";
import type { SubmitConceptMap } from "../../whiteboard/conceptBuilder";
import { GalgameDialogBox } from "./GalgameDialogBox";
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
  footer?: ReactNode;
  children?: ReactNode;
};

const sceneImages: Record<string, string> = {
  study_warm: "/assets/scenes/study_warm.webp",
  seminar_day: "/assets/scenes/seminar_day.webp",
};

export function GalgameStageView({
  title, subtitle, context, welcome, sceneId, sceneName, status, personaId, teacher,
  modalOpen, isDemo, onLog, onReplay, voiceOn, voiceBusy, voiceRead, voiceFailed, onVoice, onSubmitConceptMap, conceptSubmitBusy, footer, children,
}: GalgameStageViewProps) {
  const titleId = useId();
  const stageRef = useRef<HTMLElement>(null);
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
  const focused = !welcome && (boardFocus ?? narrow);
  const presentation = welcome ? "welcome" : focused ? "board" : "standing";
  const board = useClassroomStore(state => state.stage.board);
  const { emotion, pose, pointer } = useClassroomStore(state => state.stage.directive);
  const selectPage = useClassroomStore(state => state.selectPage);
  const background = sceneImages[sceneId];
  const pointing = Boolean(pointer) || emotion === "point_board" || ["point", "pointing", "point_board"].includes(pose);

  return <section ref={stageRef} aria-labelledby={titleId} className="galgame-stage"
    data-setting={background ? "illustrated" : "clean"} data-cast={!!personaId} data-presentation={presentation}>
    {background && <div className="galgame-stage__backdrop" aria-hidden="true" style={{ backgroundImage: `url("${background}")` }} />}
    <div className="galgame-stage__frame">
      <header className="galgame-stage__heading">
        <div className="galgame-stage__title">
          {context && <div className="galgame-stage__context">{context}</div>}
          <h1 id={titleId}>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="galgame-stage__location">
          <LampDesk aria-hidden="true" />
          <span>{sceneName}</span>
          <span className="galgame-stage__status">{status}</span>
        </div>
      </header>
      <div className="galgame-stage__set" data-cast={!!personaId}>
        <div className="galgame-stage__board">
          {welcome || <BlackboardStage pages={board.pages} activePageId={board.activePageId}
            onPageChange={selectPage} onSubmitConceptMap={onSubmitConceptMap}
            conceptSubmitBusy={conceptSubmitBusy} variant={background ? "chalk" : "paper"}
            boardFocus={focused} onToggleBoardFocus={personaId ? () => setBoardFocus(!focused) : undefined} />}
        </div>
        {personaId && !focused && <div className="galgame-stage__cast">
          <AvatarRenderer personaId={personaId} emotion={emotion} pose={pose} pointing={pointing} />
        </div>}
      </div>
      {!welcome && <GalgameDialogBox teacher={teacher} pointing={pointing} modalOpen={modalOpen}
        portrait={focused && personaId ? <AvatarRenderer compact personaId={personaId} /> : undefined}
        onLog={onLog} onReplay={onReplay} isDemo={isDemo} voiceOn={voiceOn} voiceBusy={voiceBusy} voiceRead={voiceRead} voiceFailed={voiceFailed} onVoice={onVoice} />}
      {children}
      {footer}
    </div>
    {!modalOpen && <PointerOverlay pointer={pointer} personaId={personaId} onStage spriteVisible={!focused} paper={!background} />}
  </section>;
}
