'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Maximize2, Minimize2, RefreshCw, Gamepad2, Loader2, Globe, Upload, Key, Download, Package } from 'lucide-react';
import type { GameError } from '@/components/ErrorConsole';

interface Props {
  sessionId: string;
  buildSerial: number;
  gameUrl: string | null;
  onError: (err: GameError) => void;
  isBuilding: boolean;
  githubRepoUrl?: string | null;
  onPushToGitHub?: () => void;
  isPushing?: boolean;
  hasGithubToken: boolean;
  onOpenSettings?: () => void;
}

export default function GamePreview({ sessionId, buildSerial, gameUrl, onError, isBuilding, githubRepoUrl, onPushToGitHub, isPushing, hasGithubToken, onOpenSettings }: Props) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [latestBuild, setLatestBuild] = useState<{
    buildId: string; engine: string; offline: boolean;
  } | null>(null);
  useEffect(() => {
    if (!sessionId || !gameUrl) { setLatestBuild(null); return; }
    let cancelled = false;
    fetch('/api/builds/' + sessionId, { cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw new Error('Build information unavailable');
        return res.json() as Promise<{ latest?: { buildId: string; engine: string; offline: boolean } }>;
      })
      .then(data => { if (!cancelled) setLatestBuild(data.latest ?? null); })
      .catch(() => { if (!cancelled) setLatestBuild(null); });
    return () => { cancelled = true; };
  }, [sessionId, gameUrl, buildSerial]);
  const containerRef = useRef<HTMLDivElement>(null);
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Listen for postMessage from iframe
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      // Only accept messages from the game preview iframe
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (!event.data || typeof event.data !== 'object') return;
      const { type, message, source, lineno, colno } = event.data;

      if (type === 'game-ready') {
        setLoaded(true);
      } else if (type === 'game-error') {
        onError({ message: message || 'Unknown error', source, lineno, colno });
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onError]);

  // Reset loaded when game URL changes
  useEffect(() => {
    setLoaded(false);
    if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    return () => {
      if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    };
  }, [gameUrl]);

  const handleRefresh = useCallback(() => {
    if (iframeRef.current) {
      iframeRef.current.src = iframeRef.current.src;
    }
    setLoaded(false);
  }, []);

  const handleFullscreen = useCallback(() => {
    if (!containerRef.current) return;

    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const onFSChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFSChange);
    return () => document.removeEventListener('fullscreenchange', onFSChange);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative flex flex-col h-full bg-panel-bg-deep"
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-panel-border bg-panel-bg/80 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="text-xs text-panel-muted font-medium">Game Preview</span>
        </div>
        <div className="flex items-center gap-1">
          {latestBuild && (
            <>
              <a href={'/api/builds/' + sessionId + '/' + latestBuild.buildId + '/download?format=html'}
                download={'ai-game-' + latestBuild.buildId + '.html'}
                className="flex items-center gap-1 px-2 py-1.5 text-xs text-sky-300 border border-sky-500/30 bg-sky-500/10 rounded hover:bg-sky-500/20"
                title={latestBuild.offline ? 'Download standalone offline game HTML' : 'Download built HTML; external resources may require network'}
                aria-label="Download game HTML">
                <Download className="w-3 h-3" />HTML
              </a>
              <a href={'/api/builds/' + sessionId + '/' + latestBuild.buildId + '/download?format=zip'}
                download={'ai-game-' + latestBuild.buildId + '.zip'}
                className="flex items-center gap-1 px-2 py-1.5 text-xs text-sky-300 border border-sky-500/30 bg-sky-500/10 rounded hover:bg-sky-500/20"
                title="Download game ZIP with manifest and runtime assets"
                aria-label="Download game ZIP">
                <Package className="w-3 h-3" />ZIP
              </a>
            </>
          )}
          {githubRepoUrl ? (
            <a
              href={githubRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 px-2 py-1.5 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded hover:bg-emerald-500/20 transition-colors"
              title="Open GitHub Pages"
            >
              <Globe className="w-3 h-3" />
              <span>Live</span>
            </a>
          ) : hasGithubToken ? (
            <button
              onClick={onPushToGitHub}
              disabled={!gameUrl || isBuilding || isPushing}
              className="flex items-center gap-1 px-2 py-1.5 text-xs text-panel-muted hover:text-panel-text bg-panel-surface border border-panel-border rounded hover:bg-panel-surface/80 disabled:opacity-30 transition-colors"
              title="Push to GitHub Pages"
              aria-label="Push to GitHub"
            >
              {isPushing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Upload className="w-3 h-3" />
              )}
              <span>{isPushing ? 'Pushing...' : 'Publish'}</span>
            </button>
          ) : (
            <button
              onClick={onOpenSettings}
              className="flex items-center gap-1 px-2 py-1.5 text-xs text-amber-400/70 bg-amber-500/5 border border-amber-500/15 rounded hover:bg-amber-500/10 hover:text-amber-400 transition-colors"
              title="Configure a GitHub token in Settings to publish"
              aria-label="GitHub token required"
            >
              <Key className="w-3 h-3" />
              <span>Setup Token</span>
            </button>
          )}
          <button
            onClick={handleRefresh}
            disabled={!gameUrl}
            className="p-1.5 text-panel-muted hover:text-panel-text hover:bg-white/5 rounded transition-colors disabled:opacity-30"
            title="Refresh game"
            aria-label="Refresh game"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleFullscreen}
            disabled={!gameUrl}
            className="p-1.5 text-panel-muted hover:text-panel-text hover:bg-white/5 rounded transition-colors disabled:opacity-30"
            title={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {fullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Content area */}
      <div className="flex-1 relative">
        {gameUrl ? (
          <>
            {/* Iframe */}
            <iframe
              ref={iframeRef}
              src={gameUrl}
              sandbox="allow-scripts"
              className="absolute inset-0 w-full h-full border-0 bg-panel-bg-deep"
              title="Game Preview"
              onLoad={() => {
                // If the iframe loads but doesn't send game-ready, mark as loaded
                if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
                const iframe = iframeRef.current;
                loadTimerRef.current = setTimeout(() => {
                  if (iframe === iframeRef.current) setLoaded(true);
                }, 1000);
              }}
            />

            {/* Building overlay */}
            {isBuilding && (
              <div className="absolute inset-0 bg-panel-bg-deep/90 flex flex-col items-center justify-center gap-3 backdrop-blur-sm">
                <div className="relative">
                  <div className="absolute inset-0 rounded-full bg-panel-accent/20 blur-xl animate-pulse" />
                  <Loader2 className="w-10 h-10 text-panel-accent animate-spin relative" />
                </div>
                <p className="text-sm text-panel-muted animate-pulse">Building your game...</p>
              </div>
            )}

            {/* Loading overlay (shown until iframe signals ready) */}
            {!isBuilding && !loaded && (
              <div className="absolute inset-0 bg-panel-bg-deep/80 flex flex-col items-center justify-center gap-3 animate-fade-in-up">
                <div className="w-8 h-8 border-2 border-panel-muted/30 border-t-panel-muted rounded-full animate-spin" />
                <p className="text-xs text-panel-muted">Loading game...</p>
              </div>
            )}
          </>
        ) : (
          /* Empty state */
          <div className="flex flex-col items-center justify-center h-full px-8 text-center">
            <div className="w-20 h-20 rounded-2xl bg-panel-surface border border-panel-border flex items-center justify-center mb-5">
              <Gamepad2 className="w-10 h-10 text-panel-muted" />
            </div>
            <p className="text-sm text-panel-text mb-1">Your game will appear here</p>
            <p className="text-xs text-panel-muted max-w-[240px]">
              Start a conversation to generate a game
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
