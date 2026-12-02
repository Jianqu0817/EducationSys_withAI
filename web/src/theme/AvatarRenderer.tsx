import { useEffect, useState } from 'react';
import './avatar.css';

const DEFAULT_PERSONA = 'mentor_warm';

type AvatarRig = 'sprite' | 'layered_2d' | 'live2d';

interface CharacterPackage {
  name: string;
  rig_type: AvatarRig;
  sprites: Record<string, string> & { neutral: string };
  poses?: Record<string, string>;
  portrait: string;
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

const characterRequests = new Map<string, Promise<CharacterPackage>>();
const personaDirectory = (id: string) => '/assets/personas/' + encodeURIComponent(id) + '/';

function loadCharacter(id: string) {
  const pending = characterRequests.get(id);
  if (pending) return pending;

  const request = fetch(personaDirectory(id) + 'character.json')
    .then((response) => {
      if (!response.ok) throw new Error('Could not load character package: ' + id);
      return response.json() as Promise<CharacterPackage>;
    })
    .catch((error: unknown) => {
      characterRequests.delete(id);
      throw error;
    });

  characterRequests.set(id, request);
  return request;
}

export function useCharacter(requestedId: string) {
  const [loaded, setLoaded] = useState<{ requestedId: string; id: string; character: CharacterPackage }>();

  useEffect(() => {
    if (!requestedId) return;
    let active = true;
    const showCharacter = (id: string) =>
      loadCharacter(id).then((character) => {
        if (active) setLoaded({ requestedId, id, character });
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
  const { sprites, poses, portrait } = loaded?.character ?? {};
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
  const neutral = loaded && personaDirectory(loaded.id) + loaded.character.sprites.neutral;
  const desiredSource = loaded && chosenSprite ? personaDirectory(loaded.id) + chosenSprite : undefined;
  const source = [desiredSource, neutral].find((url) => url && !failedSources.includes(url));
  const name = loaded?.character.name ?? '';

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
      data-rig={loaded?.character.rig_type}
      data-persona={loaded?.id ?? personaId}
      data-emotion={expression}
      data-pose={posture}
      aria-hidden={!(compact ? source : current) || undefined}
    >
      {compact ? source && (
        <img
          className="lesson-avatar__image"
          src={source}
          alt={name}
          draggable={false}
          onError={() => setFailedSources(previous => [...previous, source])}
        />
      ) : <span className="lesson-avatar__layers">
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
    </span>
  );
}
