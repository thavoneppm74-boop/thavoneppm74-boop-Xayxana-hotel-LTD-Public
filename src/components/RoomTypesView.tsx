import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BedDouble,
  Building2,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  ImagePlus,
  Maximize2,
  PartyPopper,
  Plus,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  BUILT_IN_ROOM_TYPE_PRESETS,
  MEETING_HALLS,
  convertGoogleDriveImageUrl,
  formatMoney,
  getMeetingHallOptions,
  getRoomTypeOptions,
  type CurrencyCode,
  type MeetingHallConfig,
  type ResolvedMeetingHallOption,
  type ResolvedRoomTypeOption,
  type Room,
  type RoomTypeConfig,
} from '../types/hotel';
import {
  deleteMeetingHallConfig,
  deleteRoomTypeConfig,
  seedDefaultMeetingHalls,
  seedDefaultRoomTypes,
  upsertMeetingHallConfig,
  upsertRoomTypeConfig,
} from '../lib/hotelService';
import { FormattedNumberInput } from './FormattedNumberInput';
import { DraggableModal } from './DraggableModal';
import { DEFAULT_ROOM_TYPE_IMAGES } from '../lib/defaultRoomImages';

interface RoomTypesViewProps {
  roomTypes: RoomTypeConfig[];
  meetingHalls?: MeetingHallConfig[];
  rooms: Room[];
  currency: CurrencyCode;
  isAdmin: boolean;
  uid: string;
  staffUids: string[];
}

export function RoomTypesView({
  roomTypes,
  meetingHalls = [],
  rooms,
  currency,
  isAdmin,
  uid,
  staffUids,
}: RoomTypesViewProps) {
  const [activeSection, setActiveSection] = useState<'all' | 'rooms' | 'halls'>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<ResolvedRoomTypeOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);

  // Meeting Hall CRUD State
  const [showHallModal, setShowHallModal] = useState(false);
  const [editingHall, setEditingHall] = useState<ResolvedMeetingHallOption | null>(null);
  const [confirmDeleteHallCode, setConfirmDeleteHallCode] = useState<string | null>(null);
  const [hallCode, setHallCode] = useState('');
  const [hallName, setHallName] = useState('');
  const [hallTypeLabel, setHallTypeLabel] = useState('ຫ້ອງປະຊຸມມາດຕະຖານ / ຈັດງານ');
  const [hallCapacity, setHallCapacity] = useState(80);
  const [hallBaseRate, setHallBaseRate] = useState(1500000);
  const [hallSupportsBanquet, setHallSupportsBanquet] = useState(true);
  const [hallDescription, setHallDescription] = useState('');
  const [hallIsPublic, setHallIsPublic] = useState(true);
  const [hallSortOrder, setHallSortOrder] = useState(1);

  // Room Type Form State
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [defaultRate, setDefaultRate] = useState(550000);
  const [capacity, setCapacity] = useState(2);
  const [areaSqm, setAreaSqm] = useState(28);
  const [description, setDescription] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [sortOrder, setSortOrder] = useState(10);
  const [previewError, setPreviewError] = useState(false);

  const options = useMemo(() => getRoomTypeOptions(roomTypes), [roomTypes]);
  const hallOptions = useMemo(() => getMeetingHallOptions(meetingHalls), [meetingHalls]);

  const savedCodeSet = useMemo(
    () => new Set(roomTypes.map((r) => r.code || r.id)),
    [roomTypes]
  );

  const savedHallCodeSet = useMemo(
    () => new Set(meetingHalls.map((h) => h.code || h.id)),
    [meetingHalls]
  );

  const unseededDefaultCount = useMemo(
    () => BUILT_IN_ROOM_TYPE_PRESETS.filter((p) => !savedCodeSet.has(p.code)).length,
    [savedCodeSet]
  );

  const unseededHallCount = useMemo(
    () => MEETING_HALLS.filter((h) => !savedHallCodeSet.has(h.code)).length,
    [savedHallCodeSet]
  );

  const roomCountByType = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rooms) {
      m.set(r.roomType, (m.get(r.roomType) ?? 0) + 1);
    }
    return m;
  }, [rooms]);

  const autoSeededRef = useRef(false);
  const autoSeededHallsRef = useRef(false);

  const previewResolvedUrl = useMemo(() => {
    const driveOrUrl = convertGoogleDriveImageUrl(photoUrl);
    if (driveOrUrl) return driveOrUrl;
    const key = (editingItem?.code || code).trim();
    return key ? DEFAULT_ROOM_TYPE_IMAGES[key] || '' : '';
  }, [photoUrl, editingItem, code]);

  const isUsingDefaultPublicImage =
    !convertGoogleDriveImageUrl(photoUrl) && Boolean(previewResolvedUrl);

  useEffect(() => {
    setPreviewError(false);
  }, [previewResolvedUrl]);

  // Auto-seed all built-in public website room types so their info is immediately available in DB
  useEffect(() => {
    if (autoSeededRef.current) return;
    if (!uid || unseededDefaultCount === 0) return;
    autoSeededRef.current = true;
    void seedDefaultRoomTypes({
      existingCodes: Array.from(savedCodeSet),
      uid,
      staffUids,
    });
  }, [uid, unseededDefaultCount, savedCodeSet, staffUids]);

  // Auto-seed built-in meeting halls ONLY when meetingHalls collection is completely empty
  useEffect(() => {
    if (autoSeededHallsRef.current) return;
    if (!uid || meetingHalls.length > 0 || unseededHallCount === 0) return;
    autoSeededHallsRef.current = true;
    void seedDefaultMeetingHalls({
      existingCodes: Array.from(savedHallCodeSet),
      uid,
      staffUids,
    });
  }, [uid, meetingHalls.length, unseededHallCount, savedHallCodeSet, staffUids]);

  function openCreateModal() {
    setEditingItem(null);
    setCode('');
    setName('');
    setDefaultRate(550000);
    setCapacity(2);
    setAreaSqm(28);
    setDescription('');
    setPhotoUrl('');
    setIsPublic(true);
    setSortOrder(options.length + 1);
    setPreviewError(false);
    setShowModal(true);
  }

  function openEditModal(opt: ResolvedRoomTypeOption) {
    setEditingItem(opt);
    setCode(opt.code);
    setName(opt.name);
    setDefaultRate(opt.defaultRate);
    setCapacity(opt.capacity);
    setAreaSqm(opt.areaSqm);
    setDescription(opt.description);
    setPhotoUrl(opt.photoUrl);
    setIsPublic(opt.isPublic);
    setSortOrder(opt.sortOrder);
    setPreviewError(false);
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const existingDoc = roomTypes.find((rt) => (rt.code || rt.id) === (editingItem?.code || code));
      const fallbackCode =
        editingItem?.code ||
        code.trim() ||
        `type_${Date.now().toString().slice(-5)}`;
      await upsertRoomTypeConfig({
        code: fallbackCode,
        name: name.trim(),
        defaultRate,
        capacity,
        areaSqm,
        description,
        photoUrl,
        isPublic,
        sortOrder,
        uid,
        staffUids,
        existing: existingDoc ?? null,
      });
      setShowModal(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleSeedDefaults() {
    setBusy(true);
    try {
      await seedDefaultRoomTypes({
        existingCodes: Array.from(savedCodeSet),
        uid,
        staffUids,
      });
    } finally {
      setBusy(false);
    }
  }

  function openCreateHallModal() {
    setEditingHall(null);
    setHallCode('');
    setHallName('');
    setHallTypeLabel('ຫ້ອງປະຊຸມມາດຕະຖານ / ຈັດງານ');
    setHallCapacity(80);
    setHallBaseRate(1500000);
    setHallSupportsBanquet(true);
    setHallDescription('');
    setHallIsPublic(true);
    setHallSortOrder(hallOptions.length + 1);
    setShowHallModal(true);
  }

  function openEditHallModal(hall: ResolvedMeetingHallOption) {
    setEditingHall(hall);
    setHallCode(hall.code);
    setHallName(hall.name);
    setHallTypeLabel(hall.typeLabel);
    setHallCapacity(hall.capacity);
    setHallBaseRate(hall.baseRatePerDay);
    setHallSupportsBanquet(hall.supportsBanquet);
    setHallDescription(hall.description);
    setHallIsPublic(hall.isPublic);
    setHallSortOrder(hall.sortOrder);
    setShowHallModal(true);
  }

  async function handleSaveHall(e: React.FormEvent) {
    e.preventDefault();
    if (!hallName.trim()) return;
    setBusy(true);
    try {
      const existingDoc = meetingHalls.find(
        (mh) => (mh.code || mh.id) === (editingHall?.code || hallCode)
      );
      const fallbackCode =
        editingHall?.code ||
        hallCode.trim() ||
        `hall_${Date.now().toString().slice(-5)}`;
      await upsertMeetingHallConfig({
        code: fallbackCode,
        name: hallName.trim(),
        typeLabel: hallTypeLabel.trim() || 'ຫ້ອງປະຊຸມ & ຈັດງານ',
        capacity: hallCapacity,
        baseRatePerDay: hallBaseRate,
        supportsBanquet: hallSupportsBanquet,
        description: hallDescription,
        isPublic: hallIsPublic,
        sortOrder: hallSortOrder,
        uid,
        staffUids,
        existing: existingDoc ?? null,
      });
      setShowHallModal(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            ປະເພດຫ້ອງພັກ &amp; ຫ້ອງປະຊຸມ ({options.length} ປະເພດ · {hallOptions.length} ຫ້ອງປະຊຸມ)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            ຈັດການປະເພດຫ້ອງພັກ, ຮູບພາບ Google Drive ແລະ ເພີ່ມ/ແກ້ໄຂຫ້ອງປະຊຸມ-ງານລ້ຽງ ເພື່ອໃຊ້ໃນໜ້າເວັບ ແລະ ຟອມຈອງອັດຕະໂນມັດ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unseededDefaultCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSeedDefaults()}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-teal-300 text-teal-900 text-xs font-medium rounded-lg hover:bg-teal-50 disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-teal-700" />
              <span>ບັນທຶກປະເພດມາດຕະຖານ ({unseededDefaultCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ເພີ່ມປະເພດຫ້ອງໃໝ່</span>
          </button>
          <button
            type="button"
            onClick={openCreateHallModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-medium rounded-lg hover:from-indigo-700 hover:to-purple-700 cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>ເພີ່ມຫ້ອງປະຊຸມໃໝ່</span>
          </button>
        </div>
      </div>

      {/* Section Filter Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap items-center gap-1.5">
        {(
          [
            { key: 'all', label: `ສະແດງທັງໝົດ (${options.length + hallOptions.length})` },
            { key: 'rooms', label: `ປະເພດຫ້ອງພັກ (${options.length})` },
            { key: 'halls', label: `ຫ້ອງປະຊຸມ & ສະຖານທີ່ຈັດງານ (${hallOptions.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveSection(tab.key)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
              activeSection === tab.key
                ? tab.key === 'halls'
                  ? 'bg-gradient-to-r from-indigo-100 via-purple-50 to-sky-100 border-indigo-400 text-indigo-950'
                  : 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-400 text-teal-950'
                : 'border-transparent text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeSection !== 'halls' && (
        <>

      {/* Google Drive Share Guide Strip */}
      <div className="bg-gradient-to-r from-teal-50/90 via-emerald-50/45 to-sky-50/90 border border-teal-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
            <FolderOpen className="w-4 h-4" />
          </div>
          <div className="text-xs text-slate-700 space-y-0.5">
            <div className="font-semibold text-slate-900">
              ວິທີໃສ່ຮູບພາບຫ້ອງພັກຈາກ Google Drive ແບບງ່າຍ
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              1) ອັບໂຫຼດຮູບໃສ່ Google Drive → 2) ກົດ Share ແລ້ວເລືອກ{' '}
              <span className="font-semibold text-teal-900">&quot;Anyone with the link (ທຸກຄົນທີ່ມີລິ້ງ)&quot;</span>{' '}
              → 3) ກັອບປີ້ລິ້ງມາວາງໃສ່ຊ່ອງ URL ຮູບພາບ ລະບົບຈະແປງໃຫ້ອັດຕະໂນມັດ.
            </p>
          </div>
        </div>
        <div className="text-xs font-mono text-teal-900 shrink-0 tabular-nums">
          ທັງໝົດ {options.length} ປະເພດຫ້ອງ
        </div>
      </div>

      {/* Room Types Grid */}
      <div className="grid grid-cols-3 gap-3 sm:gap-5">
        {options.map((opt) => {
          const resolvedImg =
            convertGoogleDriveImageUrl(opt.photoUrl) ||
            DEFAULT_ROOM_TYPE_IMAGES[opt.code] ||
            '';
          const roomCount = roomCountByType.get(opt.code) ?? 0;
          const isSavedInDb = savedCodeSet.has(opt.code);

          return (
            <article
              key={opt.code}
              className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-teal-400 transition-colors"
            >
              {/* Photo Header */}
              <div className="relative aspect-[16/10] bg-gradient-to-br from-slate-100 via-teal-50/40 to-stone-100 overflow-hidden">
                {resolvedImg ? (
                  <img
                    src={resolvedImg}
                    alt={opt.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2 p-4 text-center">
                    <ImagePlus className="w-8 h-8 text-teal-600/60" />
                    <span className="text-[11px] text-slate-500">
                      ຍັງບໍ່ໄດ້ເພີ່ມຮູບ Google Drive · ກົດແກ້ໄຂເພື່ອວາງລິ້ງຮູບ
                    </span>
                  </div>
                )}

                <div className="absolute top-3 left-3 flex items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-md bg-slate-950/75 text-white font-mono text-[11px] font-semibold">
                    {opt.code}
                  </span>
                  {opt.isCustom && (
                    <span className="px-2 py-1 rounded-md bg-fuchsia-700/90 text-white text-[10px] font-semibold">
                      ເພີ່ມເອງ
                    </span>
                  )}
                </div>

                <div className="absolute top-3 right-3">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold ${
                      opt.isPublic
                        ? 'bg-emerald-700/90 text-white'
                        : 'bg-slate-800/85 text-slate-200'
                    }`}
                  >
                    {opt.isPublic ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    <span>{opt.isPublic ? 'ໂຊໜ້າເວັບ' : 'ຊ່ອນໜ້າເວັບ'}</span>
                  </span>
                </div>

                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                  <span className="px-3 py-1 rounded-lg bg-white/95 text-slate-950 font-mono text-xs font-bold tabular-nums shadow-xs">
                    {formatMoney(opt.defaultRate, currency)} / ຄືນ
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-slate-950/75 text-amber-200 font-mono text-[11px] font-semibold tabular-nums">
                    ມີ {roomCount} ຫ້ອງ
                  </span>
                </div>
              </div>

              {/* Card Body */}
              <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 leading-snug">{opt.name}</h3>
                    {isSavedInDb && (
                      <span title="ບັນທຶກໃນຖານຂໍ້ມູນແລ້ວ" className="shrink-0 mt-0.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {opt.description || 'ບໍ່ມີຄຳອະທິບາຍເພີ່ມເຕີມ'}
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-600 font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-teal-700" />
                      {opt.capacity} ທ່ານ
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <Maximize2 className="w-3.5 h-3.5 text-teal-700" />
                      {opt.areaSqm} ຕລມ.
                    </span>
                    {opt.photoUrl && (
                      <a
                        href={opt.photoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-teal-700 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>ລິ້ງຮູບ</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(opt)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-teal-50 text-teal-900 border border-teal-200 rounded-xl hover:bg-teal-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>ແກ້ໄຂ &amp; ໃສ່ຮູບ Drive</span>
                    </button>

                    {isAdmin && opt.isCustom && isSavedInDb && (
                      confirmDeleteCode === opt.code ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await deleteRoomTypeConfig(opt.code);
                              setConfirmDeleteCode(null);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl hover:bg-rose-700 cursor-pointer"
                        >
                          ຢືນຢັນລຶບ
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCode(opt.code)}
                          className="p-2 border border-slate-200 text-rose-600 rounded-xl hover:bg-rose-50 cursor-pointer"
                          title="ລຶບປະເພດຫ້ອງນີ້"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
        </>
      )}

      {/* Meeting & Banquet Halls Management Section */}
      {activeSection !== 'rooms' && (
        <section className="space-y-4 pt-2">
          <div className="bg-gradient-to-r from-indigo-50/90 via-purple-50/50 to-sky-50/90 border border-indigo-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-indigo-700 text-white flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="text-xs text-slate-700 space-y-0.5">
                <div className="font-semibold text-indigo-950">
                  ຫ້ອງປະຊຸມ &amp; ສະຖານທີ່ຈັດງານລ້ຽງ ({hallOptions.length} ຫ້ອງ)
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  ຫ້ອງທີ່ເພີ່ມຢູ່ບ່ອນນີ້ຈະສະແດງໃນໜ້າຈອງອອນລາຍສາທາລະນະ ແລະ ລາຍການຫ້ອງສຳລັບຈອງປະຊຸມ/ງານລ້ຽງໃນລະບົບອັດຕະໂນມັດ
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {unseededHallCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await seedDefaultMeetingHalls({
                        existingCodes: Array.from(savedHallCodeSet),
                        uid,
                        staffUids,
                      });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-indigo-300 text-indigo-900 text-xs font-medium rounded-lg hover:bg-indigo-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-700" />
                  <span>ໂຫຼດຫ້ອງປະຊຸມມາດຕະຖານ ({unseededHallCount})</span>
                </button>
              )}
              <button
                type="button"
                onClick={openCreateHallModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-700 text-white text-xs font-semibold rounded-lg hover:bg-indigo-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ເພີ່ມຫ້ອງປະຊຸມ</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {hallOptions.map((hall) => {
              const isSavedInDb = savedHallCodeSet.has(hall.code);
              return (
                <article
                  key={hall.code}
                  className="bg-gradient-to-br from-white via-indigo-50/35 to-purple-50/40 border border-indigo-200 rounded-2xl p-4 flex flex-col justify-between gap-4 hover:border-indigo-400 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-950 text-white font-mono text-[10px] font-semibold">
                        {hall.code}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                          hall.isPublic
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {hall.isPublic ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        <span>{hall.isPublic ? 'ໂຊໜ້າເວັບ' : 'ຊ່ອນໜ້າເວັບ'}</span>
                      </span>
                    </div>

                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-900 leading-snug">
                          {hall.name}
                        </h3>
                        {isSavedInDb && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <div className="text-[11px] font-semibold text-indigo-800 mt-0.5">
                        {hall.typeLabel}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                      {hall.description || 'ບໍ່ມີຄຳອະທິບາຍເພີ່ມເຕີມ'}
                    </p>

                    <div className="pt-2 border-t border-indigo-100 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Users className="w-3.5 h-3.5 text-indigo-700" />
                          ຮອງຮັບ:
                        </span>
                        <span className="font-mono font-bold text-slate-900">
                          {hall.capacity} ທ່ານ
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">ລາຄາເລີ່ມຕົ້ນ / ມື້:</span>
                        <span className="font-mono font-bold text-indigo-950 tabular-nums">
                          {formatMoney(hall.baseRatePerDay, currency)}
                        </span>
                      </div>
                      {hall.supportsBanquet && (
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 pt-0.5">
                          <PartyPopper className="w-3 h-3" />
                          <span>ຮອງຮັບຈັດງານລ້ຽງ / ໂຕະອາຫານ</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-indigo-100">
                    <button
                      type="button"
                      onClick={() => openEditHallModal(hall)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-indigo-50 text-indigo-950 border border-indigo-200 rounded-xl hover:bg-indigo-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>ແກ້ໄຂ</span>
                    </button>

                    {isAdmin && isSavedInDb && (
                      confirmDeleteHallCode === hall.code ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await deleteMeetingHallConfig(hall.code);
                              setConfirmDeleteHallCode(null);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl hover:bg-rose-700 cursor-pointer"
                        >
                          ຢືນຢັນລຶບ
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteHallCode(hall.code)}
                          className="p-2 border border-slate-200 text-rose-600 rounded-xl hover:bg-rose-50 cursor-pointer"
                          title="ລຶບຫ້ອງປະຊຸມນີ້"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Draggable Modal: Add / Edit Room Type */}
      <DraggableModal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editingItem ? `ແກ້ໄຂປະເພດຫ້ອງ: ${editingItem.name}` : 'ເພີ່ມປະເພດຫ້ອງພັກໃໝ່'}
        icon={<BedDouble className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-xl"
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-sky-50"
      >
        <div className="p-6">
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              {!editingItem && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-1.5">
                  <label className="block text-xs font-semibold text-sky-950">
                    ດຶງຂໍ້ມູນປະເພດຫ້ອງຈາກໜ້າເວັບສາທາລະນະ (ຖ້າແມ່ນອັນດຽວກັນ)
                  </label>
                  <select
                    value={BUILT_IN_ROOM_TYPE_PRESETS.some((p) => p.code === code) ? code : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setCode('');
                        setName('');
                        setDefaultRate(550000);
                        setCapacity(2);
                        setAreaSqm(28);
                        setDescription('');
                        setPhotoUrl('');
                        setIsPublic(true);
                        setSortOrder(options.length + 1);
                        return;
                      }
                      const preset = BUILT_IN_ROOM_TYPE_PRESETS.find((p) => p.code === val);
                      if (preset) {
                        const existingDoc = roomTypes.find(
                          (rt) => (rt.code || rt.id) === preset.code
                        );
                        setCode(preset.code);
                        setName(existingDoc?.name || preset.name);
                        setDefaultRate(existingDoc?.defaultRate ?? preset.defaultRate);
                        setCapacity(existingDoc?.capacity ?? preset.capacity);
                        setAreaSqm(existingDoc?.areaSqm ?? preset.areaSqm);
                        setDescription(existingDoc?.description || preset.description);
                        setPhotoUrl(existingDoc?.photoUrl || '');
                        setIsPublic(existingDoc?.isPublic ?? true);
                        setSortOrder(existingDoc?.sortOrder ?? preset.sortOrder);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-sky-300 rounded-lg bg-white text-slate-800"
                  >
                    <option value="">-- ປ້ອນຂໍ້ມູນປະເພດຫ້ອງໃໝ່ເອງ --</option>
                    {BUILT_IN_ROOM_TYPE_PRESETS.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} ({formatMoney(p.defaultRate, currency)} / ຄືນ · {p.capacity} ທ່ານ · {p.areaSqm} ຕລມ.)
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-sky-800">
                    ເລືອກປະເພດຫ້ອງຂ້າງເທິງເພື່ອດຶງຂໍ້ມູນ ແລະ ຮູບມາດຕະຖານຈາກໜ້າເວັບມາໃສ່ທັນທີ, ຫຼື ປ້ອນໃໝ່ເອງຖ້າມີປະເພດເພີ່ມເຕີມ.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ລະຫັດ (Code ອັງກິດ) *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingItem)}
                    maxLength={40}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                    placeholder="ເຊັ່ນ: family_vip"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ຊື່ປະເພດຫ້ອງພັກ *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="ເຊັ່ນ: ຫ້ອງຄອບຄົວໃຫຍ່ (Family Villa)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ລາຄາມາດຕະຖານ / ຄືນ *
                  </label>
                  <FormattedNumberInput
                    min={0}
                    required
                    allowDecimal={currency === 'USD'}
                    value={defaultRate}
                    onChange={setDefaultRate}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ຮອງຮັບ (ຄົນ)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ຂະໜາດ (ຕລມ.)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={areaSqm}
                    onChange={(e) => setAreaSqm(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ລາຍລະອຽດຫ້ອງພັກ (ສະແດງໜ້າເວັບ)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="ເຊັ່ນ: ຕຽງຄູ່ 2 ຕຽງ, ລະບຽງຊົມວິວ, ອາຫານເຊົ້າຟຣີ, Wi-Fi ຄວາມໄວສູງ..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {/* Google Drive Share Link Input & Live Preview */}
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-teal-950 mb-1">
                    ລິ້ງຮູບພາບຈາກ Google Drive Share (ຫຼື URL ຮູບພາບ)
                  </label>
                  <input
                    type="url"
                    maxLength={1000}
                    value={photoUrl}
                    onChange={(e) => setPhotoUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/1AbCdEfGh.../view?usp=sharing"
                    className="w-full px-3 py-2 text-xs border border-teal-300 rounded-lg font-mono bg-white"
                  />
                  <p className="text-[11px] text-slate-600 mt-1">
                    ກົດ Share ໃນ Google Drive ເປັນ &quot;Anyone with the link&quot; ແລ້ວວາງລິ້ງທີ່ນີ້.
                  </p>
                </div>

                {previewResolvedUrl && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-700">
                      {isUsingDefaultPublicImage
                        ? 'ຕົວຢ່າງຮູບມາດຕະຖານຈາກໜ້າເວັບສາທາລະນະ (ສາມາດປ່ຽນດ້ວຍລິ້ງ Google Drive ຂ້າງເທິງໄດ້):'
                        : 'ຕົວຢ່າງຮູບທີ່ຈະສະແດງ:'}
                    </div>
                    <div className="relative aspect-[16/9] max-h-48 w-full rounded-xl overflow-hidden border border-slate-200 bg-white">
                      {!previewError ? (
                        <img
                          src={previewResolvedUrl}
                          alt="Preview"
                          referrerPolicy="no-referrer"
                          onError={() => setPreviewError(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-xs text-rose-700 bg-rose-50">
                          <p className="font-semibold">ບໍ່ສາມາດໂຫຼດຮູບຈາກລິ້ງນີ້ໄດ້</p>
                          <p className="text-[11px] mt-1 text-rose-600">
                            ກະລຸນາກວດສອບວ່າໃນ Google Drive ໄດ້ຕັ້ງຄ່າ Share ເປັນ &quot;ທຸກຄົນທີ່ມີລິ້ງ (Anyone with the link)&quot; ແລ້ວ.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                  />
                  <span>ສະແດງປະເພດຫ້ອງນີ້ຢູ່ໜ້າເວັບສາທາລະນະ</span>
                </label>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ລຳດັບການສະແດງຜົນ
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Number(e.target.value))}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກປະເພດຫ້ອງ'}
                </button>
              </div>
            </form>
        </div>
      </DraggableModal>

      {/* Draggable Modal: Add / Edit Meeting Hall */}
      <DraggableModal
        open={showHallModal}
        onClose={() => setShowHallModal(false)}
        title={editingHall ? `ແກ້ໄຂຫ້ອງປະຊຸມ: ${editingHall.name}` : 'ເພີ່ມຫ້ອງປະຊຸມ / ສະຖານທີ່ຈັດງານໃໝ່'}
        icon={<Building2 className="w-5 h-5 text-indigo-700" />}
        maxWidthClass="max-w-xl"
        headerClassName="bg-gradient-to-r from-indigo-50 via-purple-50 to-sky-50"
      >
        <form onSubmit={(e) => void handleSaveHall(e)} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ລະຫັດ (Code ອັງກິດ) *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editingHall)}
                maxLength={40}
                value={hallCode}
                onChange={(e) => setHallCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
                placeholder="ເຊັ່ນ: hall_f3"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຊື່ຫ້ອງປະຊຸມ / ສະຖານທີ່ *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={hallName}
                onChange={(e) => setHallName(e.target.value)}
                placeholder="ເຊັ່ນ: ຫ້ອງປະຊຸມຊັ້ນ 3 / ສວນຈັດງານລ້ຽງ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ປະເພດ / ຄຳນິຍາມຫ້ອງ
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={hallTypeLabel}
                onChange={(e) => setHallTypeLabel(e.target.value)}
                placeholder="ເຊັ່ນ: ຫ້ອງປະຊຸມໃຫຍ່ & ຫ້ອງຈັດງານລ້ຽງ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຮອງຮັບ (ທ່ານ) *
              </label>
              <input
                type="number"
                min={1}
                max={5000}
                required
                value={hallCapacity}
                onChange={(e) => setHallCapacity(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ລາຄາເລີ່ມຕົ້ນຕໍ່ມື້ *
              </label>
              <FormattedNumberInput
                min={0}
                required
                allowDecimal={currency === 'USD'}
                value={hallBaseRate}
                onChange={setHallBaseRate}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ລຳດັບການສະແດງຜົນ
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={hallSortOrder}
                onChange={(e) => setHallSortOrder(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ລາຍລະອຽດຫ້ອງປະຊຸມ (ສະແດງໜ້າເວັບ)
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={hallDescription}
              onChange={(e) => setHallDescription(e.target.value)}
              placeholder="ເຊັ່ນ: ພ້ອມເວທີ, ຈໍ LED, ລະບົບສຽງ..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-slate-800">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hallSupportsBanquet}
                onChange={(e) => setHallSupportsBanquet(e.target.checked)}
              />
              <span>ຮອງຮັບຈັດງານລ້ຽງ (Banquet)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hallIsPublic}
                onChange={(e) => setHallIsPublic(e.target.checked)}
              />
              <span>ສະແດງຢູ່ໜ້າເວັບສາທາລະນະ</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowHallModal(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold bg-indigo-700 text-white rounded-lg hover:bg-indigo-800 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຫ້ອງປະຊຸມ'}
            </button>
          </div>
        </form>
      </DraggableModal>
    </div>
  );
}
