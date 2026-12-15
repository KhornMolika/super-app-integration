"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLiveEvent } from '@/lib/realtime';
import { Button } from './inputs';
import { CleanDropdown } from './CleanDropdown';
import IframePreviewEngine from './IframePreviewEngine';
import { DevicePhoneIcon } from '@/components/ui/Icons';
import DownloadApkModal from './DownloadApkModal';
import { miniappsApi } from '@/api/miniapps.api';
import { authApi } from '@/api/auth.api';

function DeepLinkPreviewPanel({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const target = url || 'app://open';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-slate-950 p-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300">
        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.19 8.69a4 4 0 0 1 5.65 5.65l-3 3a4 4 0 0 1-5.65-5.65m.81 2.62a4 4 0 0 1-5.65-5.65l3-3a4 4 0 0 1 5.65 5.65" />
        </svg>
      </div>
      <div>
        <p className="text-sm font-bold text-white">{title} uses a Deep Link</p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
          This app opens from a link on a device with the test SuperApp installed.
          It cannot be embedded in the browser preview.
        </p>
      </div>
      <div className="flex w-full max-w-xs items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2">
        <code className="min-w-0 flex-1 truncate text-left text-xs text-indigo-300">
          {target}
        </code>
        <button
          type="button"
          onClick={copy}
          className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="text-[11px] text-slate-500">
        Test on device: install the test APK, then open this link.
      </p>
    </div>
  );
}

export type DeviceType = 
  | 'Responsive' | 'Custom' 
  | 'iPhone 16 Pro' | 'Galaxy S25 Ultra' | 'iPad Pro 11"' | 'Laptop 14"';
export type Orientation = 'Portrait' | 'Landscape';

interface PreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  url: string;
  title?: string;
  version?: string;
  appId?: string;
  apkUrl?: string;
  isFlutter?: boolean;
  integrationMethod?: string;
  /** Server-computed allowedActions.downloadTestApk; falls back to compiled-method check. */
  canDownloadApk?: boolean;
  packageName?: string;
  status?: string;
  buildCompletedAt?: string | Date;
  /** Restored from the URL so a refresh reopens the same preview tab. */
  initialTab?: 'sandbox' | 'miniapp';
  onTabChange?: (tab: 'sandbox' | 'miniapp') => void;
}

const DEVICE_DIMENSIONS = {
  'iPhone 16 Pro': { width: 393, height: 852, type: 'Phone' },
  'Galaxy S25 Ultra': { width: 412, height: 915, type: 'Phone' },
  'iPad Pro 11"': { width: 834, height: 1194, type: 'iPad' },
  'Laptop 14"': { width: 1440, height: 900, type: 'Laptop' },
};

export default function PreviewModal({
  isOpen,
  onClose,
  url,
  title = 'MiniApp',
  version = '1.0.0',
  appId,
  apkUrl = '/api/download-apk?type=test&version=v0.0.1',
  isFlutter = false,
  integrationMethod,
  canDownloadApk,
  packageName,
  status,
  buildCompletedAt,
  initialTab,
  onTabChange,
}: PreviewModalProps) {
  const [device, setDevice] = useState<DeviceType>('iPhone 16 Pro');
  const [orientation, setOrientation] = useState<Orientation>('Portrait');
  const [zoom, setZoom] = useState(100);
  const [customDimensions, setCustomDimensions] = useState({ width: 800, height: 600 });
  const [reloadKey, setReloadKey] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [currentScreen, setCurrentScreen] = useState<'sandbox' | 'miniapp'>('sandbox');
  const [showApkModal, setShowApkModal] = useState(false);
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [isLoadingToken, setIsLoadingToken] = useState<boolean>(false);
  const [sandboxPreviewCode, setSandboxPreviewCode] = useState<string | null>(null);
  const [sandboxSessionReady, setSandboxSessionReady] = useState<boolean>(false);
  const [miniAppPreviewCode, setMiniAppPreviewCode] = useState<string | null>(null);
  const [miniAppSessionReady, setMiniAppSessionReady] = useState<boolean>(false);
  
  const previewAreaRef = useRef<HTMLDivElement>(null);
  const [autoScale, setAutoScale] = useState(1);
  const [containerSize, setContainerSize] = useState({ width: 1024, height: 768 });

  const methodUpper = (integrationMethod || (isFlutter ? 'FLUTTER_PACKAGE' : 'WEBVIEW')).toUpperCase();
  const isCompiledMethod = methodUpper === 'FLUTTER_PACKAGE' || methodUpper === 'NATIVE_SDK';
  const showDownloadApk = canDownloadApk ?? (isCompiledMethod && status === 'TESTING');

  // Check if this is an external direct Web URL (only for WebView method)
  const isDirectWebUrl = Boolean(
    methodUpper === 'WEBVIEW' &&
    url &&
    (url.startsWith('http://') || url.startsWith('https://')) &&
    !url.includes('localhost:8081') &&
    !url.includes(':8081') &&
    !url.includes('pub-group') &&
    !url.includes('repository')
  );

  // Set initial active screen whenever preview opens (and clear consumed
  // single-use preview codes so a fresh session is fetched for each iframe).
  useEffect(() => {
    if (isOpen) {
      setSandboxSessionReady(false);
      setSandboxPreviewCode(null);
      setMiniAppSessionReady(false);
      setMiniAppPreviewCode(null);
      setCurrentScreen(
        isDirectWebUrl ? 'miniapp' : initialTab === 'miniapp' ? 'miniapp' : 'sandbox',
      );
    }
  }, [isOpen, isDirectWebUrl, initialTab]);

  // Live reload preview iframe when new SuperApp Web builds are published
  const reloadPreview = useCallback(() => setReloadKey((k) => k + 1), []);
  useLiveEvent('superapp.web_updated', reloadPreview, isOpen);

  const getMethodBadge = () => {
    switch (methodUpper) {
      case 'NATIVE_SDK': return 'Native SDK';
      case 'FLUTTER_PACKAGE':
      case 'FLUTTER_PACKAGE_ARTIFACT':
      case 'FLUTTER_PACKAGE_SOURCE':
        return 'Flutter';
      case 'DEEP_LINK': return 'Deep Link';
      case 'WEBVIEW': return 'WebView';
      case 'HTML5':
      case 'WEB_SANDBOX':
        return 'HTML5';
      default: return methodUpper;
    }
  };

  // Extract / derive target app identifier
  const targetAppId = appId || (url.includes('packages/') ? url.split('packages/')[1] : '');
  const pkgParam = packageName || (url.includes('packages/') ? url.split('packages/')[1] : '');

  // Effective SuperApp URL (Host shell container)
  const sandboxBase =
    process.env.NEXT_PUBLIC_SUPERAPP_SANDBOX_URL || '/superapp-sandbox/index.html';
  const superAppContainerUrl = sandboxSessionReady
    ? `${sandboxBase}?t=${reloadKey}${sandboxPreviewCode ? `&previewCode=${encodeURIComponent(sandboxPreviewCode)}` : ''}`
    : 'about:blank';

  // Effective MiniApp starting URL (Loads directly into the mini app's own home screen).
  // Each iframe needs its own single-use previewCode, because the SuperApp iframe
  // already consumed the first one; without it the MiniApp iframe has no catalog session.
  const tokenQueryParam = previewToken ? `&token=${encodeURIComponent(previewToken)}` : '';
  const miniAppPreviewCodeParam = miniAppPreviewCode
    ? `&previewCode=${encodeURIComponent(miniAppPreviewCode)}`
    : '';
  const miniAppHomeUrl = isDirectWebUrl
    ? url
    : (targetAppId
        ? `${sandboxBase}?t=${reloadKey}${miniAppPreviewCodeParam}#/miniapp/${encodeURIComponent(targetAppId)}?pkg=${encodeURIComponent(pkgParam)}&name=${encodeURIComponent(title)}&method=${encodeURIComponent(methodUpper)}&preview=true${tokenQueryParam}`
        : `${sandboxBase}?t=${reloadKey}${miniAppPreviewCodeParam}`);

  const displayMiniAppSubtitle = isDirectWebUrl
    ? url.replace(/^https?:\/\//, '')
    : `#/miniapp/${targetAppId || title.toLowerCase().replace(/\s+/g, '_')}`;

  // Fetch single-use preview SSO code when SuperApp container screen is active
  useEffect(() => {
    let cancelled = false;
    if (isOpen && currentScreen === 'sandbox') {
      setSandboxSessionReady(false);
      authApi
        .createMobilePreviewSession()
        .then((res) => {
          if (!cancelled && res?.code) {
            setSandboxPreviewCode(res.code);
          }
        })
        .catch(() => {
          if (!cancelled) setSandboxPreviewCode(null);
        })
        .finally(() => {
          if (!cancelled) setSandboxSessionReady(true);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentScreen, reloadKey]);

  // Fetch a fresh single-use preview SSO code for the MiniApp iframe when it opens
  useEffect(() => {
    let cancelled = false;
    if (isOpen && currentScreen === 'miniapp' && !isDirectWebUrl) {
      setMiniAppSessionReady(false);
      authApi
        .createMobilePreviewSession()
        .then((res) => {
          if (!cancelled && res?.code) {
            setMiniAppPreviewCode(res.code);
          }
        })
        .catch(() => {
          if (!cancelled) setMiniAppPreviewCode(null);
        })
        .finally(() => {
          if (!cancelled) setMiniAppSessionReady(true);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentScreen, reloadKey, isDirectWebUrl]);

  // Fetch dynamic preview token from backend only when user accesses the MiniApp tab or reloads
  useEffect(() => {
    let cancelled = false;
    if (isOpen && currentScreen === 'miniapp' && !isDirectWebUrl) {
      const idToFetch = appId || targetAppId;
      if (idToFetch) {
        setIsLoadingToken(true);
        miniappsApi
          .getPreviewToken(idToFetch)
          .then((res) => {
            if (!cancelled && res?.token) {
              setPreviewToken(res.token);
            }
          })
          .catch((err) => {
            console.error('Failed to get dynamic preview token from backend:', err);
          })
          .finally(() => {
            if (!cancelled) {
              setIsLoadingToken(false);
            }
          });
      }
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentScreen, reloadKey, appId, targetAppId, isDirectWebUrl]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Prevent background scrolling
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'auto';
    }
    return () => { document.body.style.overflow = 'auto'; };
  }, [isOpen]);

  const openSandboxScreen = useCallback(() => {
    if (currentScreen === 'sandbox') return;
    setSandboxSessionReady(false);
    setSandboxPreviewCode(null);
    setCurrentScreen('sandbox');
    onTabChange?.('sandbox');
  }, [currentScreen, onTabChange]);

  const openMiniAppScreen = useCallback(() => {
    if (currentScreen === 'miniapp') return;
    setPreviewToken(null);
    setMiniAppSessionReady(false);
    setMiniAppPreviewCode(null);
    setCurrentScreen('miniapp');
    onTabChange?.('miniapp');
  }, [currentScreen, onTabChange]);

  const handleReload = () => {
    setPreviewToken(null);
    setSandboxSessionReady(false);
    setSandboxPreviewCode(null);
    setMiniAppSessionReady(false);
    setMiniAppPreviewCode(null);
    setReloadKey(prev => prev + 1);
  };
  const handleZoomIn = () => setZoom(z => Math.min(z + 25, 200));
  const handleZoomOut = () => setZoom(z => Math.max(z - 25, 25));
  const handleZoomReset = () => setZoom(100);

  const getViewportDimensions = () => {
    if (device === 'Responsive') {
      return { width: '100%', height: '100%' };
    }
    
    let w = 0;
    let h = 0;
    if (device === 'Custom') {
      w = customDimensions.width;
      h = customDimensions.height;
    } else {
      w = DEVICE_DIMENSIONS[device as keyof typeof DEVICE_DIMENSIONS].width;
      h = DEVICE_DIMENSIONS[device as keyof typeof DEVICE_DIMENSIONS].height;
    }

    const isLaptopOrCustom = device === 'Custom' || DEVICE_DIMENSIONS[device as keyof typeof DEVICE_DIMENSIONS]?.type === 'Laptop';

    if (!isLaptopOrCustom && orientation === 'Landscape') {
      return { width: h, height: w };
    }
    return { width: w, height: h };
  };

  const viewport = getViewportDimensions();
  const activeDeviceType = device === 'Responsive' || device === 'Custom' 
    ? 'Responsive' 
    : DEVICE_DIMENSIONS[device as keyof typeof DEVICE_DIMENSIONS].type;

  // Calculate autoScale based on preview area size and device size
  useEffect(() => {
    const updateScale = () => {
      if (previewAreaRef.current) {
        const { clientWidth, clientHeight } = previewAreaRef.current;
        setContainerSize({ width: clientWidth, height: clientHeight });
        
        if (device !== 'Responsive' && typeof viewport.width === 'number' && typeof viewport.height === 'number') {
          const padding = 48;
          const availableW = clientWidth - padding;
          const availableH = clientHeight - padding;
          
          const scaleX = availableW / viewport.width;
          const scaleY = availableH / viewport.height;
          
          const fitScale = Math.min(scaleX, scaleY); 
          setAutoScale(Math.min(1, fitScale));
        }
      }
    };
    
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [device, orientation, customDimensions, viewport.width, viewport.height]);

  const effectiveScale = device === 'Responsive' ? 1 : autoScale * (zoom / 100);

  const buildDate = buildCompletedAt ? new Date(buildCompletedAt) : null;
  const fullBuildTime = buildDate ? buildDate.toLocaleString('en-US') : null;
  const formattedBuildTime = buildDate
    ? buildDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
      ', ' +
      buildDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
    : null;

  const displayVersion = version ? (version.startsWith('v') ? version : `v${version}`) : 'v1.0.0';

  if (!mounted || !isOpen) return null;

  const modalContent = (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-slate-950/90 backdrop-blur-md">
      {/* Top Header / Toolbar */}
      <div className="flex items-center justify-between px-4 bg-slate-900 border-b border-slate-800 text-slate-100 shadow-sm z-20 h-14 shrink-0 gap-3">
        
        {/* LEFT: App Brand & Build Info */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-accent-500/20 border border-accent-500/30 flex items-center justify-center text-accent-400 shrink-0">
              <DevicePhoneIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-slate-100 truncate max-w-[140px]" title={title}>{title}</h3>
                <span className="text-xs bg-accent-500/20 text-accent-300 font-semibold px-2 py-0.5 rounded-full border border-accent-500/30 shrink-0">
                  {getMethodBadge()}
                </span>
              </div>
            </div>
          </div>

          <div className="h-5 w-px bg-slate-800 shrink-0 hidden sm:block"></div>

          {/* Version Badge */}
          <span 
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-mono font-bold bg-accent-950/60 text-accent-300 border border-accent-800/80 shrink-0 shadow-xs"
            title={`App Version: ${displayVersion}`}
          >
            <svg className="w-3.5 h-3.5 text-accent-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
            </svg>
            <span>{displayVersion}</span>
          </span>

          {/* Build Complete Timestamp Badge */}
          {formattedBuildTime ? (
            <span 
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-mono bg-emerald-950/60 text-emerald-300 border border-emerald-800/80 shrink-0 shadow-xs cursor-default"
              title={`Build Completed At: ${fullBuildTime}`}
            >
              <svg className="w-3.5 h-3.5 text-emerald-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="text-emerald-400/80 font-medium hidden md:inline">Built:</span>
              <span className="font-semibold text-emerald-300">{formattedBuildTime}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-mono bg-slate-800/80 text-slate-300 border border-slate-700 shrink-0 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
              <span className="text-slate-300 text-xs font-medium">Ready</span>
            </span>
          )}
        </div>

        {/* CENTER: Device Selector, Orientation & Zoom */}
        <div className="flex items-center gap-2">
          {/* Compact Device Dropdown Switcher */}
          <div className="flex items-center bg-slate-800/90 rounded-xl p-0.5 border border-slate-700/80 shadow-xs">
            <CleanDropdown
              label=""
              value={device}
              onChange={(val) => setDevice(val as DeviceType)}
              options={[
                { value: 'iPhone 16 Pro', label: 'iPhone 16 Pro (393×852)' },
                { value: 'Galaxy S25 Ultra', label: 'Galaxy S25 Ultra (412×915)' },
                { value: 'iPad Pro 11"', label: 'iPad Pro 11" (834×1194)' },
                { value: 'Laptop 14"', label: 'Laptop 14" (1440×900)' },
                { value: 'Responsive', label: 'Responsive (Fluid)' },
              ]}
              buttonClassName="h-8 px-2.5 py-1 rounded-lg border-0 !bg-transparent !text-slate-100 hover:!bg-slate-700/60"
              valueClassName="!text-slate-100"
              dropdownWidth="w-56"
            />

            {/* Orientation Toggle Button */}
            {activeDeviceType === 'Phone' && (
              <button
                onClick={() => setOrientation(orientation === 'Portrait' ? 'Landscape' : 'Portrait')}
                className="px-2 py-1 text-xs font-semibold rounded-lg text-slate-300 hover:text-white hover:bg-slate-700 transition-colors flex items-center gap-1 border-l border-slate-700/80"
                title={`Rotate device (Current: ${orientation})`}
              >
                <svg className="w-3.5 h-3.5 text-accent-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                <span className="hidden xl:inline text-xs">{orientation}</span>
              </button>
            )}
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center bg-slate-800/90 rounded-xl p-0.5 border border-slate-700/80 shadow-xs">
            <button onClick={handleZoomOut} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition-colors" title="Zoom Out">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 12H4" /></svg>
            </button>
            <button onClick={handleZoomReset} className="px-2 py-0.5 text-xs font-mono text-slate-300 hover:bg-slate-700 rounded transition-colors" title="Reset Zoom">
              {zoom}%
            </button>
            <button onClick={handleZoomIn} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition-colors" title="Zoom In">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" /></svg>
            </button>
          </div>
        </div>

        {/* RIGHT: Screen Switcher & Action Tools */}
        <div className="flex items-center gap-2">
          {/* Screen Switcher (SuperApp vs MiniApp) */}
          <div className="flex bg-slate-800/90 rounded-xl p-0.5 border border-slate-700/80 text-xs shadow-xs">
            <button
              type="button"
              onClick={openSandboxScreen}
              className={`px-3 py-1 font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
                currentScreen === 'sandbox'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <svg className="w-3.5 h-3.5 text-sky-400" viewBox="0 0 24 24" fill="currentColor">
                <path d="M14.314 0L2.3 12 6 15.7 21.686 0h-7.372zm.072 10.301L8.171 16.514 14.386 22.7 21.686 22.7l-7.3-7.299 7.3-5.1z" />
              </svg>
              <span>SuperApp</span>
            </button>
            <button
              type="button"
              onClick={openMiniAppScreen}
              className={`px-3 py-1 font-semibold rounded-lg transition-all flex items-center gap-1.5 ${
                currentScreen === 'miniapp'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg>
              <span>MiniApp</span>
            </button>
          </div>

          {/* Test APK download exists only for compiled MiniApps (Flutter Package / Native SDK). */}
          {showDownloadApk && (
            <button
              type="button"
              onClick={() => setShowApkModal(true)}
              className="h-8 px-2.5 text-xs font-semibold rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-600 hover:text-white transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              title="Download SuperApp APK & Scan QR Code"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              <span className="hidden sm:inline">Download APK</span>
            </button>
          )}

          {/* Reload Button */}
          <Button variant="outline" onClick={handleReload} className="!p-0 h-8 w-8 text-slate-400 hover:text-white border-slate-700/80 rounded-xl" title="Reload Frame">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
          </Button>

          {/* Close Button */}
          <Button onClick={onClose} className="!p-0 h-8 w-8 bg-slate-800 text-slate-300 hover:bg-rose-600 hover:text-white rounded-xl transition-colors" title="Close Preview">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </Button>
        </div>
      </div>

      {/* Body: Preview Area + Simulator Controls Panel */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Center: Device Frame Viewport */}
        <div 
          ref={previewAreaRef}
          className="flex-1 overflow-auto bg-slate-950 flex relative p-6"
        >
          <div 
            className={`relative m-auto transition-all ${device === 'Responsive' ? 'w-full h-full' : ''}`}
            style={device === 'Responsive' ? undefined : { 
              width: (viewport.width as number) * effectiveScale, 
              height: (viewport.height as number) * effectiveScale 
            }}
          >
            {/* Scaled Device Frame Container */}
            <div 
              className={`transition-all duration-300 ease-out ${
                device === 'Responsive' ? 'w-full h-full relative overflow-hidden bg-slate-900' :
                activeDeviceType === 'Phone' ? 'shadow-2xl rounded-[3rem] ring-[12px] ring-slate-800 absolute top-0 left-0 overflow-hidden bg-slate-900' :
                activeDeviceType === 'iPad' ? 'shadow-2xl rounded-[2rem] ring-[16px] ring-slate-800 absolute top-0 left-0 overflow-hidden bg-slate-900' :
                'shadow-2xl ring-1 ring-slate-800 absolute top-0 left-0 overflow-hidden bg-slate-900'
              }`}
              style={device === 'Responsive' ? undefined : { 
                width: viewport.width, 
                height: viewport.height,
                transform: `scale(${effectiveScale})`,
                transformOrigin: 'top left'
              }}
            >
              {/* Phone Dynamic Island / Notch */}
              {activeDeviceType === 'Phone' && orientation === 'Portrait' && (
                <div className="absolute top-2 inset-x-0 h-6 flex justify-center z-30 pointer-events-none">
                  <div className="w-28 h-5 bg-black rounded-full border border-slate-800/80 shadow-md"></div>
                </div>
              )}

              {/* Viewport Content: Flutter Web SuperApp Container vs Mock Home vs Direct MiniApp */}
              {currentScreen === 'sandbox' ? (
                <div className="w-full h-full relative z-10 flex flex-col bg-slate-950 overflow-hidden">
                  {activeDeviceType === 'Phone' && orientation === 'Portrait' && (
                    <div className="h-8 bg-slate-900 shrink-0" />
                  )}
                  {/* Top Bar for Flutter Web Container */}
                  <div className="h-10 px-4 bg-slate-900 border-b border-slate-800 text-white flex items-center justify-between z-20 flex-shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      <span className="text-xs font-bold text-slate-200">SuperApp Container (Flutter Web)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleReload}
                        className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
                        title="Reload Flutter Container"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                      </button>
                    </div>
                  </div>

                  {/* Sandboxed Flutter Web Iframe */}
                  <div className="flex-1 relative bg-slate-900 w-full h-full">
                    {methodUpper === 'DEEP_LINK' ? (
                      <DeepLinkPreviewPanel url={url} title={title} />
                    ) : (
                      <iframe
                        key={`sandbox-${reloadKey}`}
                        src={superAppContainerUrl}
                        className="w-full h-full border-0 bg-slate-900"
                        title="Flutter SuperApp Web Container"
                        allow="geolocation; camera; microphone; clipboard-read; clipboard-write; autoplay"
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="w-full h-full relative z-10 flex flex-col bg-white dark:bg-slate-900">
                  {activeDeviceType === 'Phone' && orientation === 'Portrait' && (
                    <div className="h-8 bg-slate-900 shrink-0" />
                  )}
                  {/* SuperApp In-App Browser Bar */}
                  <div className="h-11 bg-slate-900 border-b border-slate-800 text-white px-2.5 flex items-center justify-between gap-2 z-20 flex-shrink-0">
                    <button
                      type="button"
                      onClick={openSandboxScreen}
                      className="flex items-center gap-1 text-xs text-brand-400 hover:text-brand-300 font-semibold px-2 py-1 rounded-lg hover:bg-slate-800 transition-colors shrink-0 whitespace-nowrap"
                      title="Switch to SuperApp Shell"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/></svg>
                      <span>SuperApp</span>
                    </button>

                    <div className="flex flex-col items-center text-center min-w-0 flex-1">
                      <div className="text-xs font-bold text-white flex items-center justify-center gap-1.5 max-w-full">
                        <span className="truncate">{title}</span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 whitespace-nowrap shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                          Preview
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono truncate max-w-full">
                        {displayMiniAppSubtitle}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleReload}
                        className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
                        title="Reload MiniApp"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                      </button>
                      <button
                        type="button"
                        onClick={openSandboxScreen}
                        className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800"
                        title="Back to SuperApp"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg>
                      </button>
                    </div>
                  </div>

                  {/* Sandboxed MiniApp Engine: Direct Webview or Sandboxed Flutter Web MiniApp Home */}
                  <div className="flex-1 relative bg-white">
                    {methodUpper === 'DEEP_LINK' ? (
                      <DeepLinkPreviewPanel url={url} title={title} />
                    ) : isDirectWebUrl ? (
                      <IframePreviewEngine url={miniAppHomeUrl} reloadKey={reloadKey} />
                    ) : !miniAppSessionReady || (isLoadingToken && !previewToken) ? (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-400 gap-3">
                        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                        <span className="text-xs font-medium text-slate-300">
                          Connecting to secure sandbox session...
                        </span>
                      </div>
                    ) : (
                      <iframe
                        key={`miniapp-home-${reloadKey}-${previewToken ? 'ready' : 'init'}`}
                        src={miniAppHomeUrl}
                        className="w-full h-full border-0 bg-slate-900"
                        title={`${title} MiniApp Home`}
                        allow="geolocation; camera; microphone; clipboard-read; clipboard-write; autoplay"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(
    <>
      {modalContent}
      <DownloadApkModal
        isOpen={showApkModal}
        onClose={() => setShowApkModal(false)}
        defaultVersion={version}
      />
    </>,
    document.body,
  );
}
