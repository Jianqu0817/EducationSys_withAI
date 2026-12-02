import { useId } from "react";
import { asList, asRecord, asText, graphEdges, graphNodes, type BoardBlock, type GraphEdge, type GraphNode } from "./boardState";

const ink = ["var(--board-accent)", "var(--board-series-2)", "var(--board-series-3)", "var(--board-series-4)", "var(--board-series-5)"];

export function readChart(data: BoardBlock["data"]) {
  return {
    type: asText(data.type),
    labels: asList(data.labels).map(label => String(label ?? "")),
    series: asList(data.series).map((value, index) => {
      const row = asRecord(value);
      return {
        id: asText(row.id),
        name: asText(row.name) || `序列 ${index + 1}`,
        values: asList(row.values).map(value => typeof value === "number" && Number.isFinite(value) ? value : null),
        points: asList(row.points).flatMap(point => {
          const {x, y} = asRecord(point);
          return typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y) ? [{x, y}] : [];
        }),
      };
    }),
    xLabel: asText(data.x_label),
    yLabel: asText(data.y_label),
  };
}

function chartScale(values: number[], includeZero = true) {
  const domain = includeZero ? [0, ...values] : values;
  const low = Math.min(...domain);
  const high = Math.max(...domain);
  const stepBase = (high - low || Math.abs(low) * 0.1 || 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(stepBase));
  const fraction = stepBase / magnitude;
  const step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * magnitude;
  const lowerTick = Math.floor(low / step);
  const upperTick = Math.max(lowerTick + 1, Math.ceil(high / step));
  const ticks = Array.from({ length: upperTick - lowerTick + 1 }, (_, index) => (lowerTick + index) * step);
  return { ticks, min: lowerTick * step, max: upperTick * step };
}

const numberFormat = new Intl.NumberFormat("zh-CN", { maximumSignificantDigits: 4 });
function shorten(label: string, length: number) {
  const chars = Array.from(label);
  return chars.length > length ? `${chars.slice(0, length - 1).join("")}…` : label;
}

export function BoardChart({ block }: { block: BoardBlock }) {
  const { type, labels, series, xLabel, yLabel } = readChart(block.data);
  const scatter = type === "scatter";
  const points = scatter ? series.flatMap(track => track.points) : [];
  const values = scatter ? points.map(point => point.y) :
    series.flatMap(track => track.values.slice(0, labels.length).filter(value => value !== null));
  if (!values.length || !["bar", "line", "scatter"].includes(type)) {
    return <p className="blackboard__figure-error">这张图表没有可绘制的数据。</p>;
  }
  const xAxis = scatter ? chartScale(points.map(point => point.x), false) : null;
  const { ticks, min, max } = chartScale(values, !scatter);
  const width = Math.max(650, labels.length * 66 + 84);
  const left = 70;
  const right = width - 26;
  const top = yLabel ? 42 : 19;
  const bottom = 251;
  const spacing = (right - left) / Math.max(1, labels.length);
  const barWidth = Math.min(27, spacing * 0.72 / series.length);
  const scaleX = (value: number) => xAxis
    ? left + (value - xAxis.min) * (right - left) / (xAxis.max - xAxis.min)
    : left + (value + 0.5) * spacing;
  const scaleY = (value: number) => bottom - (value - min) * (bottom - top) / (max - min);
  const zero = scaleY(0);
  return <figure className="blackboard__chart">
    <div className="blackboard__wide">
      <svg className="blackboard__chart-svg" width={width} viewBox={`0 0 ${width} ${xLabel ? 313 : 282}`} role="img" aria-label={block.title || "数据图表"}>
        {yLabel && <text x={left} y="17" className="blackboard__axis-title">{yLabel}</text>}
        {ticks.map(tick => <g key={tick}>
          <line x1={left} x2={right} y1={scaleY(tick)} y2={scaleY(tick)} className={tick === 0 ? "blackboard__axis" : "blackboard__gridline"} />
          <text x={left - 11} y={scaleY(tick) + 4} textAnchor="end" className="blackboard__axis-text">{numberFormat.format(tick)}</text>
        </g>)}
        {xAxis ? xAxis.ticks.map(tick => <g key={tick}>
          <line x1={scaleX(tick)} x2={scaleX(tick)} y1={top} y2={bottom} className="blackboard__gridline" />
          <text x={scaleX(tick)} y={bottom + 21} textAnchor="middle" className="blackboard__axis-text">{numberFormat.format(tick)}</text>
        </g>) : labels.map((label, index) => <text key={index} x={scaleX(index)} y={bottom + 21} textAnchor="middle" className="blackboard__axis-text">
          <title>{label}</title>{shorten(label, Math.max(5, Math.floor(spacing / 11)))}
        </text>)}
        {xLabel && <text x={(left + right) / 2} y={bottom + 52} textAnchor="middle" className="blackboard__axis-title">{xLabel}</text>}
        {series.map((track, seriesIndex) => {
          const color = ink[seriesIndex % ink.length];
          const seriesId = track.id || `${block.element_id}:series:${seriesIndex + 1}`;
          if (scatter) return <g key={seriesIndex} data-board-id={seriesId}>
            {track.points.map(({x, y}, index) =>
              <circle key={index} data-board-id={`${block.element_id}:point:${seriesIndex + 1}:${index + 1}`}
                cx={scaleX(x)} cy={scaleY(y)} r="4.5" fill={color}><title>{track.name} · ({x}, {y})</title></circle>)}
          </g>;
          const plotted = track.values.slice(0, labels.length);
          const path = plotted.map((value, index) => value === null ? "" : `${index === 0 || plotted[index - 1] === null ? "M" : "L"} ${scaleX(index)} ${scaleY(value)}`).join(" ");
          return <g key={seriesIndex} data-board-id={track.id || `${block.element_id}:series:${seriesIndex + 1}`}>
            {type === "line" && <path d={path} fill="none" stroke={color} strokeWidth="2.4" />}
            {plotted.map((value, index) => {
              if (value === null) return null;
              const x = scaleX(index);
              const y = scaleY(value);
              const pointId = `${block.element_id}:point:${seriesIndex + 1}:${index + 1}`;
              const label = `${track.name} · ${labels[index]}：${value}`;
              return type === "line"
                ? <circle key={index} data-board-id={pointId} cx={x} cy={y} r="4.5" fill={color}><title>{label}</title></circle>
                : <rect key={index} data-board-id={pointId} x={x + (seriesIndex - series.length / 2) * barWidth + 1} y={Math.min(y, zero)} width={Math.max(1, barWidth - 2)} height={Math.max(1, Math.abs(y - zero))} rx="2" fill={color}><title>{label}</title></rect>;
            })}
          </g>;
        })}
      </svg>
    </div>
    <figcaption className="blackboard__legend">
      {series.map((track, index) => <span key={index}><i style={{ background: ink[index % ink.length] }} />{track.name}</span>)}
    </figcaption>
  </figure>;
}

type GraphPosition = { x: number; y: number };
function graphLayout(nodes: GraphNode[], edges: GraphEdge[]) {
  const visited = new Set<string>();
  const rows: GraphNode[][] = [];
  while (visited.size < nodes.length) {
    const ready = nodes.filter(node => !visited.has(node.id)
      && !edges.some(edge => edge.to === node.id && edge.from !== node.id && !visited.has(edge.from)));
    const layer = ready.length ? ready : nodes.filter(node => !visited.has(node.id));
    rows.push(layer);
    layer.forEach(node => visited.add(node.id));
  }
  const longest = Math.max(1, ...rows.map(layer => layer.length));
  const horizontal = rows.length <= 3 && rows.length > 1 && longest <= 3;
  const columns = horizontal ? rows.length : Math.min(longest, 4);
  const width = Math.max(660, columns * 219 + 28);
  const nodeWidth = Math.min(192, (width - 90) / columns - 16);
  const nodeHeight = 83;
  const positions = new Map<string, GraphPosition>();
  let height = 0;
  if (horizontal) {
    height = longest * 128 + 35;
    rows.forEach((layer, column) => layer.forEach((node, index) => positions.set(node.id, {
      x: 50 + nodeWidth / 2 + column * ((width - 100 - nodeWidth) / (columns - 1)),
      y: height / 2 + (index - (layer.length - 1) / 2) * 128,
    })));
  } else {
    let rowIndex = 0;
    for (const layer of rows) {
      for (let start = 0; start < layer.length; start += columns) {
        const group = layer.slice(start, start + columns);
        group.forEach((node, index) => positions.set(node.id, {
          x: width / 2 + (index - (group.length - 1) / 2) * (nodeWidth + 42),
          y: 64 + rowIndex * 143,
        }));
        rowIndex += 1;
      }
    }
    height = 126 + (rowIndex - 1) * 143;
  }
  return { positions, horizontal, nodeWidth, nodeHeight, width, height };
}

function wrap(label: string, lineWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  let width = 0;
  for (const char of label) {
    const charWidth = char.charCodeAt(0) > 255 ? 1 : 0.59;
    if (width + charWidth > lineWidth || char === "\n") {
      lines.push(line.trim());
      line = "";
      width = 0;
    }
    if (char !== "\n" && (char !== " " || width)) {
      line += char;
      width += charWidth;
    }
  }
  if (line) lines.push(line.trim());
  return lines;
}

function graphLink(start: GraphPosition, end: GraphPosition, layout: ReturnType<typeof graphLayout>) {
  const { nodeWidth, nodeHeight, horizontal } = layout;
  if (start === end) {
    const { x, y } = start;
    const top = y - nodeHeight / 2;
    return { d: `M ${x - 17} ${top} C ${x - 58} ${top - 30}, ${x + 60} ${top - 30}, ${x + 19} ${top - 3}`, x, y: top - 20 };
  }
  if (horizontal && start.x !== end.x || start.y === end.y) {
    const direction = Math.sign(end.x - start.x);
    const origin = start.x + direction * nodeWidth / 2;
    const target = end.x - direction * (nodeWidth / 2 + 4);
    const mid = (origin + target) / 2;
    return { d: `M ${origin} ${start.y} C ${mid} ${start.y}, ${mid} ${end.y}, ${target} ${end.y}`, x: mid, y: (start.y + end.y) / 2 - 8 };
  }
  const direction = Math.sign(end.y - start.y);
  const origin = start.y + direction * nodeHeight / 2;
  const target = end.y - direction * (nodeHeight / 2 + 4);
  const mid = (origin + target) / 2;
  return { d: `M ${start.x} ${origin} C ${start.x} ${mid}, ${end.x} ${mid}, ${end.x} ${target}`, x: (start.x + end.x) / 2, y: mid - 6 };
}

export function BoardGraph({ block }: { block: BoardBlock }) {
  const arrowId = `board-arrow-${useId().replace(/[^\w-]/g, "")}`;
  const nodes = graphNodes(block.data.nodes);
  const ids = new Set(nodes.map(node => node.id));
  const edges = graphEdges(block.data.edges).filter(edge => ids.has(edge.from) && ids.has(edge.to));
  if (!nodes.length) return <p className="blackboard__figure-pending">概念图还没有节点。</p>;
  const layout = graphLayout(nodes, edges);
  const { positions, width, height, nodeWidth, nodeHeight } = layout;
  return <figure>
    <div className="blackboard__wide">
      <svg className="blackboard__graph-svg" width={width} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={block.title || "概念图"}>
        <defs>
          <marker id={arrowId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 1 1 L 7 4 L 1 7" fill="none" stroke="var(--board-diagram-line)" />
          </marker>
        </defs>
        {edges.map(edge => {
          const link = graphLink(positions.get(edge.from)!, positions.get(edge.to)!, layout);
          return <g key={edge.id} data-board-id={edge.id}>
            <title>{edge.label || `${edge.from} → ${edge.to}`}</title>
            <path d={link.d} fill="none" stroke="var(--board-diagram-line)" strokeWidth="1.5" markerEnd={`url(#${arrowId})`} />
            {edge.label && <text x={link.x} y={link.y} textAnchor="middle" className="blackboard__graph-edge-label">{shorten(edge.label, 14)}</text>}
          </g>;
        })}
        {nodes.map(node => {
          const { x, y } = positions.get(node.id)!;
          const lines = wrap(node.label, (nodeWidth - 17) / 15);
          const note = node.note ? wrap(node.note, (nodeWidth - 19) / 12)[0] : "";
          const firstLineY = y - (lines.length > 1 ? 7 : -5) - (note ? 6 : 0);
          return <g key={node.id} data-board-id={node.id} className={node.highlighted ? "blackboard__graph-node is-highlighted" : "blackboard__graph-node"}>
            <title>{node.label}{node.note ? ` · ${node.note}` : ""}</title>
            <rect x={x - nodeWidth / 2} y={y - nodeHeight / 2} width={nodeWidth} height={nodeHeight} rx="9" />
            <text x={x} y={firstLineY} textAnchor="middle" className="blackboard__graph-node-label">
              {lines.slice(0, 2).map((line, index) => <tspan key={index} x={x} dy={index ? 19 : 0}>{line}{index === 1 && lines.length > 2 ? "…" : ""}</tspan>)}
            </text>
            {note && <text x={x} y={y + (lines.length > 1 ? 29 : 22)} textAnchor="middle" className="blackboard__graph-note">{note}</text>}
          </g>;
        })}
      </svg>
    </div>
    {typeof block.data.note === "string" && block.data.note && <figcaption className="blackboard__caption">{block.data.note}</figcaption>}
  </figure>;
}
