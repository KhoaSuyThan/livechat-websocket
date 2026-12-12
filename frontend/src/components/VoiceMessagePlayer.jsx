import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
import { attachmentsApi } from '../services/api';

function formatSeconds(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Trinh phat tin nhan thoai (Voice Message) co thanh tua va nut doi toc do 1x/1.5x/2x
 */
export default function VoiceMessagePlayer({ attachment, isMine = false }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(attachment?.durationSeconds || 0);
  const [rate, setRate] = useState(1);

  const srcUrl = attachmentsApi.getAuthorizedUrl(attachment?.url, false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('durationchange', onLoaded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('durationchange', onLoaded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
    };
  }, [srcUrl]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        audio.playbackRate = rate;
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const handleSeek = (e) => {
    const val = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = val;
    }
    setCurrentTime(val);
  };

  const cycleRate = () => {
    const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const maxDur = duration > 0 ? duration : 1;

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] sm:min-w-[240px] py-0.5">
      <audio ref={audioRef} preload="metadata" src={srcUrl} />

      <button
        type="button"
        onClick={togglePlay}
        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition ${
          isMine
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-indigo-100 hover:bg-indigo-200 text-indigo-700'
        }`}
        title={playing ? 'Tạm dừng' : 'Nghe tin nhắn thoại'}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <input
          type="range"
          min={0}
          max={maxDur}
          step={0.1}
          value={Math.min(currentTime, maxDur)}
          onChange={handleSeek}
          className="w-full h-1.5 rounded-lg cursor-pointer accent-current"
        />
        <div
          className={`flex items-center justify-between text-[10px] mt-0.5 ${
            isMine ? 'text-white/80' : 'text-slate-500'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <Volume2 className="w-3 h-3" />
            {formatSeconds(playing ? currentTime : duration)}
          </span>
          <span>{formatSeconds(duration)}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={cycleRate}
        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 transition ${
          isMine
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-slate-200/80 hover:bg-slate-300 text-slate-700'
        }`}
        title="Đổi tốc độ phát"
      >
        {rate}x
      </button>
    </div>
  );
}
