import { useCallback, useEffect, useState } from 'react';
import Live2DAvatarEngine from './Live2DAvatarEngine';
import type { Live2DPackage } from './live2dBridge';
import './avatar.css';

const DEFAULT_PERSONA = 'mentor_warm';

type AvatarRig = 'sprite' | 'layered_2d' | 'live2d';

interface CharacterPackage {
  name: string;
  rig_type: AvatarRig;
  sprites: Record<string, string> & { neutral: string };
  poses?: Record<string, string>;
  portrait: string;
  live2d?: Live2DPackage;
  pointer_theme?: { color: string; tip_glow: string; sprite_holds_stick?: boolean };
}

export interface AvatarRendererProps {
  personaId: string;
  emotion?: string;
  pose?: string;
  pointing?: boolean;
  compact?: boolean;
  className?: string;
}

const emotionAliases: Record<string, string[]> = {
  warm: ['encouraging'],
  focused: ['explaining'],
  smile: ['warm', 'encouraging'],
  happy: ['warm', 'encouraging'],
  thinking: ['focused', 'curious'],
  thoughtful: ['focused', 'curious'],
  concerned: ['focused', 'empathetic'],
};

const poseAliases: Record<string, string> = {
  explaining: 'explain',
  pointing: 'point',
  point_board: 'point',
  leaning: 'think',
  thinking: 'think',
  listening: 'idle',
  neutral: 'idle',
};

type CharacterSource = { directory: string; character: CharacterPackage };
const characterRequests = new Map<string, Promise<CharacterSource>>();

async function fetchCharacter(id: string): Promise<CharacterSource> {
  const entry = encodeURIComponent(id) + '/';
  const customDirectory = '/api/personas/assets/' + entry;
  const staticDirectory = '/assets/personas/' + entry;
  const custom = await fetch(customDirectory + 'character.json', { cache: 'no-cache' }).catch(() => null);
  if (custom?.ok) return { directory: customDirectory, character: await custom.json() };
  const fallback = await fetch(staticDirectory + 'character.json', { cache: 'no-cache' });
  if (!fallback.ok) throw new Error('Could not load character package: ' + id);
  return { directory: staticDirectory, character: await fallback.json() };
}

function loadCharacter(id: string) {
  const pending = characterRequests.get(id);
  if (pending) return pending;
  // Share a request between the portrait and pointer, but revalidate when the persona is selected again.
  const request = fetchCharacter(id).finally(() => characterRequests.delete(id));
  characterRequests.set(id, request);
  return request;
}

export function useCharacter(requestedId: string) {
  const [loaded, setLoaded] = useState<CharacterSource & { requestedId: string; id: string }>();

  useEffect(() => {
    if (!requestedId) return;
    let active = true;
    const showCharacter = (id: string) =>
      loadCharacter(id).then((source) => {
        if (active) setLoaded({ requestedId, id, ...source });
      });

    void showCharacter(requestedId).catch(() => {
      if (active && requestedId !== DEFAULT_PERSONA) {
        void showCharacter(DEFAULT_PERSONA).catch(() => {});
      }
    });

    return () => {
      active = false;
    };
  }, [requestedId]);

  return loaded?.requestedId === requestedId ? loaded : undefined;
}

type SpriteFrame = { source: string; name: string };
type SpriteTransition = { current?: SpriteFrame; outgoing?: SpriteFrame };

export function AvatarRenderer(props: AvatarRendererProps) {
  // Only expressions and poses of the same requested persona share a crossfade.
  const requestedId = props.personaId || DEFAULT_PERSONA;
  return <AvatarPortrait key={requestedId} {...props} personaId={requestedId} />;
}

function AvatarPortrait({
  personaId,
  emotion = 'neutral',
  pose = 'idle',
  pointing = false,
  compact = false,
  className,
}: AvatarRendererProps) {
  const loaded = useCharacter(personaId);
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const [{ current, outgoing }, setFrames] = useState<SpriteTransition>({});
  const [liveStatus, setLiveStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const showLive = useCallback(() => setLiveStatus('ready'), []);
  const hideLive = useCallback(() => setLiveStatus('failed'), []);
  const { sprites, poses, portrait, live2d } = loaded?.character ?? {};
  const posture = pointing ? 'point' : poseAliases[pose] ?? pose;
  const aliases = emotionAliases[emotion] ?? [];
  const expression = [emotion, ...aliases].find(key => sprites?.[key]) ?? aliases[0] ?? emotion;
  const pointingSprite = posture === 'point'
    ? sprites?.point_board ?? poses?.point_board ?? poses?.point
    : undefined;
  const expressionSprite = emotion !== 'neutral' ? sprites?.[expression] : undefined;
  const poseSprite = posture !== 'idle'
    ? poses?.[pose] ?? poses?.[posture] ?? sprites?.[pose]
    : undefined;

  // An idle pose never erases a specific expression.
  const chosenSprite = compact ? portrait : pointingSprite ?? expressionSprite ?? poseSprite;
  const directory = loaded?.directory;
  const source = [chosenSprite, sprites?.neutral, portrait]
    .map(path => directory && path ? directory + path : undefined)
    .find(url => url && !failedSources.includes(url));
  const name = loaded?.character.name ?? '';

  const liveReady = !compact && liveStatus === 'ready';
  const model = !compact && liveStatus !== 'failed' && loaded?.character.rig_type === 'live2d' ? live2d?.model : undefined;
  const poseCue = posture === 'explain' ? 'explaining' : posture === 'think' ? 'curious' : posture;
  const cues = [
    ...(posture === 'point' ? ['point_board'] : []),
    ...(emotion === 'neutral' ? [] : [emotion, ...aliases]),
    poseCue, 'neutral',
  ];
  const liveExpression = cues.map(cue => live2d?.expression_map?.[cue]).find(Boolean);
  const liveMotion = cues.map(cue => live2d?.motion_map?.[cue]).find(Boolean);

  useEffect(() => {
    if (compact || !source || source === current?.source) return;
    let active = true;
    const next = new Image();
    next.src = source;
    // Keep the previous sprite painted until the new image can actually be drawn.
    void next.decode().then(() => {
      if (!active) return;
      const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
      setFrames(previous => ({ current: { source, name }, outgoing: reducedMotion ? undefined : previous.current }));
    }, () => {
      if (active) setFailedSources(previous => [...previous, source]);
    });
    return () => { active = false; };
  }, [compact, source, name, current?.source]);

  const clearOutgoingFrame = () => {
    setFrames(previous => previous.outgoing === outgoing ? { current: previous.current } : previous);
  };

  return (
    <span
      className={['lesson-avatar', compact && 'lesson-avatar--compact', className].filter(Boolean).join(' ')}
      data-rig={liveReady ? 'live2d' : loaded?.character.rig_type === 'live2d' ? 'sprite' : loaded?.character.rig_type}
      data-persona={loaded?.id ?? personaId}
      data-emotion={expression}
      data-pose={posture}
      aria-hidden={!(liveReady || (compact ? source : current)) || undefined}
    >
      {compact ? source && (
        <img
          className="lesson-avatar__image"
          src={source}
          alt={name}
          draggable={false}
          onError={() => setFailedSources(previous => [...previous, source])}
        />
      ) : !liveReady && <span className="lesson-avatar__layers" style={{ gridArea: '1 / 1' }}>
        {outgoing && <img
          key={outgoing.source}
          className="lesson-avatar__image lesson-avatar__image--outgoing"
          src={outgoing.source}
          alt=""
          aria-hidden="true"
          draggable={false}
          onAnimationEnd={clearOutgoingFrame}
        />}
        {current && <img
          key={current.source}
          className="lesson-avatar__image lesson-avatar__image--current"
          src={current.source}
          alt={current.name}
          draggable={false}
        />}
      </span>}
      {model && directory && <Live2DAvatarEngine model={model} directory={directory}
        expression={liveExpression} motion={liveMotion} name={name} ready={liveReady}
        onReady={showLive} onFallback={hideLive} />}
    </span>
  );
}
