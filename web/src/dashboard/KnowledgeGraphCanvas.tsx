import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { ArrowRight, BookOpen, Maximize, Minus, Plus, X } from 'lucide-react'
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH, layoutKnowledgeGraph } from './graphLayout'
import type { LearnerMemory } from './memory'

type Props = {
  graph: LearnerMemory['proposition_graph']
  onOpenSession?: (sessionId: string) => void
}
type Point = { x: number; y: number }
type Camera = Point & { scale: number }
type Viewport = { width: number; height: number }
type Target = { kind: 'node' | 'edge'; id: string }

const domainColors = [
  'var(--color-accent)', 'var(--paper-chart-quinary)', 'var(--paper-chart-secondary)',
  'var(--paper-chart-tertiary)', 'var(--paper-chart-quaternary)',
]
const neutralDomain = 'var(--color-ink-soft)'

function zoomAt(camera: Camera, center: Point, amount: number, minScale: number): Camera {
  const scale = Math.max(minScale, Math.min(2.25, camera.scale * amount))
  const ratio = scale / camera.scale
  return { x: center.x + (camera.x - center.x) * ratio, y: center.y + (camera.y - center.y) * ratio, scale }
}

function sameTarget(first: Target | null, second: Target | null) {
  return first?.kind === second?.kind && first?.id === second?.id
}

function detailPlacement(viewport: Viewport, camera: Camera, anchor: Point, isNode: boolean): CSSProperties {
  const margin = 8
  const width = Math.min(328, viewport.width - 2 * margin)
  const x = Math.max(0, Math.min(viewport.width, camera.x + anchor.x * camera.scale))
  const y = Math.max(0, Math.min(viewport.height, camera.y + anchor.y * camera.scale))
  const sideGap = (isNode ? GRAPH_NODE_WIDTH * camera.scale / 2 : 0) + 12
  const right = x + sideGap
  const left = x - sideGap - width
  if (right + width <= viewport.width - margin || left >= margin) {
    const top = Math.max(margin, Math.min(y - 28, viewport.height - 184))
    return { width, maxHeight: viewport.height - top - margin, top, left: left >= margin ? left : right }
  }
  const verticalGap = (isNode ? GRAPH_NODE_HEIGHT * camera.scale / 2 : 0) + 10
  const below = y + verticalGap
  const above = y - verticalGap
  const centered = Math.max(margin, Math.min(viewport.width - width - margin, x - width / 2))
  if (above > viewport.height - below && above - margin >= 96) {
    return { width, left: centered, bottom: viewport.height - above, maxHeight: above - margin }
  }
  if (viewport.height - below - margin >= 96) {
    return { width, left: centered, top: below, maxHeight: viewport.height - below - margin }
  }
  return { width, left: centered, bottom: margin, maxHeight: viewport.height - 2 * margin }
}

export function KnowledgeGraphCanvas({ graph, onOpenSession }: Props) {
  const viewportRef = useRef<SVGSVGElement>(null)
  const detailRef = useRef<HTMLElement>(null)
  const focusDetail = useRef(false)
  const drag = useRef<{ pointerId: number; start: Point; camera: Camera } | null>(null)
  const [viewport, setViewport] = useState<Viewport>({ width: 726, height: 290 })
  const [manualCamera, setManualCamera] = useState<Camera | 'fit' | null>(null)
  const [panning, setPanning] = useState(false)
  const [selected, setSelected] = useState<Target | null>(null)
  const [hovered, setHovered] = useState<Target | null>(null)
  const [focused, setFocused] = useState<Target | null>(null)
  const markerId = useId()
  const detailTitleId = useId()
  const sceneDirection = viewport.width < 540 ? 'vertical' : 'horizontal'
  const layout = useMemo(() => layoutKnowledgeGraph(graph, sceneDirection), [graph, sceneDirection])
  const fit = useMemo(() => {
    const scale = Math.min(1, viewport.width / layout.width, viewport.height / layout.height)
    return {
      x: (viewport.width - layout.width * scale) / 2,
      y: (viewport.height - layout.height * scale) / 2,
      scale,
    }
  }, [layout, viewport])
  const initialCamera = useMemo(() => {
    if (fit.scale >= 0.90) return fit
    const scale = 0.98
    return {
      x: Math.max(0, (viewport.width - layout.width * scale) / 2),
      y: Math.max(0, (viewport.height - layout.height * scale) / 2),
      scale,
    }
  }, [fit, layout, viewport])
  const camera = manualCamera === 'fit' ? fit : manualCamera ?? initialCamera
  const minScale = Math.min(fit.scale, 0.36)
  const nodesById = useMemo(() => new Map(layout.nodes.map(node => [node.id, node])), [layout.nodes])
  const edgesById = useMemo(() => new Map(layout.edges.map(edge => [edge.id, edge])), [layout.edges])
  const palette = useMemo(() => {
    const domains = [...new Set(layout.nodes.map(node => node.proposition.domain_tag))]
      .filter(domain => domain !== 'general').sort()
    return new Map(domains.map((domain, index) => [domain, domainColors[index % domainColors.length]]))
  }, [layout.nodes])
  const active = [selected, hovered, focused].find(target => target &&
    (target.kind === 'node' ? nodesById.has(target.id) : edgesById.has(target.id))) ?? null
  const activeNode = active?.kind === 'node' ? nodesById.get(active.id) : undefined
  const activeEdge = active?.kind === 'edge' ? edgesById.get(active.id) : undefined
  const relatedEdges = activeNode
    ? layout.edges.filter(edge => edge.sourceId === activeNode.id || edge.targetId === activeNode.id)
    : activeEdge ? layout.edges.filter(edge => edge.chainId === activeEdge.chainId) : []
  const reasoning = Array.from(new Map(relatedEdges.map(edge => [edge.chainId, edge])).values())
  const highlightedNodes = new Set(activeEdge ? relatedEdges.flatMap(edge => [edge.sourceId, edge.targetId]) : [activeNode?.id])
  const sourceSession = activeNode?.proposition.source_session_id
  const anchor = activeNode ?? activeEdge?.anchor
  const pinned = sameTarget(active, selected) && !!selected

  useEffect(() => {
    const svg = viewportRef.current
    if (!svg) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height) setViewport({ width, height })
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])

  useEffect(() => setManualCamera(previous => previous === 'fit' ? previous : null), [sceneDirection])

  useEffect(() => {
    const svg = viewportRef.current
    if (!svg) return
    function onWheel(event: WheelEvent) {
      event.preventDefault()
      const rect = svg!.getBoundingClientRect()
      const center = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1
      const amount = Math.exp(-Math.max(-140, Math.min(140, event.deltaY * units)) * 0.0025)
      setManualCamera(previous => zoomAt(previous === 'fit' ? fit : previous ?? initialCamera, center, amount, minScale))
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [fit, initialCamera, minScale])

  useEffect(() => {
    if (!selected || !focusDetail.current) return
    focusDetail.current = false
    detailRef.current?.focus()
  }, [selected])

  function changeZoom(amount: number) {
    const center = { x: viewport.width / 2, y: viewport.height / 2 }
    setManualCamera(previous => zoomAt(previous === 'fit' ? fit : previous ?? initialCamera, center, amount, minScale))
  }

  function startPan(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || (event.target as Element).closest('[data-graph-target]')) return
    drag.current = { pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, camera }
    event.currentTarget.setPointerCapture(event.pointerId)
    setHovered(null)
    setPanning(true)
  }

  function movePan(event: ReactPointerEvent<SVGSVGElement>) {
    const gesture = drag.current
    if (!gesture || gesture.pointerId !== event.pointerId) return
    setManualCamera({
      x: gesture.camera.x + event.clientX - gesture.start.x,
      y: gesture.camera.y + event.clientY - gesture.start.y,
      scale: gesture.camera.scale,
    })
  }

  function stopPan(event: ReactPointerEvent<SVGSVGElement>) {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
    setPanning(false)
  }

  function closeDetails() {
    setSelected(null)
    setHovered(null)
    setFocused(null)
  }

  function targetProps(target: Target, label: string) {
    return {
      'data-graph-target': target.kind,
      'aria-label': label,
      'aria-pressed': sameTarget(target, selected),
      role: 'button',
      tabIndex: 0,
      onClick: () => {
        setHovered(null)
        setFocused(null)
        setSelected(target)
      },
      onFocus: () => {
        setHovered(null)
        setFocused(target)
      },
      onBlur: () => setFocused(current => sameTarget(current, target) ? null : current),
      onPointerEnter: (event: ReactPointerEvent<SVGGElement>) => {
        if (event.pointerType === 'mouse') setHovered(target)
      },
      onPointerLeave: () => setHovered(current => sameTarget(current, target) ? null : current),
      onKeyDown: (event: KeyboardEvent<SVGGElement>) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setHovered(null)
          setFocused(null)
          focusDetail.current = true
          setSelected(target)
        }
      },
    }
  }

  return (
    <div className="study-graph">
      <div className="study-graph-toolbar">
        <p className="study-graph-count">
          <strong>{layout.nodes.length}</strong> 个命题
          <span aria-hidden="true">·</span><strong>{layout.edges.length}</strong> 条连线
        </p>
        <div className="study-graph-tools" role="group" aria-label="星图缩放">
          <button type="button" className="study-btn" onClick={() => changeZoom(1 / 1.22)}
            aria-label="缩小" title="缩小" disabled={camera.scale <= minScale}><Minus aria-hidden="true" /></button>
          <output className="study-graph-scale" aria-label="缩放比例">{Math.round(camera.scale * 100)}%</output>
          <button type="button" className="study-btn" onClick={() => changeZoom(1.22)}
            aria-label="放大" title="放大" disabled={camera.scale >= 2.25}><Plus aria-hidden="true" /></button>
          <button type="button" className="study-btn study-graph-fit" onClick={() => setManualCamera('fit')}
            aria-label="适应画布" title="适应画布"><Maximize aria-hidden="true" />适应</button>
        </div>
      </div>
      <div className="study-graph-stage" onKeyDown={event => {
        if (event.key === 'Escape') {
          if (detailRef.current?.contains(event.target as Node)) viewportRef.current?.focus()
          closeDetails()
        }
      }}>
        <svg ref={viewportRef} className="study-graph-viewport" data-panning={panning} tabIndex={-1}
          viewBox={`0 0 ${viewport.width} ${viewport.height}`} role="group" aria-label="命题与推理星图"
          onPointerDown={startPan} onPointerMove={movePan} onPointerUp={stopPan}
          onPointerCancel={stopPan} onLostPointerCapture={stopPan}>
          <defs>
            {[false, true].map(active => (
              <marker key={String(active)} id={`${markerId}-${active}`} markerWidth="9" markerHeight="9"
                markerUnits="userSpaceOnUse" refX="8" refY="4.5" orient="auto">
                <path className="study-graph-arrow" data-active={active} d="M 0 0.5 L 8 4.5 L 0 8.5 Z" />
              </marker>
            ))}
          </defs>
          <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
            {layout.edges.map(edge => {
              const highlighted = !!(activeNode && (edge.sourceId === activeNode.id || edge.targetId === activeNode.id)
                || activeEdge?.chainId === edge.chainId)
              const premise = nodesById.get(edge.sourceId)!.proposition.statement
              const conclusion = nodesById.get(edge.targetId)!.proposition.statement
              return (
                <g key={edge.id} className="study-graph-link" {...targetProps({ kind: 'edge', id: edge.id }, `推理：${premise} → ${conclusion}`)}>
                  <path className="study-graph-edge" data-active={highlighted} d={edge.path}
                    vectorEffect="non-scaling-stroke" markerEnd={`url(#${markerId}-${highlighted})`} aria-hidden="true" />
                  <path className="study-graph-edge-hit" d={edge.path} vectorEffect="non-scaling-stroke" aria-hidden="true" />
                </g>
              )
            })}
            {layout.nodes.map(node => {
              const domain = node.proposition.domain_tag
              const left = node.x - GRAPH_NODE_WIDTH / 2
              const top = node.y - GRAPH_NODE_HEIGHT / 2
              return (
                <g key={node.id} className="study-graph-node" data-active={highlightedNodes.has(node.id)}
                  style={{ '--graph-domain': palette.get(domain) ?? neutralDomain } as CSSProperties}
                  {...targetProps({ kind: 'node', id: node.id }, node.proposition.statement)}>
                  <rect x={left} y={top} width={GRAPH_NODE_WIDTH} height={GRAPH_NODE_HEIGHT}
                    className="study-graph-face" vectorEffect="non-scaling-stroke" />
                  <circle cx={left + 16} cy={node.y} r="4" className="study-graph-domain-dot" />
                  <foreignObject x={left + 29} y={top + 6} width={GRAPH_NODE_WIDTH - 41} height={GRAPH_NODE_HEIGHT - 12} aria-hidden="true">
                    <div className="study-graph-label-wrap"><span className="study-graph-label">{node.proposition.statement}</span></div>
                  </foreignObject>
                </g>
              )
            })}
          </g>
        </svg>
        {anchor && <section className="study-graph-detail" ref={detailRef} tabIndex={-1} aria-labelledby={detailTitleId}
          data-pinned={pinned} style={detailPlacement(viewport, camera, anchor, !!activeNode)}>
          <div className="study-graph-detail-header">
            <h3 id={detailTitleId} className="study-graph-detail-caption">{activeNode ? '命题详情' : '推理关系'}</h3>
            {activeNode && <span className="study-tag">{activeNode.proposition.domain_tag === 'general' ? '通用' : activeNode.proposition.domain_tag}</span>}
            {pinned && (
              <button className="study-btn study-quiet" type="button" aria-label="关闭详情" onClick={() => {
                if (detailRef.current?.contains(document.activeElement)) viewportRef.current?.focus()
                closeDetails()
              }}><X aria-hidden="true" /></button>
            )}
          </div>
          {activeNode && (
            <>
              <p className="study-graph-statement">{activeNode.proposition.statement}</p>
              {reasoning.length > 0 && <ul className="study-graph-reasoning">
                {reasoning.map(edge => (
                  <li key={edge.chainId}><ArrowRight aria-hidden="true" />
                    <span><strong>{edge.targetId === activeNode.id ? '推得此命题' : '由此命题推出'}</strong>
                      {edge.justification ? ` · ${edge.justification}` : ' · 暂未记录推理依据'}</span>
                  </li>
                ))}
              </ul>}
              {sourceSession && onOpenSession && pinned && (
                <button className="study-btn" type="button" onClick={() => onOpenSession(sourceSession)}>
                  <BookOpen aria-hidden="true" />回到来源课程
                </button>
              )}
            </>
          )}
          {activeEdge && (
            <dl className="study-graph-chain-detail">
              <div><dt>前提</dt><dd><ul>{relatedEdges.map(edge => (
                <li key={edge.id}>{nodesById.get(edge.sourceId)!.proposition.statement}</li>
              ))}</ul></dd></div>
              <div><dt>结论</dt><dd>{nodesById.get(activeEdge.targetId)!.proposition.statement}</dd></div>
              <div><dt>推导依据</dt><dd>{activeEdge.justification || '暂未记录推理依据'}</dd></div>
            </dl>
          )}
        </section>}
      </div>
      <p className="study-muted">箭头从前提指向结论。选择命题或连线查看推理依据，拖动画布浏览。</p>
    </div>
  )
}
