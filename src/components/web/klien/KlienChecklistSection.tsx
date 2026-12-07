import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ClipboardList,
  Calendar,
  Clock,
  CheckCircle2,
  ChevronDown,
  FileDown,
  ShieldCheck,
  MapPin,
  Table,
} from 'lucide-react';
import { useCleaning } from '../../../context/CleaningContext';
import { Area, ChecklistLocation, ChecklistLocationCategory } from '../../../types';
import { renderParameterIcon } from '../../common/ChecklistParameterIcons';
import {
  exportChecklistToPDF,
  getProjectKop,
  toBKRCode,
} from '../../../utils/pdfExport';
import {
  STANDARD_TOILET_PARAMETERS,
  findMatchingSlotItem,
  calculateShiftChecklistStats,
  ensureCompleteSlotItems,
} from '../../../utils/checklistHelper';
import {
  getTodayDateString,
  getCurrentHourRangeLabel,
  findShiftForCurrentTime,
} from '../../../utils/shiftUtils';
import {
  findSavedResultForItem,
  getMcpDropdownOptions,
  getTodayScheduledMcpItems,
  isMcpOnlyOptionId,
  normalizeMcpAreaKey,
  resolveSelectedAreaKey,
} from '../../../utils/mcpChecklist';

interface ShiftSlotDefinition {
  hour: number;
  dateStr: string;
  isNextDay: boolean;
  timeLabel: string;
}

function mapAreaTypeToChecklistCategory(
  type: Area['type'] | undefined,
  name: string
): ChecklistLocationCategory {
  const combined = `${name} ${type || ''}`.toLowerCase();
  if (
    type === 'toilet' ||
    combined.includes('toilet') ||
    combined.includes('wc') ||
    combined.includes('urinoir') ||
    combined.includes('kamar mandi') ||
    combined.includes('kloset')
  ) {
    return 'toilet';
  }
  if (
    type === 'corridor' ||
    combined.includes('koridor') ||
    combined.includes('hallway') ||
    combined.includes('selasar') ||
    combined.includes('tangga')
  ) {
    return 'koridor';
  }
  if (
    type === 'pantry' ||
    combined.includes('pantry') ||
    combined.includes('dapur') ||
    combined.includes('food court') ||
    combined.includes('pujasera') ||
    combined.includes('kantin')
  ) {
    return 'pantry';
  }
  if (
    type === 'lift' ||
    type === 'escalator' ||
    combined.includes('lift') ||
    combined.includes('eskalator') ||
    combined.includes('elevator')
  ) {
    return 'lift';
  }
  if (
    combined.includes('musholla') ||
    combined.includes('masjid') ||
    combined.includes('mushola') ||
    combined.includes('tempat wudhu')
  ) {
    return 'musholla';
  }
  return 'public_area';
}

export const KlienChecklistSection: React.FC = () => {
  const {
    activeProject,
    areas,
    checklistLocations,
    checklistTemplates,
    getOrCreateDailyChecklist,
    ensureDailyChecklist,
    shifts: allShifts,
    getProjectShifts,
    uploadedMcpPrograms,
    mcpChecklistResults,
    companyProfile,
  } = useCleaning();

  // Strictly scope shifts to the logged-in user's active project location
  const shifts = useMemo(() => {
    if (!activeProject?.id) return [];
    return getProjectShifts(activeProject.id);
  }, [getProjectShifts, activeProject?.id, activeProject?.shiftIds, allShifts]);

  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateString());
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');
  const [selectedShiftId, setSelectedShiftId] = useState<string>(() =>
    shifts.length > 0 ? findShiftForCurrentTime(shifts) : 'all_24'
  );
  const hasUserSelectedShiftRef = useRef(false);
  const lastProjectIdRef = useRef<string | undefined>(activeProject?.id);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  // Real-time interval to keep Rentang Jam Sekarang & date rollover up to date
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime((prev) => {
        const next = new Date();
        const prevDate = getTodayDateString(prev);
        const nextDate = getTodayDateString(next);
        if (prevDate !== nextDate) {
          setSelectedDate((curSel) => (curSel === prevDate ? nextDate : curSel));
        }
        return next;
      });
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // Automatically select matching shift for active project (or 24 Jam when no project shift configured)
  useEffect(() => {
    if (lastProjectIdRef.current !== activeProject?.id) {
      lastProjectIdRef.current = activeProject?.id;
      hasUserSelectedShiftRef.current = false;
      setSelectedLocationId('');
    }

    if (!activeProject?.id) {
      if (selectedShiftId !== 'all_24') setSelectedShiftId('all_24');
      return;
    }

    if (!shifts || shifts.length === 0) {
      if (selectedShiftId !== 'all_24') setSelectedShiftId('all_24');
      return;
    }

    const exists =
      selectedShiftId === 'all_24' || shifts.some((s) => s.id === selectedShiftId);
    if (!hasUserSelectedShiftRef.current || !exists) {
      const matchedShiftId = findShiftForCurrentTime(shifts, new Date());
      if (matchedShiftId && matchedShiftId !== selectedShiftId) {
        setSelectedShiftId(matchedShiftId);
      } else if (!exists) {
        setSelectedShiftId(shifts[0]?.id || 'all_24');
      }
    }
  }, [shifts, activeProject?.id, selectedShiftId]);

  // Scheduled MCP checklist items for selectedDate & activeProject
  const selectedDateObj = useMemo(() => {
    const parts = selectedDate.split('-').map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    return new Date();
  }, [selectedDate]);

  // Unify Area Proyek options strictly for the activeProject (ChecklistLocations + Areas + MCP)
  const projectLocations = useMemo<ChecklistLocation[]>(() => {
    if (!activeProject?.id) return [];
    const list: ChecklistLocation[] = [...checklistLocations];
    const coveredAreaIds = new Set(
      list.map((l) => l.areaId).filter((id): id is string => Boolean(id))
    );
    const coveredNames = new Set(list.map((l) => normalizeMcpAreaKey(l.name)));

    for (const area of areas) {
      const normName = normalizeMcpAreaKey(area.name);
      if (coveredAreaIds.has(area.id) || (normName && coveredNames.has(normName))) {
        continue;
      }
      coveredAreaIds.add(area.id);
      if (normName) coveredNames.add(normName);
      list.push({
        id: area.id,
        areaId: area.id,
        projectId: area.projectId || activeProject.id,
        companyId: area.companyId || activeProject.companyId,
        company_id: area.company_id || activeProject.company_id,
        name: area.name,
        floor: area.floor || '-',
        code: area.code || '-',
        category: mapAreaTypeToChecklistCategory(area.type, area.name),
      });
    }
    return list;
  }, [activeProject?.id, activeProject?.companyId, activeProject?.company_id, checklistLocations, areas]);

  const scheduledMcpItemsForDate = useMemo(() => {
    if (!activeProject?.id) return [];
    return getTodayScheduledMcpItems(uploadedMcpPrograms, projectLocations, selectedDateObj);
  }, [activeProject?.id, uploadedMcpPrograms, projectLocations, selectedDateObj]);

  const areaDropdownOptions = useMemo(() => {
    if (!activeProject?.id) return [];
    return getMcpDropdownOptions(scheduledMcpItemsForDate, projectLocations);
  }, [activeProject?.id, scheduledMcpItemsForDate, projectLocations]);

  // Synchronize selectedLocationId when active project or project areas update
  useEffect(() => {
    if (areaDropdownOptions.length === 0) {
      if (selectedLocationId !== '') setSelectedLocationId('');
      return;
    }
    const exists = areaDropdownOptions.some((opt) => opt.value === selectedLocationId);
    if (!exists) {
      setSelectedLocationId(areaDropdownOptions[0].value);
    }
  }, [activeProject?.id, areaDropdownOptions, selectedLocationId]);

  const currentLocation = useMemo<ChecklistLocation | undefined>(() => {
    if (!activeProject?.id) return undefined;
    const direct = projectLocations.find((l) => l.id === selectedLocationId);
    if (direct) return direct;
    if (isMcpOnlyOptionId(selectedLocationId)) {
      const opt = areaDropdownOptions.find((o) => o.value === selectedLocationId);
      if (opt) {
        return {
          id: opt.value,
          projectId: activeProject.id,
          companyId: activeProject.companyId,
          company_id: activeProject.company_id,
          name: opt.label,
          floor: '-',
          code: 'MCP',
          category: 'public_area',
        };
      }
    }
    return projectLocations[0];
  }, [activeProject?.id, activeProject?.companyId, activeProject?.company_id, projectLocations, areaDropdownOptions, selectedLocationId]);

  const selectedAreaKey = useMemo(
    () => resolveSelectedAreaKey(selectedLocationId, projectLocations),
    [selectedLocationId, projectLocations]
  );

  useEffect(() => {
    if (activeProject?.id && currentLocation?.id && selectedDate && !isMcpOnlyOptionId(currentLocation.id)) {
      ensureDailyChecklist(activeProject.id, currentLocation.id, selectedDate);
    }
  }, [activeProject?.id, currentLocation?.id, selectedDate, ensureDailyChecklist]);

  const currentDailyChecklist =
    activeProject?.id && currentLocation?.id
      ? getOrCreateDailyChecklist(activeProject.id, currentLocation.id, selectedDate)
      : null;

  // Helper date formatter (DD/MM/YYYY) with optional day offset
  const computeDateFormatted = (dateInput: string, offsetDays = 0): string => {
    const parts = dateInput.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10) + offsetDays;
      const dateObj = new Date(y, m, d);
      const dd = String(dateObj.getDate()).padStart(2, '0');
      const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
      const yyyy = dateObj.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
    return dateInput;
  };

  // Indonesian long date display
  const formattedSelectedDate = useMemo(() => {
    try {
      const [y, m, d] = selectedDate.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);
      return dateObj.toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return selectedDate;
    }
  }, [selectedDate]);

  const activeShift = useMemo(() => {
    if (selectedShiftId === 'all_24' || !shifts || shifts.length === 0) return undefined;
    return shifts.find((s) => s.id === selectedShiftId);
  }, [shifts, selectedShiftId]);

  // Dynamically compute the time slots and corresponding dates strictly from the selected shift or 24-hour full mode
  const shiftSlotDefs = useMemo<ShiftSlotDefinition[]>(() => {
    const curDateStr = computeDateFormatted(selectedDate, 0);
    const nextDateStr = computeDateFormatted(selectedDate, 1);

    if (selectedShiftId === 'all_24' || !activeShift) {
      return Array.from({ length: 24 }, (_, h) => {
        const hStr = h.toString().padStart(2, '0');
        const nextHStr = ((h + 1) === 24 ? 24 : (h + 1) % 24).toString().padStart(2, '0');
        return {
          hour: h,
          dateStr: curDateStr,
          isNextDay: false,
          timeLabel: `${hStr}.00 - ${nextHStr}.00`,
        };
      });
    }

    const parseHour = (raw: string | undefined, fallbackH: number) => {
      if (!raw) return fallbackH;
      const num = parseInt(String(raw).trim().split(/[:.]/)[0] || '', 10);
      return Number.isNaN(num) ? fallbackH : num;
    };

    const startH = parseHour(activeShift.startTime, 7);
    const endH = parseHour(activeShift.endTime, 15);

    const defs: ShiftSlotDefinition[] = [];

    if (startH === endH) {
      for (let i = 0; i < 24; i++) {
        const h = (startH + i) % 24;
        const isNext = startH + i >= 24;
        const hStr = h.toString().padStart(2, '0');
        const nextHStr = ((h + 1) === 24 ? 24 : (h + 1) % 24).toString().padStart(2, '0');
        defs.push({
          hour: h,
          dateStr: isNext ? nextDateStr : curDateStr,
          isNextDay: isNext,
          timeLabel: `${hStr}.00 - ${nextHStr}.00`,
        });
      }
    } else if (startH < endH) {
      for (let h = startH; h < endH; h++) {
        const hStr = h.toString().padStart(2, '0');
        const nextHStr = (h + 1).toString().padStart(2, '0');
        defs.push({
          hour: h,
          dateStr: curDateStr,
          isNextDay: false,
          timeLabel: `${hStr}.00 - ${nextHStr}.00`,
        });
      }
    } else {
      for (let h = startH; h < 24; h++) {
        const hStr = h.toString().padStart(2, '0');
        const nextHStr = (h + 1 === 24 ? 24 : h + 1).toString().padStart(2, '0');
        defs.push({
          hour: h,
          dateStr: curDateStr,
          isNextDay: false,
          timeLabel: `${hStr}.00 - ${nextHStr}.00`,
        });
      }
      for (let h = 0; h < endH; h++) {
        const hStr = h.toString().padStart(2, '0');
        const nextHStr = (h + 1).toString().padStart(2, '0');
        defs.push({
          hour: h,
          dateStr: nextDateStr,
          isNextDay: true,
          timeLabel: `${hStr}.00 - ${nextHStr}.00`,
        });
      }
    }

    return defs;
  }, [selectedShiftId, activeShift, selectedDate]);

  const shiftSlotHours = useMemo(() => shiftSlotDefs.map((d) => d.hour), [shiftSlotDefs]);

  const standardToiletHeaders = STANDARD_TOILET_PARAMETERS.map((param) => ({
    key: param.key,
    id: param.id,
    name: param.name,
    icon: renderParameterIcon(param.name, 18, 'text-sky-700'),
  }));

  const firstSlot = currentDailyChecklist?.hourlySlots[0];
  const isToiletCategory = currentLocation?.category === 'toilet';

  const tableColumns = isToiletCategory
    ? standardToiletHeaders
    : (firstSlot?.items || []).slice(0, 11).map((it) => ({
        key: it.itemId,
        id: it.itemId,
        name: it.itemName,
        icon: renderParameterIcon(it.itemName, 18, 'text-sky-700'),
      }));

  // Hourly slots matching active shift (or 24 hours) with date and time metadata
  const displayedSlotsWithMeta = useMemo(() => {
    const category = currentLocation?.category || 'toilet';
    return shiftSlotDefs.map((def) => {
      const rawSlot = currentDailyChecklist?.hourlySlots?.find((s) => s.hour === def.hour);
      if (rawSlot) {
        return {
          ...rawSlot,
          items: ensureCompleteSlotItems(rawSlot.items || [], category, checklistTemplates),
          timeLabel: def.timeLabel,
          dateStr: def.dateStr,
          isNextDay: def.isNextDay,
        };
      }
      return {
        hour: def.hour,
        hourLabel: def.timeLabel,
        timeLabel: def.timeLabel,
        dateStr: def.dateStr,
        isNextDay: def.isNextDay,
        status: 'pending' as const,
        checkedBy: '',
        supervisorVerified: false,
        items: ensureCompleteSlotItems([], category, checklistTemplates),
      };
    });
  }, [shiftSlotDefs, currentDailyChecklist, currentLocation, checklistTemplates]);

  // Stats calculation matching Inspeksi Report / Ceklist Kebersihan Area
  const {
    totalSlots,
    cleanSlots,
    availableItemsCount,
    dirtyFindingsCount,
    cleanlinessRate,
  } = useMemo(
    () => calculateShiftChecklistStats(displayedSlotsWithMeta, tableColumns),
    [displayedSlotsWithMeta, tableColumns]
  );

  const handleDownloadPDF = () => {
    if (!currentDailyChecklist || !currentLocation) return;
    setIsDownloadingPdf(true);

    const slotDateMap: Record<number, string> = {};
    shiftSlotDefs.forEach((def) => {
      slotDateMap[def.hour] = def.dateStr;
    });

    try {
      exportChecklistToPDF({
        dailyChecklist: currentDailyChecklist,
        location: currentLocation,
        project: activeProject,
        kopSurat: getProjectKop(activeProject, companyProfile),
        allowedHours: shiftSlotHours,
        shiftName: activeShift ? activeShift.name : '24 Jam Penuh',
        shiftHoursText: activeShift
          ? `${activeShift.startTime} - ${activeShift.endTime} WIB (${activeShift.durationText || `${activeShift.workHoursDuration || 8} Jam`})`
          : '00:00 - 24:00 WIB (24 Jam Penuh)',
        slotDateMap,
      });
    } catch (err) {
      console.error('Error exporting checklist PDF:', err);
    } finally {
      setTimeout(() => setIsDownloadingPdf(false), 800);
    }
  };

  const todayFormatted = useMemo(
    () => computeDateFormatted(getTodayDateString(currentTime), 0),
    [currentTime]
  );

  return (
    <div className="space-y-5">
      {/* FILTER & SETUP BAR DARI MENU INSPEKSI REPORT / CEKLIST KEBERSIHAN AREA */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-4">
        {/* Keterangan Header (Disembunyikan saat diakses menggunakan ponsel) */}
        <div className="hidden md:flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-sky-600" />
              <span>Informasi Ceklist Kebersihan Area Proyek — {activeProject?.name}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Data area dan jadwal shift terintegrasi sesuai lokasi proyek akun yang sedang aktif
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={isDownloadingPdf || !currentLocation}
            className="flex items-center justify-center gap-1.5 px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs disabled:opacity-60 cursor-pointer shrink-0"
          >
            <FileDown className="w-4 h-4" />
            <span>{isDownloadingPdf ? 'Menyiapkan PDF...' : 'Download PDF Ceklist'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
          {/* 1. DROPDOWN AREA PROYEK (SESUAI LOKASI PROYEK USER LOGIN) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                <span>Area Proyek:</span>
              </label>
              <span className="inline-block text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                {areaDropdownOptions.length} Area Terdaftar
              </span>
            </div>
            <div className="relative">
              <select
                value={selectedLocationId}
                onChange={(e) => setSelectedLocationId(e.target.value)}
                disabled={areaDropdownOptions.length === 0}
                aria-label="Pilih Area Proyek"
                className="w-full pl-3 pr-8 py-2 bg-emerald-50/50 border border-emerald-200 rounded-xl text-xs font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 appearance-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {areaDropdownOptions.length === 0 ? (
                  <option value="">
                    Belum ada area di lokasi {activeProject?.name || 'proyek ini'}
                  </option>
                ) : (
                  areaDropdownOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}{opt.todayCount > 0 ? ` — ${opt.todayCount} Pekerjaan MCP` : ''}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-emerald-700 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <p className="text-[10.5px] text-slate-500 truncate">
              Lokasi: <strong className="text-slate-700">{activeProject?.name || '-'}</strong> • Kategori:{' '}
              <strong className="capitalize">{currentLocation?.category || '-'}</strong> • Kode: {currentLocation?.code || '-'}
            </p>
          </div>

          {/* 2. PILIHAN JAM KERJA / SHIFT (24 JAM ATAU SESUAI SHIFT LOKASI PROYEK) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Shift &amp; Waktu:</span>
              </label>
              <span className="inline-block text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                {shiftSlotHours.length} Jam Aktif
              </span>
            </div>
            <div className="relative">
              <select
                value={activeShift ? activeShift.id : 'all_24'}
                onChange={(e) => {
                  hasUserSelectedShiftRef.current = true;
                  setSelectedShiftId(e.target.value);
                }}
                aria-label="Pilih Shift dan Waktu"
                className="w-full pl-3 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-sky-500 appearance-none cursor-pointer"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime} - {s.endTime} WIB • {s.durationText || `${s.workHoursDuration || 8} Jam`})
                  </option>
                ))}
                <option value="all_24">
                  Semua Shift / 24 Jam Penuh (00:00 - 24:00 WIB)
                </option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[10.5px]">
              <p className="text-slate-500 truncate">
                {activeShift
                  ? `${activeShift.description || 'Pembersihan operasional'}`
                  : shifts.length > 0
                  ? 'Pemantauan ceklist kebersihan 24 jam penuh'
                  : 'Mode 24 jam aktif (belum ada shift khusus di lokasi ini)'}
              </p>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-bold shrink-0 text-[10.5px]">
                <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  Rentang Jam Sekarang:{' '}
                  <strong className="text-amber-950 font-extrabold">
                    {getCurrentHourRangeLabel(currentTime, true)}
                  </strong>
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
              </span>
            </div>
          </div>

          {/* 3. PILIHAN TANGGAL CEKLIST */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-sky-700" />
                <span>Tanggal Ceklist:</span>
              </label>
              <button
                type="button"
                onClick={() => setSelectedDate(getTodayDateString(currentTime))}
                className="text-[10px] font-bold text-sky-700 hover:text-sky-800 bg-sky-50 hover:bg-sky-100 px-2 py-0.5 rounded border border-sky-200 transition-colors cursor-pointer"
                title="Pilih tanggal hari ini saat aplikasi dibuka"
              >
                Hari Ini (Realtime)
              </button>
            </div>
            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <p className="hidden md:block text-[10.5px] text-slate-500 truncate">
              {formattedSelectedDate}
            </p>
          </div>
        </div>

        {/* Quick Shift Pills (Sesuai Shift Lokasi Proyek & 24 Jam Penuh) */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-bold text-slate-400 mr-1">Shift Lokasi:</span>
          {shifts.map((s) => {
            const isSelected = activeShift?.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  hasUserSelectedShiftRef.current = true;
                  setSelectedShiftId(s.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-sky-700 text-white font-bold shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: s.color || '#0284c7' }}
                />
                <span>{s.name.split('(')[0].trim()}</span>
                <span className={`text-[10px] ${isSelected ? 'text-sky-100' : 'text-slate-500'}`}>
                  ({s.startTime}-{s.endTime})
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              hasUserSelectedShiftRef.current = true;
              setSelectedShiftId('all_24');
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              !activeShift || selectedShiftId === 'all_24'
                ? 'bg-slate-800 text-white font-bold shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>24 Jam Penuh</span>
          </button>
        </div>
      </div>

      {/* 5 KPI STAT CARDS DARI MENU CEKLIST KEBERSIHAN AREA */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] text-slate-400 font-semibold block">
              Total Slot Ditampilkan
            </span>
            <span className="text-[15px] font-bold text-slate-800">
              {totalSlots} Jam ({activeShift ? activeShift.name.split('(')[0].trim() : '24 Jam Penuh'})
            </span>
          </div>
          <Clock className="w-6 h-6 text-slate-300 shrink-0" />
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-emerald-100 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] text-emerald-600 font-semibold block">
              Status Bersih (B)
            </span>
            <span className="text-lg font-bold text-emerald-700">{cleanSlots} Jam</span>
          </div>
          <span className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 font-black flex items-center justify-center text-xs shrink-0">
            B
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-cyan-100 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] text-cyan-600 font-semibold block">
              Status Tersedia (T)
            </span>
            <span className="text-lg font-bold text-cyan-700">{availableItemsCount} Item</span>
          </div>
          <span className="w-7 h-7 rounded-lg bg-cyan-100 text-cyan-800 font-black flex items-center justify-center text-xs shrink-0">
            T
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-rose-100 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] text-rose-600 font-semibold block">
              Temuan Kotor / Kosong (K)
            </span>
            <span className="text-lg font-bold text-rose-700">{dirtyFindingsCount} Kali</span>
          </div>
          <span className="w-7 h-7 rounded-lg bg-rose-100 text-rose-800 font-black flex items-center justify-center text-xs shrink-0">
            K
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-sky-100 shadow-xs flex items-center justify-between col-span-2 sm:col-span-1">
          <div>
            <span className="text-[11px] text-sky-600 font-semibold block">
              Tingkat Kebersihan
            </span>
            <span className="text-lg font-bold text-sky-800">{cleanlinessRate}%</span>
          </div>
          <ShieldCheck className="w-6 h-6 text-sky-400 shrink-0" />
        </div>
      </div>

      {/* TABEL CEKLIST RESMI (Selalu tampil di semua perangkat dengan mode tabel resmi) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Ringkasan Area, Shift, dan Rentang Jam Sekarang */}
        <div className="p-3 sm:p-4 border-b border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold">
              📍 {currentLocation ? `${currentLocation.name} (${currentLocation.floor})` : activeProject?.name || 'Area Proyek'}
            </span>
            <span className="px-2.5 py-1 bg-sky-50 text-sky-800 border border-sky-200 rounded-lg text-xs font-bold">
              🕒 {activeShift ? `${activeShift.name} (${activeShift.startTime} - ${activeShift.endTime} WIB)` : 'Semua Shift • 24 Jam Penuh (00:00 - 24:00 WIB)'}
            </span>
            <span className="px-2.5 py-1 bg-amber-50 text-amber-900 border border-amber-200 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>Rentang Jam Sekarang: {getCurrentHourRangeLabel(currentTime, true)}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            </span>
          </div>

          <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold shadow-xs shrink-0">
            <Table className="w-3.5 h-3.5" />
            <span>Mode Tabel Resmi</span>
          </div>
        </div>

        <div className="p-3 sm:p-4 space-y-4">
          <div className="border border-slate-300 rounded-xl overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-center text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 divide-x divide-slate-200 text-slate-900">
                  <th className="px-2.5 py-2.5 w-24 text-center font-bold text-[11px] align-middle bg-slate-200/60 whitespace-nowrap">
                    Tanggal
                  </th>
                  <th className="px-2.5 py-2.5 w-32 text-center font-bold text-[11px] align-middle bg-slate-200/60 whitespace-nowrap">
                    <div className="flex flex-col items-center justify-center">
                      <span>Rentang Jam</span>
                      <span className="text-[9.5px] font-semibold text-slate-500">(WIB)</span>
                    </div>
                  </th>
                  {tableColumns.map((col) => (
                    <th
                      key={col.key}
                      className="px-2 py-2.5 min-w-[68px] sm:min-w-[76px] text-center align-middle"
                      title={col.name}
                    >
                      <div className="flex flex-col items-center justify-center gap-1.5">
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0 shadow-2xs">
                          {col.icon}
                        </div>
                        <span className="text-[10px] sm:text-[10.5px] font-bold leading-none text-slate-800 whitespace-nowrap">
                          {col.name}
                        </span>
                      </div>
                    </th>
                  ))}
                  <th className="px-2.5 py-2.5 w-28 text-center font-bold text-[11px] align-middle bg-slate-200/60 whitespace-nowrap">
                    Pengawas
                  </th>
                  <th className="px-2.5 py-2.5 w-14 text-center font-bold text-[11px] align-middle bg-slate-200/60 whitespace-nowrap">
                    Paraf
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayedSlotsWithMeta.map((slot) => {
                  const isCurrentHourSlot =
                    slot.dateStr === todayFormatted && currentTime.getHours() === slot.hour;

                  return (
                  <tr
                    key={`${slot.hour}-${slot.dateStr}`}
                    className={`divide-x divide-slate-200 transition-colors ${
                      isCurrentHourSlot ? 'bg-amber-50/80 font-semibold ring-1 ring-amber-300' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="p-1.5 text-[10.5px] font-medium text-slate-700 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <span>{slot.dateStr}</span>
                        {slot.isNextDay && (
                          <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                            +1 Hari
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={`p-1.5 text-[10.5px] font-bold whitespace-nowrap ${
                      isCurrentHourSlot ? 'bg-amber-100/80 text-amber-950' : 'bg-slate-50/70 text-slate-900'
                    }`}>
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <span className="font-mono">{slot.timeLabel}</span>
                        {isCurrentHourSlot && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-500 text-white shadow-2xs">
                            <span>Berjalan</span>
                          </span>
                        )}
                      </div>
                    </td>
                    {tableColumns.map((col) => {
                      const matchedItem =
                        findMatchingSlotItem(slot.items, col.key) ||
                        findMatchingSlotItem(slot.items, col.name);
                      const currentVal = matchedItem ? toBKRCode(matchedItem.status) : '-';

                      return (
                        <td key={col.key} className="p-1">
                          <div className="flex items-center justify-center">
                            {currentVal === 'B' ? (
                              <span className="w-6 h-6 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 font-black text-[11px] flex items-center justify-center">
                                B
                              </span>
                            ) : currentVal === 'K' ? (
                              <span className="w-6 h-6 rounded-md bg-rose-100 text-rose-900 border border-rose-300 font-black text-[11px] flex items-center justify-center">
                                K
                              </span>
                            ) : currentVal === 'R' ? (
                              <span className="w-6 h-6 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-black text-[11px] flex items-center justify-center">
                                R
                              </span>
                            ) : currentVal === 'T' ? (
                              <span className="w-6 h-6 rounded-md bg-cyan-100 text-cyan-900 border border-cyan-300 font-black text-[11px] flex items-center justify-center">
                                T
                              </span>
                            ) : (
                              <span className="w-6 h-6 rounded-md bg-slate-50 text-slate-300 border border-dashed border-slate-200 font-bold text-[11px] flex items-center justify-center">
                                -
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="p-1.5 text-[11px] font-medium text-slate-700">
                      {slot.checkedBy || '-'}
                    </td>
                    <td className="p-1.5 text-center">
                      {slot.status !== 'pending' || slot.supervisorVerified ? (
                        <span className="inline-flex w-5 h-5 items-center justify-center rounded bg-sky-100 text-sky-800 font-bold text-[11px]">
                          ✓
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>

          {!currentLocation && (
            <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
              Belum ada titik area ceklist yang terdaftar pada lokasi proyek <strong>{activeProject.name}</strong>.
            </div>
          )}

          {/* Keterangan Kode B / K / R / T */}
          <div className="flex items-center flex-wrap gap-2 sm:gap-4 text-[11px] sm:text-xs text-slate-600 pt-1">
            <span className="font-bold text-slate-700 shrink-0">Keterangan Status:</span>
            <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
              <span className="w-4 h-4 sm:w-5 sm:h-5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-[10px] sm:text-[11px] flex items-center justify-center">
                B
              </span>
              <span>Bersih</span>
            </span>
            <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
              <span className="w-4 h-4 sm:w-5 sm:h-5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-black text-[10px] sm:text-[11px] flex items-center justify-center">
                K
              </span>
              <span>Kotor / Kosong</span>
            </span>
            <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
              <span className="w-4 h-4 sm:w-5 sm:h-5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-black text-[10px] sm:text-[11px] flex items-center justify-center">
                R
              </span>
              <span>Rusak</span>
            </span>
            <span className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
              <span className="w-4 h-4 sm:w-5 sm:h-5 rounded bg-cyan-100 text-cyan-800 border border-cyan-300 font-black text-[10px] sm:text-[11px] flex items-center justify-center">
                T
              </span>
              <span>Tersedia</span>
            </span>
          </div>
        </div>
      </div>

      {/* CEKLIST KEBERSIHAN HARIAN (MCP UPLOAD) UNTUK LOKASI AKTIF */}
      {scheduledMcpItemsForDate.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Ceklist Pekerjaan MCP Harian — {activeProject.name}</span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Progres pekerjaan terjadwal MCP pada tanggal {formattedSelectedDate}
                {selectedAreaKey ? ` • Area dipilih: ${currentLocation?.name || selectedAreaKey}` : ''}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              {scheduledMcpItemsForDate.length} Item Terjadwal
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-2.5 font-bold">Lokasi Kerja</th>
                  <th className="px-4 py-2.5 font-bold">Area</th>
                  <th className="px-4 py-2.5 font-bold">Jenis Pekerjaan</th>
                  <th className="px-4 py-2.5 font-bold">Frekuensi</th>
                  <th className="px-4 py-2.5 font-bold text-center">Status (R / X)</th>
                  <th className="px-4 py-2.5 font-bold">Pemeriksa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scheduledMcpItemsForDate.map((item) => {
                  const saved = findSavedResultForItem(
                    item,
                    mcpChecklistResults,
                    selectedDate
                  );
                  const status = saved?.status;
                  return (
                    <tr key={`${item.docId}-${item.rowId}`} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-slate-800">{item.lokasi_kerja}</td>
                      <td className="px-4 py-2.5 text-slate-600">{item.area_pekerjaan || '-'}</td>
                      <td className="px-4 py-2.5 text-slate-800">{item.jenis_pekerjaan}</td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          {item.frq || '-'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {status === 'R' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px]">
                            R • Terlaksana
                          </span>
                        ) : status === 'X' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 font-bold text-[11px]">
                            X • Belum
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 font-semibold text-[11px]">
                            Menunggu Ceklist
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {saved?.checkedBy || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
