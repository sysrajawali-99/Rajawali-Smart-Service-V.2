import React, { useState, useEffect } from 'react';
import {
  Bell,
  BellRing,
  BellOff,
  CheckCircle2,
  AlertTriangle,
  Send,
  Smartphone,
  Shield,
  Clock,
  Sparkles,
  Info,
  RefreshCw,
  ExternalLink,
  ClipboardList,
  MessageSquareWarning,
  Award,
  Wrench,
  Watch,
  Vibrate,
} from 'lucide-react';
import {
  checkPushSupport,
  subscribeToWebPush,
  unsubscribeFromWebPush,
  triggerTestPushNotification,
  triggerSmartwatchTestNotification,
  getSmartwatchPreferences,
  saveSmartwatchPreferencesLocal,
  type PushStatus,
  type SmartwatchPreferences,
  type WatchVibrationProfile,
} from '../../services/pushNotificationService';
import { useCleaning } from '../../context/CleaningContext';
import { getAuthHeaders } from '../../services/apiService';
import { triggerTopNotification } from '../common/TopNotificationPopup';
import { setAppBadgeCount, clearAppBadgeCount } from '../../utils/appBadge';

export const NotificationSettingsSection: React.FC = () => {
  const { currentUser, activeProject } = useCleaning();

  const [pushStatus, setPushStatus] = useState<PushStatus>({
    isSupported: false,
    permission: 'default',
    isSubscribed: false,
    isIOSWithoutPWA: false,
  });

  const [isLoading, setIsLoading] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [watchTestResult, setWatchTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isTestingWatch, setIsTestingWatch] = useState(false);
  const [preferences, setPreferences] = useState({
    reminder15Min: true,
    alertLate: true,
    alertMissed: true,
  });
  const [watchPrefs, setWatchPrefs] = useState<SmartwatchPreferences>(() => getSmartwatchPreferences());
  const [isSavingPref, setIsSavingPref] = useState(false);

  const refreshStatus = async () => {
    const s = await checkPushSupport();
    setPushStatus(s);
  };

  useEffect(() => {
    refreshStatus();

    // Fetch user preferences
    fetch('/api/push/preferences', {
      headers: getAuthHeaders(),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data) {
          setPreferences({
            reminder15Min: data.reminder15Min !== false,
            alertLate: data.alertLate !== false,
            alertMissed: data.alertMissed !== false,
          });
          const mergedWatch = saveSmartwatchPreferencesLocal({
            smartwatchSyncEnabled: data.smartwatchSyncEnabled !== false,
            compactWatchFormat: data.compactWatchFormat !== false,
            mirrorWhenAppOpen: data.mirrorWhenAppOpen !== false,
            vibrationProfile:
              data.vibrationProfile === 'urgent' || data.vibrationProfile === 'gentle'
                ? data.vibrationProfile
                : 'standard',
          });
          setWatchPrefs(mergedWatch);
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleSubscribe = async () => {
    setIsLoading(true);
    setTestResult(null);

    try {
      if (pushStatus.isSubscribed) {
        await unsubscribeFromWebPush();
      } else {
        const res = await subscribeToWebPush({
          userId: currentUser?.id,
          projectId: activeProject?.id,
        });

        if (!res.success) {
          setTestResult({
            success: false,
            message: res.error || 'Gagal mengaktifkan notifikasi push.',
          });
        }
      }
      await refreshStatus();
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendTestNotification = async () => {
    setIsLoading(true);
    setTestResult(null);

    try {
      const res = await triggerTestPushNotification({
        vibrationProfile: watchPrefs.vibrationProfile,
        projectName: activeProject?.name,
      });
      if (res.success) {
        setTestResult({
          success: true,
          message: 'Notifikasi uji berhasil dikirim ke perangkat Anda! Periksa bilah notifikasi sistem atau smartwatch.',
        });
      } else {
        setTestResult({
          success: false,
          message: res.error || 'Gagal mengirim notifikasi uji.',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendSmartwatchTest = async () => {
    setIsTestingWatch(true);
    setWatchTestResult(null);
    try {
      const res = await triggerSmartwatchTestNotification(activeProject?.name);
      setWatchTestResult(res);
      await refreshStatus();
    } finally {
      setIsTestingWatch(false);
    }
  };

  const handleTogglePref = async (key: 'reminder15Min' | 'alertLate' | 'alertMissed') => {
    const next = { ...preferences, [key]: !preferences[key] };
    setPreferences(next);
    setIsSavingPref(true);

    try {
      await fetch('/api/push/preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ ...next, ...watchPrefs }),
      });
    } finally {
      setIsSavingPref(false);
    }
  };

  const handleUpdateWatchPref = async (patch: Partial<SmartwatchPreferences>) => {
    const nextWatch = saveSmartwatchPreferencesLocal(patch);
    setWatchPrefs(nextWatch);
    setIsSavingPref(true);

    try {
      await fetch('/api/push/preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ ...preferences, ...nextWatch }),
      });
    } finally {
      setIsSavingPref(false);
    }
  };

  const [currentTestBadge, setCurrentTestBadge] = useState(0);

  const handleTestBadge = (count: number) => {
    setCurrentTestBadge(count);
    setAppBadgeCount(count);
  };

  const handleClearBadge = () => {
    setCurrentTestBadge(0);
    clearAppBadgeCount();
  };

  return (
    <div className="space-y-6">
      {/* Persistent Notification & App Icon Badge Feature Card */}
      <div className="bg-gradient-to-br from-indigo-900 via-sky-900 to-slate-900 rounded-2xl border border-indigo-700/60 p-5 text-white shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-11 h-11 rounded-xl bg-indigo-500/30 border border-indigo-400/40 flex items-center justify-center">
                <BellRing className="w-5 h-5 text-indigo-300" />
              </div>
              {/* Visual simulated badge on icon */}
              <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 border-2 border-indigo-900 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
                {currentTestBadge > 0 ? (currentTestBadge > 9 ? '9+' : currentTestBadge) : '1'}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-bold flex items-center gap-2">
                Notifikasi Tetap Muncul & Badge Ikon Saat Aplikasi Ditutup
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold border border-emerald-500/30">
                  Background Active
                </span>
              </h4>
              <p className="text-xs text-sky-200 mt-0.5">
                Pop-up sistem OS menetap di layar ponsel/laptop dan badge angka merah muncul di ikon aplikasi (Layar Utama & Taskbar).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendTestNotification}
              disabled={isLoading || !pushStatus.isSubscribed}
              className="px-3.5 py-2 bg-indigo-500 hover:bg-indigo-400 active:bg-indigo-600 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 text-white" />
              Uji Notifikasi Pop-Up + Badge
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-white/5 rounded-xl border border-white/10 space-y-1">
            <p className="font-semibold text-indigo-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Pop-Up Tetap di Layar (OS)
            </p>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Memakai parameter <code>requireInteraction: true</code> sehingga pop-up notifikasi tidak otomatis menghilang setelah 5 detik, melainkan tetap siaga di layar hingga ditinjau petugas.
            </p>
          </div>

          <div className="p-3 bg-white/5 rounded-xl border border-white/10 space-y-1">
            <p className="font-semibold text-indigo-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Badge Ikon Aplikasi (PWA)
            </p>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Didukung <code>App Badging API</code> (Android, Windows, macOS, iOS 16.4+). Ikon aplikasi di layar utama menampilkan lingkaran badge angka merah saat ada tugas terlewat/komplain.
            </p>
          </div>

          <div className="p-3 bg-white/5 rounded-xl border border-white/10 space-y-1">
            <p className="font-semibold text-indigo-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Service Worker Background
            </p>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Service worker terus siaga menerima sinyal Web Push dari server meskipun peramban atau jendela aplikasi ditutup, memperbarui badge ikon seketika.
            </p>
          </div>
        </div>

        {/* Live Badge Tester Buttons */}
        <div className="p-3 bg-white/5 rounded-xl border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-300 text-[11px] font-medium">Uji Badge Ikon di Perangkat Ini:</span>
            <span className="px-2 py-0.5 rounded-md bg-white/10 font-bold text-sky-200 text-xs">
              Status Badge: {currentTestBadge > 0 ? `${currentTestBadge} Notifikasi` : 'Kosong / 0'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleTestBadge(currentTestBadge + 1)}
              className="px-3 py-1.5 bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 hover:text-white rounded-lg border border-sky-400/30 font-semibold text-xs cursor-pointer transition-colors"
            >
              +1 Badge Ikon
            </button>
            <button
              type="button"
              onClick={() => handleTestBadge(5)}
              className="px-3 py-1.5 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 hover:text-white rounded-lg border border-indigo-400/30 font-semibold text-xs cursor-pointer transition-colors"
            >
              Setel 5 Badge
            </button>
            <button
              type="button"
              onClick={handleClearBadge}
              className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 hover:text-white rounded-lg border border-rose-400/30 font-semibold text-xs cursor-pointer transition-colors"
            >
              Hapus Badge
            </button>
          </div>
        </div>
      </div>
      {/* Top Banner */}
      <div className="p-5 bg-gradient-to-r from-sky-900 via-sky-800 to-slate-900 rounded-2xl border border-sky-700/60 text-white shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
            <BellRing className="w-6 h-6 text-sky-300" />
          </div>
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              Pengaturan Notifikasi Web Push
              {pushStatus.isSubscribed ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold border border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  Aktif di Perangkat Ini
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-semibold border border-amber-500/30 flex items-center gap-1">
                  <BellOff className="w-3 h-3 text-amber-400" />
                  Belum Aktif
                </span>
              )}
            </h3>
            <p className="text-xs text-sky-200 mt-0.5">
              Notifikasi otomatis 15 menit sebelum jam mulai, peringatan terlambat, dan tugas terlewat.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleToggleSubscribe}
            disabled={isLoading}
            className={`flex-1 sm:flex-none px-4 py-2 text-xs font-semibold rounded-xl shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 shrink-0 ${
              pushStatus.isSubscribed
                ? 'bg-slate-700 hover:bg-rose-700 text-white'
                : 'bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-white'
            }`}
          >
            {isLoading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : pushStatus.isSubscribed ? (
              <BellOff className="w-3.5 h-3.5" />
            ) : (
              <Bell className="w-3.5 h-3.5" />
            )}
            {pushStatus.isSubscribed ? 'Nonaktifkan di Perangkat' : 'Aktifkan Notifikasi'}
          </button>

          {pushStatus.isSubscribed && (
            <button
              type="button"
              onClick={handleSendTestNotification}
              disabled={isLoading}
              className="px-3.5 py-2 bg-white/10 hover:bg-white/20 active:bg-white/30 text-white text-xs font-semibold rounded-xl border border-white/20 shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
              title="Kirim notifikasi uji coba"
            >
              <Send className="w-3.5 h-3.5 text-amber-300" />
              Kirim Notifikasi Uji
            </button>
          )}
        </div>
      </div>

      {/* Test Result Message */}
      {testResult && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in ${
            testResult.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {testResult.success ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <p className="leading-relaxed">{testResult.message}</p>
        </div>
      )}

      {/* Special Instruction for iPhone / Safari */}
      {pushStatus.isIOSWithoutPWA && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 text-xs space-y-2">
          <p className="font-bold flex items-center gap-1.5 text-amber-950">
            <Smartphone className="w-4 h-4 text-amber-600" />
            Petunjuk Khusus Pengguna iPhone & iPad:
          </p>
          <p className="leading-relaxed text-amber-800">
            Apple mewajibkan aplikasi web dipasang terlebih dahulu ke <strong>Layar Utama (Add to Home Screen)</strong> sebelum izin Web Push Notifications dapat diaktifkan.
          </p>
          <ol className="list-decimal list-inside space-y-1 text-amber-800 pl-1">
            <li>Tekan tombol <strong>Bagikan</strong> (ikon kotak dengan panah ke atas) di peramban Safari.</li>
            <li>Pilih <strong>"Tambahkan ke Layar Utama"</strong>.</li>
            <li>Buka ikon <strong>JTI Smart</strong> dari layar utama ponsel Anda, lalu kembali ke halaman ini untuk menyalakan notifikasi.</li>
          </ol>
        </div>
      )}

      {/* Permission Denied Notice */}
      {pushStatus.permission === 'denied' && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-900 text-xs space-y-1.5">
          <p className="font-bold flex items-center gap-1.5 text-rose-950">
            <BellOff className="w-4 h-4 text-rose-600" />
            Izin Notifikasi Ditolak di Peramban:
          </p>
          <p className="text-rose-800 leading-relaxed">
            Peramban Anda saat ini memblokir notifikasi untuk situs ini. Untuk menyalakannya kembali:
          </p>
          <p className="text-rose-800">
            Klik ikon gembok / perizinan situs di bilah alamat peramban Anda, cari <strong>"Notifikasi"</strong>, dan ubah nilainya menjadi <strong>"Izinkan" (Allow)</strong>, kemudian muat ulang halaman.
          </p>
        </div>
      )}

      {/* 5 Operational POP-UP Scenarios Live Tester (Mobile & Web) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="border-b border-slate-100 pb-3 flex items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Uji Notifikasi Pop-up Bagian Atas Layar HP (5 Skenario Operasional)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik salah satu tombol di bawah untuk langsung mencoba notifikasi pop-up melayang di bagian atas layar ponsel Anda dengan nada audio dan getaran haptic.
            </p>
          </div>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
            Live Preview
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {/* 1. Jadwal Ceklist Terlewat */}
          <button
            type="button"
            onClick={() =>
              triggerTopNotification({
                category: 'checklist_overdue',
                title: 'Jadwal Ceklist Terlewat (2 Slot)!',
                message: 'Terdapat 2 slot pemeriksaan di Toilet Utama & Koridor Lt. 2 yang belum diisi melewati batas jam.',
                targetTab: 'ceklist',
              })
            }
            className="flex items-center gap-2.5 p-3 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100/80 text-left transition-all cursor-pointer shadow-2xs group"
          >
            <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-rose-950 group-hover:text-rose-900 leading-tight">
                1. Ceklist Terlewat
              </p>
              <p className="text-[10px] text-rose-700/80 truncate">Slot ceklist belum selesai</p>
            </div>
          </button>

          {/* 2. Pengingat Batas Waktu */}
          <button
            type="button"
            onClick={() =>
              triggerTopNotification({
                category: 'deadline_reminder',
                title: 'Pengingat Batas Waktu!',
                message: 'Tugas di Lobby Utama & Receptionist tinggal 15 menit lagi sebelum batas waktu! Segera selesaikan tugas Anda.',
                targetTab: 'activity',
              })
            }
            className="flex items-center gap-2.5 p-3 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/80 text-left transition-all cursor-pointer shadow-2xs group"
          >
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-950 group-hover:text-amber-900 leading-tight">
                2. Pengingat Batas Waktu!
              </p>
              <p className="text-[10px] text-amber-700/80 truncate">Mendekati jam deadline</p>
            </div>
          </button>

          {/* 3. Komplain Baru Diterima */}
          <button
            type="button"
            onClick={() =>
              triggerTopNotification({
                category: 'new_complaint',
                title: 'Komplain Baru Diterima!',
                message: 'Ibu Sarah (Tenant Lt. 4): "Tumpahan air di depan pintu lift basah dan licin, mohon segera ditangani".',
                targetTab: 'complaint',
              })
            }
            className="flex items-center gap-2.5 p-3 rounded-xl border border-rose-300 bg-rose-100/70 hover:bg-rose-200/80 text-left transition-all cursor-pointer shadow-2xs group"
          >
            <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0 animate-pulse">
              <MessageSquareWarning className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-rose-950 group-hover:text-rose-900 leading-tight">
                3. Komplain Baru Diterima!
              </p>
              <p className="text-[10px] text-rose-700/80 truncate">Keluhan prioritas dari klien</p>
            </div>
          </button>

          {/* 4. Inspeksi QC Disetujui */}
          <button
            type="button"
            onClick={() =>
              triggerTopNotification({
                category: 'qc_approved',
                title: 'Inspeksi QC Disetujui!',
                message: 'Inspeksi mutu kebersihan di Area Toilet Lt. 3 dinyatakan lolos dengan nilai 95/100 oleh Auditor QC.',
                targetTab: 'inspeksi',
              })
            }
            className="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-left transition-all cursor-pointer shadow-2xs group"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-950 group-hover:text-emerald-900 leading-tight">
                4. Inspeksi QC Disetujui
              </p>
              <p className="text-[10px] text-emerald-700/80 truncate">Audit kebersihan disetujui</p>
            </div>
          </button>

          {/* 5. Laporan Kerusakan */}
          <button
            type="button"
            onClick={() =>
              triggerTopNotification({
                category: 'damage_report',
                title: 'Laporan Kerusakan: DMG-2026-004',
                message: 'Petugas lapangan melaporkan kerusakan kran air patah dan bocor di Pantry Staff Lt. 2 (Prioritas: TINGGI).',
                targetTab: 'kerusakan',
              })
            }
            className="flex items-center gap-2.5 p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/80 text-left transition-all cursor-pointer shadow-2xs group sm:col-span-2 lg:col-span-1"
          >
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-indigo-950 group-hover:text-indigo-900 leading-tight">
                5. Laporan Kerusakan
              </p>
              <p className="text-[10px] text-indigo-700/80 truncate">Tiket sarana rusak</p>
            </div>
          </button>
        </div>
      </div>

      {/* Notification Categories Configuration */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-600" />
            Preferensi Pemicu Notifikasi Tugas (Per User)
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">
            Tentukan jenis peringatan otomatis yang ingin Anda terima di perangkat ponsel atau komputer Anda.
          </p>
        </div>

        <div className="space-y-3">
          {/* 1. Pengingat 15 Menit */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <span>Pengingat Tugas Ceklist (15 Menit Sebelum Jam Mulai)</span>
                <span className="px-2 py-0.2 rounded-full bg-sky-100 text-sky-700 text-[10px] font-semibold">
                  Petugas
                </span>
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Peringatan dini yang dikirim 15 menit sebelum waktu jadwal ceklist area dimulai, agar petugas dapat bersiap.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={preferences.reminder15Min}
                onChange={() => handleTogglePref('reminder15Min')}
                className="sr-only peer"
              />
              <div className="w-10 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
            </label>
          </div>

          {/* 2. Peringatan Terlambat */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <span>Peringatan Terlambat (Lewat Jam Mulai Belum Dikerjakan)</span>
                <span className="px-2 py-0.2 rounded-full bg-amber-100 text-amber-700 text-[10px] font-semibold">
                  Petugas & Supervisor
                </span>
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Peringatan otomatis yang dikirim ke petugas pelaksana dan supervisor proyek saat tugas belum dikerjakan melewati jam mulai.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={preferences.alertLate}
                onChange={() => handleTogglePref('alertLate')}
                className="sr-only peer"
              />
              <div className="w-10 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
            </label>
          </div>

          {/* 3. Peringatan Terlewat / Missed */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <span>Peringatan Terlewat / Missed (Lewat Jam Selesai Tanpa Penyelesaian)</span>
                <span className="px-2 py-0.2 rounded-full bg-rose-100 text-rose-700 text-[10px] font-semibold">
                  Supervisor & Manager
                </span>
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Mengubah status tugas menjadi 'missed' (terlewat) dan mengabari supervisor serta manajer proyek agar segera dilakukan eskalasi.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={preferences.alertMissed}
                onChange={() => handleTogglePref('alertMissed')}
                className="sr-only peer"
              />
              <div className="w-10 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
            </label>
          </div>
        </div>
      </div>

      {/* Universal Cross-OS Smartwatch Notification Support Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="border-b border-slate-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Watch className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2 flex-wrap">
                Dukungan Notifikasi Smartwatch (Semua OS)
                {pushStatus.permission === 'granted' && watchPrefs.smartwatchSyncEnabled ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                    Siap Mirror ke Smartwatch
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200">
                    {pushStatus.permission === 'denied' ? 'Izin Browser Diblokir' : 'Perlu Izin Notifikasi'}
                  </span>
                )}
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Mengirim alert operasional melalui kanal notifikasi sistem OS berprioritas tinggi agar otomatis terbaca dan bergetar di Wear OS, Apple Watch (watchOS), Galaxy Watch (Tizen/Wear OS), Huawei (HarmonyOS), Amazfit (Zepp OS), Xiaomi, Garmin, dan Fitbit saat ponsel tidak dilihat.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSendSmartwatchTest}
            disabled={isTestingWatch}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
          >
            {isTestingWatch ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Watch className="w-3.5 h-3.5" />
            )}
            Uji Notifikasi ke Smartwatch
          </button>
        </div>

        {watchTestResult && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              watchTestResult.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {watchTestResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <p className="leading-relaxed">{watchTestResult.message}</p>
          </div>
        )}

        <div className="space-y-3">
          {/* 1. Sinkronkan ke Smartwatch */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800">
                Mirror Alert Operasional ke Kanal Smartwatch (OS Notification)
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Meneruskan peringatan komplain, kerusakan, ceklist terlewat, dan deadline ke Service Worker OS agar smartwatch bergetar meski layar ponsel mati atau sedang di saku.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={watchPrefs.smartwatchSyncEnabled}
                onChange={() =>
                  handleUpdateWatchPref({ smartwatchSyncEnabled: !watchPrefs.smartwatchSyncEnabled })
                }
                className="sr-only peer"
              />
              <div className="w-10 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>

          {/* 2. Format Ringkas Layar Smartwatch */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800">
                Format Teks Ringkas Layar Jam (38–47mm Readable)
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Menampilkan jenis alert, nama proyek, dan lokasi area di baris awal agar langsung terbaca utuh di layar smartwatch tanpa terpotong.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={watchPrefs.compactWatchFormat}
                onChange={() =>
                  handleUpdateWatchPref({ compactWatchFormat: !watchPrefs.compactWatchFormat })
                }
                className="sr-only peer"
              />
              <div className="w-10 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>

          {/* 3. Tetap Mirror Saat Aplikasi Terbuka */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800">
                Tetap Kirim ke Jam Saat Aplikasi Terbuka / Layar Redup
              </p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Memastikan jam tangan tetap menerima getaran saat aplikasi masih terbuka di ponsel yang dimasukkan ke saku atau tas.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={watchPrefs.mirrorWhenAppOpen}
                onChange={() =>
                  handleUpdateWatchPref({ mirrorWhenAppOpen: !watchPrefs.mirrorWhenAppOpen })
                }
                className="sr-only peer"
              />
              <div className="w-10 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>

          {/* 4. Pola Getar Haptic Smartwatch */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Vibrate className="w-3.5 h-3.5 text-emerald-600" />
                Pola Getar & Prioritas Haptic
              </p>
              <p className="text-[11px] text-slate-500">
                Mengatur ritme getaran notifikasi dan sinyal <code>Urgency: high</code> agar menembus mode hemat daya ponsel.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {(
                [
                  { id: 'gentle', label: 'Lembut' },
                  { id: 'standard', label: 'Standar' },
                  { id: 'urgent', label: 'Intensif' },
                ] as { id: WatchVibrationProfile; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleUpdateWatchPref({ vibrationProfile: opt.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                    watchPrefs.vibrationProfile === opt.id
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Cross-OS Smartwatch Compatibility Guide */}
        <div className="pt-2 space-y-2.5">
          <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-sky-600" />
            Panduan Sinkronisasi per Sistem Operasi Smartwatch
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
              <p className="font-bold text-slate-800">Android • Wear OS & Galaxy Watch (Tizen/OneUI)</p>
              <p className="text-slate-600 leading-relaxed">
                Install aplikasi sebagai PWA melalui Chrome/Edge, lalu buka aplikasi pendamping (<strong>Wear OS / Galaxy Wearable</strong>) → <em>Notifikasi</em> → aktifkan <strong>JTI Smart</strong> atau browser Anda.
              </p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
              <p className="font-bold text-slate-800">iPhone • Apple Watch (watchOS)</p>
              <p className="text-slate-600 leading-relaxed">
                Wajib <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong> di Safari iOS 16.4+, izinkan Web Push dari ikon PWA, lalu aktifkan mirror notifikasi <strong>JTI Smart</strong> di aplikasi <em>Watch</em> iPhone.
              </p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
              <p className="font-bold text-slate-800">Huawei HarmonyOS & Honor</p>
              <p className="text-slate-600 leading-relaxed">
                Buka aplikasi <strong>Huawei Health</strong> → <em>Perangkat → Notifikasi</em> → centang <strong>JTI Smart / Chrome</strong> agar alert otomatis diteruskan ke jam.
              </p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
              <p className="font-bold text-slate-800">Amazfit (Zepp OS), Xiaomi (HyperOS), Garmin & Fitbit</p>
              <p className="text-slate-600 leading-relaxed">
                Buka aplikasi pendamping (<strong>Zepp / Mi Fitness / Garmin Connect / Fitbit</strong>) → <em>App Alerts / Notifikasi Aplikasi</em> → aktifkan <strong>JTI Smart / Browser</strong>.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Technical Standards Card */}
      <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 text-xs text-slate-600 space-y-3">
        <h4 className="font-bold text-slate-800 flex items-center gap-2">
          <Shield className="w-4 h-4 text-sky-600" />
          Standar Teknis & Keamanan Web Push (VAPID)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
          <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
            <p className="font-semibold text-slate-800">Zona Waktu & Shift</p>
            <p className="text-slate-500 leading-relaxed">
              Waktu operasional dikalkulasi berdasarkan zona waktu resmi <strong>Asia/Jakarta (WIB)</strong>. Shift malam yang melewati tengah malam (misal 22.00 - 06.00) diperlakukan utuh sebagai satu siklus tugas berlanjut.
            </p>
          </div>
          <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-1">
            <p className="font-semibold text-slate-800">Keamanan Akses & Anti-Spam</p>
            <p className="text-slate-500 leading-relaxed">
              Notifikasi hanya dikirimkan kepada pengguna yang berwenang pada <code>project_id</code> terkait. Setiap kategori peringatan hanya dikirim <strong>SATU KALI per tugas</strong> untuk mencegah banjir notifikasi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
