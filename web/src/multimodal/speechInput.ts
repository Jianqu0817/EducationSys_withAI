import { nativeWindow } from '../app/connection';

export const windowsVoiceTyping = nativeWindow && navigator.userAgent.includes('Windows');

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };

interface NativeRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionWindow = Window & {
  SpeechRecognition?: new () => NativeRecognition;
  webkitSpeechRecognition?: new () => NativeRecognition;
};

type SpeechInputOptions = {
  onTranscript: (text: string) => void;
  onListening?: (listening: boolean) => void;
  onError?: (message: string) => void;
};

const errors: Record<string, string> = {
  'not-allowed': '无法访问麦克风，请允许麦克风权限。',
  'service-not-allowed': '当前浏览器未启用语音识别服务。',
  'audio-capture': '未检测到可用的麦克风。',
  'no-speech': '没有听到问题，请再试一次。',
  network: '语音识别服务无法连接，请重试或直接输入文字。',
};

export function createSpeechInput({ onTranscript, onListening, onError }: SpeechInputOptions) {
  const browser = typeof window === 'undefined' ? undefined : window as RecognitionWindow;
  const Recognition = browser?.SpeechRecognition ?? browser?.webkitSpeechRecognition;
  let active: NativeRecognition | null = null;

  function start() {
    if (!Recognition || active) return;
    const recognition = new Recognition();
    recognition.lang = 'zh-CN';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = ({ resultIndex, results }) => {
      if (active !== recognition) return;
      const phrases = Array.from(results).slice(resultIndex).filter(result => result.isFinal);
      const text = phrases.map(result => result[0].transcript).join('').trim();
      if (text) onTranscript(text);
    };
    recognition.onerror = ({ error }) => {
      if (active === recognition && error !== 'aborted') {
        onError?.(errors[error] ?? '语音识别失败，请重试或直接输入文字。');
      }
    };
    recognition.onend = () => {
      if (active !== recognition) return;
      active = null;
      onListening?.(false);
    };
    active = recognition;
    try {
      recognition.start();
      onListening?.(true);
    } catch {
      active = null;
      onError?.('无法启动语音识别，请检查麦克风与浏览器权限。');
    }
  }

  return {
    supported: Boolean(Recognition),
    start,
    stop: () => active?.stop(),
    abort: () => {
      if (!active) return;
      const recognition = active;
      active = null;
      recognition.abort();
      onListening?.(false);
    },
  };
}
