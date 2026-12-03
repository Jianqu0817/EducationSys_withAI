import { useId, useState } from "react";
import type { Card } from "../app/protocol";
import "./interactive-card.css";

export type InteractiveCardWidgetProps = {
  card: Card;
  disabled?: boolean;
  onRespond?: ((answerText: string) => void) | ((answerText: string) => boolean | Promise<boolean>);
};

const cardLabels: Record<string, string> = {
  comprehension_check: "理解检查",
  hint_ladder: "渐进提示",
  practice_task: "课堂练习",
  teach_back: "复述验收",
};

const hintLevels = ["暂未提示", "追问", "提示", "分步引导", "讲解后复述"];
const hintRequests = [
  { label: "再想想", request: "我想再想想这道题。" },
  { label: "给个提示", request: "请给我一个提示。" },
  { label: "看拆解", request: "请带我拆解这道题。" },
];

export function InteractiveCardWidget(props: InteractiveCardWidgetProps) {
  const { card } = props;
  const key = card.card_id || JSON.stringify([card.card_kind, card.title, card.prompt, card.options]);
  return <CardContent key={key} {...props} />;
}

function CardContent({ card, disabled, onRespond }: InteractiveCardWidgetProps) {
  const headingId = useId();
  const answerId = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const isHintLadder = card.card_kind === "hint_ladder";
  const options = card.options ?? [];
  const response = (selected !== null ? options[selected] ?? "" : draft).trim();
  const hintLevel = card.hint_level ?? 0;
  const canRevise = !onRespond || isHintLadder || card.card_kind === "practice_task";
  const unavailable = disabled || pending || (!!answer && !canRevise);

  async function respond(text: string, kind: "answer" | "hint") {
    if (!text || unavailable || (kind === "answer" && text === answer)) return;
    setError("");
    if (!onRespond) {
      if (kind === "answer") setAnswer(text);
      return;
    }
    setPending(true);
    let accepted: boolean;
    try {
      // Legacy callbacks do not return a receipt; only explicit rejection leaves the answer unsent.
      accepted = (await onRespond(text)) !== false;
    } catch {
      accepted = false;
    } finally {
      setPending(false);
    }
    if (accepted) {
      if (kind === "answer") setAnswer(text);
    } else {
      setError(kind === "hint" ? "提示请求未发送，请再试一次。" : "回答未提交，请重试。");
    }
  }

  return <article className="board-card" aria-labelledby={headingId}>
    <div className="board-card__kind">{cardLabels[card.card_kind ?? ""] ?? "课堂互动"}</div>
    <h3 id={headingId}>{card.title}</h3>
    <p className="board-card__prompt">{card.prompt}</p>
    {isHintLadder && <>
      <p className="board-card__hint">当前提示阶段：{hintLevels[hintLevel]}</p>
      {onRespond && <div className="board-card__steps" role="group" aria-label="向老师请求提示">
        {hintRequests.map(step =>
          <button key={step.label} type="button" disabled={unavailable} onClick={() => void respond(step.request, "hint")}>
            {step.label}
          </button>)}
      </div>}
    </>}
    <form className="board-card__form" onSubmit={event => {
      event.preventDefault();
      void respond(response, "answer");
    }}>
      {options.length ? <fieldset className="board-card__choices" disabled={unavailable}>
        <legend>选择你的答案</legend>
        {options.map((option, index) =>
          <label key={index} className="board-card__choice">
            <input type="radio" name={answerId} checked={selected === index} onChange={() => { setSelected(index); setDraft(""); }} />
            <span>{option}</span>
          </label>)}
      </fieldset> : null}
      {(isHintLadder || !options.length) && <div className="board-card__write">
        <label htmlFor={answerId}>你的回答</label>
        <textarea id={answerId} rows={2} disabled={unavailable} value={draft}
          placeholder={card.card_kind === "teach_back" ? "用自己的话讲一遍…" : "写下你的答案…"}
          onChange={event => { setSelected(null); setDraft(event.target.value); }} />
      </div>}
      <div className="board-card__actions">
        {answer && <p role="status">你的回答：{answer}</p>}
        <button type="submit" disabled={unavailable || !response || response === answer}>
          {onRespond ? "提交" : "记录答案"}
        </button>
      </div>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
  </article>;
}
