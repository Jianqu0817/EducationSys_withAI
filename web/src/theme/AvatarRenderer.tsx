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

export function AvatarRenderer({
  personaId,
  emotion = 'neutral',
  pose = 'idle',
  pointing = false,
  compact = false,
  className,
}: AvatarRendererProps) {
  const requestedId = personaId || DEFAULT_PERSONA;
  const loaded = useCharacter(requestedId);
  const [failedSources, setFailedSources] = useState<string[]>([]);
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

  return (
    <span
      className={['lesson-avatar', compact && 'lesson-avatar--compact', className].filter(Boolean).join(' ')}
      data-rig={loaded?.character.rig_type}
      data-persona={loaded?.id ?? requestedId}
      data-emotion={expression}
      data-pose={posture}
      aria-hidden={!source ? true : undefined}
    >
      {source && (
        <img
          className="lesson-avatar__image"
          src={source}
          alt={loaded?.character.name ?? ''}
          draggable={false}
          onError={() => setFailedSources((previous) => [...previous, source])}
        />
      )}
    </span>
  );
}
