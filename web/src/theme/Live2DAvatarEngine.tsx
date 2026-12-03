import { useEffect, useRef } from 'react';
import type { Application, Renderer } from 'pixi.js';
import type { Cubism4InternalModel, Live2DModel } from 'pixi-live2d-display/cubism4';
import { audioEngine } from '../multimodal/audioEngine';
import { loadCubismCore, resolveModelAsset, subscribeStageFocus } from './live2dBridge';

type Props = {
  directory: string;
  model: string;
  expression?: string;
  motion?: string;
  name: string;
  ready: boolean;
  onReady: () => void;
  onFallback: () => void;
};

type Cue = Pick<Props, 'expression' | 'motion'>;

function useLive2DCanvas({ directory, model, expression, motion, onReady, onFallback }: Props) {
  const view = useRef<HTMLCanvasElement>(null);
  const cue = useRef<Cue>({ expression, motion });
  const applyCue = useRef<((next: Cue) => void) | undefined>(undefined);

  useEffect(() => {
    cue.current = { expression, motion };
    applyCue.current?.(cue.current);
  }, [expression, motion]);

  useEffect(() => {
    const canvas = view.current;
    if (!canvas) return;

    const loading = new AbortController();
    const { signal } = loading;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animation = 0;
    let app: Application | undefined;
    let actor: Live2DModel<Cubism4InternalModel> | undefined;
    let modelLoadSettled = false;
    let observer: ResizeObserver | undefined;
    let unsubscribeMouth: (() => void) | undefined;
    let unsubscribeFocus: (() => void) | undefined;

    const fallback = () => {
      if (signal.aborted) return;
      cancelAnimationFrame(animation);
      onFallback();
    };

    async function initialize(canvas: HTMLCanvasElement) {
      await loadCubismCore();
      signal.throwIfAborted();
      const [{ Renderer, Application }, live2d] = await Promise.all([
        import('pixi.js'), import('pixi-live2d-display/cubism4'),
      ]);
      signal.throwIfAborted();

      const modelURL = resolveModelAsset(directory, model);
      const response = await fetch(modelURL, { signal, redirect: 'error' });
      if (!response.ok) throw new Error('Live2D model description could not be loaded.');
      const json: unknown = await response.json();
      if (!live2d.Cubism4ModelSettings.isValidJSON(json)) throw new Error('Invalid Cubism 4 model.');
      const settings = new live2d.Cubism4ModelSettings({ ...json, url: modelURL });
      settings.replaceFiles(path => resolveModelAsset(directory, path, modelURL));

      const application = new Application({
        view: canvas, autoStart: false, backgroundAlpha: 0, antialias: true,
        autoDensity: true, resolution: Math.min(devicePixelRatio || 1, 2),
      });
      app = application;
      if (!(application.renderer instanceof Renderer)) throw new Error('Live2D requires WebGL.');

      // All dialogue audio comes from the classroom TTS pipeline, not from imported motions.
      live2d.config.sound = false;
      const options = { autoUpdate: false, autoFocus: false, autoHitTest: false, checkMocConsistency: true };
      const character = new live2d.Live2DModel<Cubism4InternalModel>(options);
      actor = character;
      try {
        await live2d.Live2DFactory.setupLive2DModel(character, settings, options);
      } finally {
        modelLoadSettled = true;
        // The library can finish a model request after the classroom has unmounted.
        if (signal.aborted && character.internalModel) character.destroy();
      }
      signal.throwIfAborted();

      const internal = character.internalModel;
      const parameters = internal.coreModel;
      const parameterIDs = parameters.getModel().parameters.ids;
      const mouth = parameterIDs.indexOf('ParamMouthOpenY');
      const mouthRange = mouth < 0 ? 0
        : parameters.getParameterMaximumValue(mouth) - parameters.getParameterMinimumValue(mouth);
      const fallbackEyelids = internal.eyeBlink ? []
        : ['ParamEyeLOpen', 'ParamEyeROpen']
          .map(id => parameterIDs.indexOf(id)).filter(index => index >= 0);
      if (reducedMotion) {
        internal.eyeBlink = undefined;
        internal.breath.setParameters([]);
      }

      character.anchor.set(0.5, 1);
      application.stage.addChild(character);

      const resize = () => {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;
        application.renderer.resize(width, height);
        character.scale.set(Math.min(width / internal.width, height / internal.height));
        character.position.set(width / 2, height);
      };
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
      resize();

      let previousCue: Cue = {};
      applyCue.current = next => {
        const motionManager = internal.motionManager;
        if (next.expression !== previousCue.expression) {
          if (next.expression) void character.expression(next.expression).catch(fallback);
          else if (motionManager.expressionManager) {
            const manager = motionManager.expressionManager;
            manager.reserveExpressionIndex = -1;
            manager.currentExpression = manager.defaultExpression;
            manager.resetExpression();
          }
        }
        if (!reducedMotion && next.motion !== previousCue.motion) {
          if (next.motion) void character.motion(next.motion, 0, live2d.MotionPriority.FORCE).catch(fallback);
          else motionManager.stopAllMotions();
        }
        previousCue = next;
      };
      applyCue.current(cue.current);

      let target: { x: number; y: number } | null = null;
      const stage = canvas.closest('.galgame-stage');
      if (stage) unsubscribeFocus = subscribeStageFocus(stage, point => { target = point; });
      let mouthTarget = 0;
      let mouthOpen = 0;
      unsubscribeMouth = audioEngine.subscribeMouth(level => {
        mouthTarget = audioEngine.getState().beat ? level : 0;
      });

      let elapsed = 0;
      // Apply lip sync after expression, motion and physics; opening adds to the authored mouth at rest.
      // This release emits the event, although its bundled types omit the inherited emitter API.
      const events = internal as typeof internal & { on(event: 'beforeModelUpdate', listener: () => void): void };
      events.on('beforeModelUpdate', () => {
        if (mouth >= 0 && mouthOpen > 0.001) parameters.addParameterValueByIndex(mouth, mouthOpen * mouthRange);
        if (!reducedMotion && fallbackEyelids.length) {
          const sinceBlink = elapsed % 4250;
          const closed = Math.max(0, 1 - Math.abs(sinceBlink - 4120) / 110);
          if (closed) for (const eye of fallbackEyelids) parameters.multiplyParameterValueByIndex(eye, 1 - closed);
        }
      });

      let lastTime = performance.now();
      const render = (time: number) => {
        const delta = Math.max(1, Math.min(time - lastTime, 50));
        lastTime = time;
        elapsed += delta;
        mouthOpen += (mouthTarget - mouthOpen) * (1 - Math.exp(-delta / (mouthTarget > mouthOpen ? 38 : 85)));

        if (target) {
          const rect = canvas.getBoundingClientRect();
          if (rect.width && rect.height) {
            // focus() expects Pixi world pixels, not a [-1, 1] direction or device pixels.
            character.focus((target.x - rect.left) * application.screen.width / rect.width,
              (target.y - rect.top) * application.screen.height / rect.height, reducedMotion);
          }
        } else internal.focusController.focus(0, 0, reducedMotion);

        character.update(delta);
        application.render();
      };

      const tick = (time: number) => {
        try {
          render(time);
          animation = requestAnimationFrame(tick);
        } catch {
          fallback();
        }
      };

      // Keep the sprite visible until a real frame has been painted.
      application.render(); // Pixi computes the world transform that focus() will read.
      render(performance.now());
      onReady();
      animation = requestAnimationFrame(tick);
    }

    canvas.addEventListener('webglcontextlost', fallback);
    void initialize(canvas).catch(fallback);
    return () => {
      loading.abort();
      canvas.removeEventListener('webglcontextlost', fallback);
      cancelAnimationFrame(animation);
      observer?.disconnect();
      unsubscribeFocus?.();
      unsubscribeMouth?.();
      applyCue.current = undefined;
      // A staged model belongs to the application. A partially loaded one does not.
      if (actor?.parent) app?.destroy(false, { children: true });
      else {
        if (modelLoadSettled && actor?.internalModel) actor.destroy();
        app?.destroy();
      }
    };
  }, [directory, model, onReady, onFallback]);

  return view;
}

export default function Live2DAvatarEngine(props: Props) {
  const canvas = useLive2DCanvas(props);
  return <canvas ref={canvas} role="img" aria-label={props.name} aria-hidden={!props.ready}
    style={{ gridArea: '1 / 1', width: '100%', height: '100%', minWidth: 0, minHeight: 0,
      visibility: props.ready ? 'visible' : 'hidden' }} />;
}
