import { useCallback, useEffect, useRef, useState } from 'react';

/** 朗讀速度：稍慢一點，讓對方聽得清楚 */
const SPEECH_RATE = 0.85;

/**
 * 估計念完要多久（毫秒）。只在瀏覽器不回報念到哪個字時用來推算進度：
 * 韓文、日文、中文一個字約 0.16 秒，其他文字一個字元約 0.07 秒（正常語速）。
 */
function estimateDurationMs(text: string): number {
  let ms = 0;
  for (const ch of text) {
    if (/\s/.test(ch)) ms += 40;
    else if (/[぀-ヿ㐀-鿿가-힣]/.test(ch)) ms += 160;
    else ms += 70;
  }
  return Math.max(600, ms / SPEECH_RATE);
}

export interface SpeechState {
  /** 正在念的是哪一張卡（呼叫 speak 時給的 key），沒在念時為 null */
  speakingKey: string | null;
  /** 念到哪裡，0 到 1 */
  progress: number;
  /** 念一段文字；同一張卡正在念時再按一次會停止 */
  toggle: (key: string, text: string, lang: string | undefined) => void;
  stop: () => void;
}

/**
 * 用瀏覽器內建語音合成念出文字，並回報進度。
 * 進度優先用瀏覽器的 boundary 事件（念到第幾個字）；
 * 有些瀏覽器或語音不送這個事件，就依字數估計時間推算，念完時補滿。
 */
export function useSpeech(): SpeechState {
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const frameRef = useRef<number | null>(null);
  const clearTimerRef = useRef<number | null>(null);
  // 每次朗讀一個編號，舊朗讀被取消後送來的事件直接忽略
  const runRef = useRef(0);

  const stopAnimation = () => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  };

  const reset = useCallback(() => {
    stopAnimation();
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setSpeakingKey(null);
    setProgress(0);
  }, []);

  const stop = useCallback(() => {
    runRef.current += 1;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    reset();
  }, [reset]);

  const toggle = useCallback(
    (key: string, text: string, lang: string | undefined) => {
      if (!('speechSynthesis' in window) || !text) return;
      if (speakingKey === key) {
        stop();
        return;
      }

      window.speechSynthesis.cancel();
      reset();
      const run = ++runRef.current;
      setSpeakingKey(key);

      const utter = new SpeechSynthesisUtterance(text);
      if (lang) utter.lang = lang;
      utter.rate = SPEECH_RATE;

      const estimate = estimateDurationMs(text);
      let startedAt = 0;
      let boundaryProgress = -1;

      const tick = () => {
        if (run !== runRef.current) return;
        // 有收到 boundary 就照實際念到的位置；否則依時間估計，最多先走到 95%
        const next =
          boundaryProgress >= 0
            ? boundaryProgress
            : Math.min(0.95, (performance.now() - startedAt) / estimate);
        setProgress(next);
        frameRef.current = requestAnimationFrame(tick);
      };

      utter.onstart = () => {
        if (run !== runRef.current) return;
        startedAt = performance.now();
        stopAnimation();
        frameRef.current = requestAnimationFrame(tick);
      };
      utter.onboundary = (e) => {
        if (run !== runRef.current) return;
        const reached = e.charIndex + (e.charLength || 1);
        boundaryProgress = Math.min(1, Math.max(boundaryProgress, reached / text.length));
      };
      const finish = () => {
        if (run !== runRef.current) return;
        stopAnimation();
        setProgress(1);
        // 圈圈補滿後停一下再消失，看得出已經念完
        clearTimerRef.current = window.setTimeout(() => {
          if (run === runRef.current) reset();
        }, 400);
      };
      utter.onend = finish;
      utter.onerror = finish;

      window.speechSynthesis.speak(utter);
    },
    [reset, speakingKey, stop]
  );

  // 離開頁面時停止朗讀
  useEffect(
    () => () => {
      runRef.current += 1;
      stopAnimation();
      if (clearTimerRef.current !== null) window.clearTimeout(clearTimerRef.current);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },
    []
  );

  return { speakingKey, progress, toggle, stop };
}
