import { Maximize2, X } from "lucide-react";
import { useRef, useState } from "react";
import { asText, type BoardBlock } from "./boardState";
import "./pdf-vision.css";

const snapshotPath = /^\/api\/grounding\/snapshots\/[0-9a-fA-F]{64}\.png$/;

export function PdfFigureBlock({ block }: { block: BoardBlock }) {
  const { data, element_id: id } = block;
  const imageUrl = asText(data.image_url);
  const caption = asText(data.caption);
  const source = typeof data.page === "number" ? "p." + data.page : "";
  const description = caption || block.title || "论文裁图";
  const lightbox = useRef<HTMLDialogElement>(null);
  const [failedUrl, setFailedUrl] = useState("");
  const imageAvailable = snapshotPath.test(imageUrl) && imageUrl !== failedUrl;

  return <figure className="pdf-figure">
    {imageAvailable ?
      <button type="button" className="pdf-figure__preview" aria-label={"放大：" + description}
        onClick={() => lightbox.current?.showModal()}>
        <img data-board-id={id + ":image"} src={imageUrl} alt={description} loading="lazy" draggable={false}
          onError={() => setFailedUrl(imageUrl)} />
        <Maximize2 className="pdf-figure__expand" aria-hidden="true" />
      </button> :
      <p className="pdf-figure__error" role="status">无法加载论文裁图。</p>}
    {source && <figcaption className="pdf-figure__caption">
      <span className="pdf-figure__source" aria-label={"来源：原文第 " + data.page + " 页"}>{source}</span>
    </figcaption>}
    {imageAvailable && <dialog ref={lightbox} className="pdf-figure__lightbox" aria-label={description}
      onClick={event => { if (event.currentTarget === event.target) event.currentTarget.close(); }}>
      <div className="pdf-figure__lightbox-panel">
        <header>
          <span>{description}{source && <small>{source}</small>}</span>
          <button type="button" autoFocus aria-label="关闭放大图" title="关闭" onClick={() => lightbox.current?.close()}>
            <X aria-hidden="true" />
          </button>
        </header>
        <img src={imageUrl} alt={description} loading="lazy" />
      </div>
    </dialog>}
  </figure>;
}
