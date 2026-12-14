import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Clock,
  Maximize2,
  Minimize2,
  Phone,
  QrCode,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import firebaseConfig from '../../firebase-applet-config.json';
import lobbyHeroImg from '../assets/images/hotel_lobby_hero_1795515484333.jpg';
import suitePreviewImg from '../assets/images/hotel_suite_preview_1795515485368.jpg';
import standardRoomImg from '../assets/images/standard_room_lao_1795524751566.jpg';
import deluxeRoomImg from '../assets/images/deluxe_room_lao_1795524752490.jpg';
import familyRoomImg from '../assets/images/family_room_lao_1795524752183.jpg';
import { db } from '../lib/firebase';
import {
  readStoredVideoDisplayConfig,
  subscribeVideoDisplayConfig,
  type HotelVideoDisplayConfig,
} from '../lib/customerDisplay';
import type { PublicHotelInfo } from '../types/hotel';

const SLIDESHOW_IMAGES = [
  { src: lobbyHeroImg, caption: 'ບໍລິເວນຕ້ອນຮັບ ແລະ ໂຖງໂຮງແຮມ' },
  { src: suitePreviewImg, caption: 'ຫ້ອງ Suite ກວ້າງຂວາງ ສະດວກສະບາຍ' },
  { src: deluxeRoomImg, caption: 'ຫ້ອງ Deluxe ພ້ອມສິ່ງອຳນວຍຄວາມສະດວກຄົບຄັນ' },
  { src: familyRoomImg, caption: 'ຫ້ອງຄອບຄົວ & ຫ້ອງຕຽງຄູ່' },
  { src: standardRoomImg, caption: 'ຫ້ອງພັກສະອາດ ບັນຍາກາດອົບອຸ່ນ' },
];

type VideoSource =
  | { kind: 'youtube'; embedUrl: string }
  | { kind: 'gdrive'; embedUrl: string }
  | { kind: 'direct'; srcUrl: string }
  | { kind: 'none' };

function parseVideoUrl(rawUrl: string, muted: boolean): VideoSource {
  const url = rawUrl.trim();
  if (!url) return { kind: 'none' };

  // YouTube watch / youtu.be / shorts / embed / playlist
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  if (ytMatch) {
    const id = ytMatch[1];
    const muteParam = muted ? '1' : '0';
    return {
      kind: 'youtube',
      embedUrl: `https://www.youtube.com/embed/${id}?autoplay=1&mute=${muteParam}&loop=1&playlist=${id}&controls=0&rel=0&modestbranding=1&playsinline=1`,
    };
  }

  // Google Drive shared video
  const gdMatch = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (gdMatch) {
    return {
      kind: 'gdrive',
      embedUrl: `https://drive.google.com/file/d/${gdMatch[1]}/preview`,
    };
  }

  // Direct MP4 / WebM / MOV / OGG stream
  if (/^https?:\/\//i.test(url) || url.startsWith('/')) {
    return { kind: 'direct', srcUrl: url };
  }

  return { kind: 'none' };
}

export function HotelVideoDisplayView() {
  const [config, setConfig] = useState<HotelVideoDisplayConfig>(() =>
    readStoredVideoDisplayConfig()
  );
  const [liveHotelInfo, setLiveHotelInfo] = useState<PublicHotelInfo | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [localMuted, setLocalMuted] = useState<boolean>(config.muted);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [bookingQrUrl, setBookingQrUrl] = useState('');

  useEffect(() => {
    const unsubConfig = subscribeVideoDisplayConfig(
      (next) => {
        setConfig(next);
        setLocalMuted(next.muted);
      },
      (connected) => {
        setCloudConnected(connected);
      }
    );

    const unsubHotel = onSnapshot(
      doc(db, 'publicHotelInfo', 'main'),
      (snap) => {
        if (snap.exists()) {
          setLiveHotelInfo(snap.data() as PublicHotelInfo);
        }
      },
      () => {
        // fallback silently
      }
    );

    const clockTimer = window.setInterval(() => setNow(new Date()), 15000);
    const slideTimer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % SLIDESHOW_IMAGES.length);
    }, 6500);
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);

    return () => {
      unsubConfig();
      unsubHotel();
      window.clearInterval(clockTimer);
      window.clearInterval(slideTimer);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const projectId = (
      (firebaseConfig as { projectId?: string }).projectId || 'xayxana-hotel-sonelay-ltd'
    ).trim();
    const firebaseAppBase = `https://${projectId}.firebaseapp.com`;
    const webAppBase = `https://${projectId}.web.app`;
    const currentOrigin = window.location.origin.replace(/\/+$/, '');
    const isLocalOrTemp =
      !currentOrigin ||
      currentOrigin.includes('run.app') ||
      currentOrigin.includes('localhost') ||
      currentOrigin.includes('127.0.0.1') ||
      currentOrigin.includes('googleusercontent');
    const publicOrigin =
      isLocalOrTemp || currentOrigin === webAppBase || currentOrigin === firebaseAppBase
        ? firebaseAppBase
        : currentOrigin;

    const onlineUrl = `${publicOrigin}/?section=booking`;
    void QRCode.toDataURL(onlineUrl, {
      width: 360,
      margin: 3,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => setBookingQrUrl(url))
      .catch(() => setBookingQrUrl(''));
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if blocked
    }
  };

  const parsedSource = useMemo(
    () =>
      config.mode === 'video' ? parseVideoUrl(config.videoUrl, localMuted) : { kind: 'none' as const },
    [config.mode, config.videoUrl, localMuted]
  );

  const hotelName = liveHotelInfo?.hotelName || 'Xayxana Hotel LTD';
  const hotelAddress =
    liveHotelInfo?.address || 'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ';
  const hotelPhone = liveHotelInfo?.phone || '020 22248543';

  const timeStr = now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dateStr = now.toLocaleDateString('lo-LA', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const currentSlide = SLIDESHOW_IMAGES[slideIndex];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-white select-none flex flex-col">
      {/* Background Video or Slideshow Stage */}
      <div className="relative flex-1 w-full h-full overflow-hidden">
        {parsedSource.kind === 'youtube' || parsedSource.kind === 'gdrive' ? (
          <iframe
            key={parsedSource.embedUrl}
            src={parsedSource.embedUrl}
            title="Hotel Video Display"
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        ) : parsedSource.kind === 'direct' ? (
          <video
            key={parsedSource.srcUrl}
            src={parsedSource.srcUrl}
            className="w-full h-full object-cover"
            autoPlay
            loop
            muted={localMuted}
            playsInline
          />
        ) : (
          <div className="relative w-full h-full">
            {SLIDESHOW_IMAGES.map((slide, idx) => (
              <img
                key={slide.caption}
                src={slide.src}
                alt={slide.caption}
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${
                  idx === slideIndex ? 'opacity-100' : 'opacity-0'
                }`}
              />
            ))}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-slate-950/50" />
            <div className="absolute left-6 sm:left-12 bottom-28 sm:bottom-32 max-w-3xl space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs sm:text-sm font-semibold">
                <span>{currentSlide.caption}</span>
              </div>
              <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-white drop-shadow-lg">
                {config.title || `ຍິນດີຕ້ອນຮັບສູ່ ${hotelName}`}
              </h2>
              <p className="text-sm sm:text-xl text-slate-100/95 drop-shadow">
                {config.subtitle || hotelAddress}
              </p>
            </div>
          </div>
        )}

        {/* Top Floating Brand & Controls Bar */}
        <div className="absolute top-0 inset-x-0 p-4 sm:p-6 flex items-center justify-between gap-4 bg-gradient-to-b from-slate-950/80 via-slate-950/35 to-transparent">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png?v=2"
              alt={hotelName}
              className="w-11 h-11 rounded-2xl object-cover border border-white/30 shadow-lg shrink-0"
            />
            <div className="min-w-0">
              <div className="text-base sm:text-2xl font-bold text-white drop-shadow truncate">
                {hotelName}
              </div>
              <div className="text-xs sm:text-sm text-teal-200 flex items-center gap-2 truncate">
                <Phone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-mono font-semibold">{hotelPhone}</span>
                <span className="hidden sm:inline text-white/70">· {hotelAddress}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {cloudConnected && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/25 border border-emerald-400/40 text-emerald-100 text-xs font-semibold backdrop-blur-sm">
                <Wifi className="w-3.5 h-3.5" />
                <span>ຈໍທີ 3 ອອນລາຍ</span>
              </span>
            )}
            <div className="text-right px-3 py-1.5 rounded-xl bg-slate-950/55 border border-white/15 backdrop-blur-sm">
              <div className="inline-flex items-center gap-1.5 text-base sm:text-xl font-mono font-bold text-amber-300 tabular-nums">
                <Clock className="w-4 h-4" />
                <span>{timeStr}</span>
              </div>
              <div className="text-[11px] text-slate-200">{dateStr}</div>
            </div>
            <button
              type="button"
              onClick={() => setLocalMuted((prev) => !prev)}
              className="p-2.5 rounded-xl bg-slate-950/60 hover:bg-slate-900 border border-white/20 text-white cursor-pointer"
              title={localMuted ? 'ເປີດສຽງ' : 'ປິດສຽງ'}
            >
              {localMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                isFullscreen
                  ? 'bg-slate-950/60 hover:bg-slate-900 border border-white/20 text-white'
                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-md'
              }`}
              title={isFullscreen ? 'ຫຍໍ້ຈໍ' : 'ລາກໄປຈໍ 3 ແລ້ວກົດ ເຕັມຈໍ (F11)'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 shrink-0" /> : <Maximize2 className="w-4 h-4 shrink-0" />}
              <span>{isFullscreen ? 'ຫຍໍ້ຈໍ' : 'ລາກໄປຈໍ 3 ແລ້ວກົດ ເຕັມຈໍ (F11)'}</span>
            </button>
          </div>
        </div>

        {/* Optional Corner Booking QR Overlay */}
        {config.showQr && (
          <div className="absolute right-5 sm:right-8 bottom-20 sm:bottom-24 rounded-2xl bg-white/95 text-slate-900 p-3 shadow-2xl border border-white/40 flex flex-col items-center text-center w-36 sm:w-44">
            {bookingQrUrl ? (
              <img
                src={bookingQrUrl}
                alt="QR ຈອງຫ້ອງອອນລາຍ"
                className="w-28 h-28 sm:w-32 sm:h-32 rounded-lg"
              />
            ) : (
              <QrCode className="w-20 h-20 text-slate-400" />
            )}
            <div className="text-[11px] font-bold text-slate-900 mt-1.5 leading-tight">
              ສະແກນຈອງຫ້ອງອອນລາຍ
            </div>
            <div className="text-[10px] text-teal-800 font-mono">{hotelPhone}</div>
          </div>
        )}
      </div>

      {/* Bottom Ticker Banner */}
      <footer className="bg-teal-950/95 border-t border-teal-700/60 px-5 sm:px-8 py-3 flex items-center justify-between gap-4">
        <div className="text-xs sm:text-sm font-medium text-teal-100 truncate">
          {config.tickerText ||
            `ຍິນດີຕ້ອນຮັບສູ່ ${hotelName} • ໂທສອບຖາມ: ${hotelPhone} • ບໍລິການຫ້ອງພັກ 24 ຊົ່ວໂມງ`}
        </div>
        <div className="text-[11px] font-mono text-amber-300 shrink-0 hidden sm:block">
          {hotelName}
        </div>
      </footer>
    </div>
  );
}
