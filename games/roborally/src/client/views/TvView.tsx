import React, { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  COURSE_LIST,
  MIN_PLAYERS,
  ROBOT_METAS,
  getCourse,
  getStartingEnergyByOrderIndex,
} from '../../shared/constants';
import type { CourseId, HostGameView } from '../../shared/types';
import { audioManager } from '../audio/audioManager';
import { AppearanceModal } from '../components/AppearanceModal';
import { FactoryBoardSvg } from '../components/FactoryBoardSvg';
import { FinaleView } from '../components/FinaleView';
import { LogIconBadge, RobotMotifIcon, playerColorVar } from '../components/MotifIcons';
import { OnboardingOverlay } from '../components/OnboardingOverlay';
import { QuickGuideModal } from '../components/QuickGuideModal';
import type { ColorMode, ColorPackId } from '../styles/colorPacks';

export const TvView: React.FC<{
  packId: ColorPackId;
  colorMode: ColorMode;
  displayMode: 'mac' | 'tv';
  onChangePack: (id: ColorPackId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onResetTheme: () => void;
  onChangeDisplayMode: (mode: 'mac' | 'tv') => void;
}> = ({
  packId,
  colorMode,
  displayMode,
  onChangePack,
  onChangeColorMode,
  onResetTheme,
  onChangeDisplayMode,
}) => {
  const socketRef = useRef<Socket | null>(null);
  const [view, setView] = useState<HostGameView | null>(null);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [showAppearance, setShowAppearance] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [confirmHome, setConfirmHome] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const lastPresIdRef = useRef<string | null>(null);

  useEffect(() => {
    audioManager.setPhoneMode(false);
    const sock = io({
      auth: { role: 'tv' },
    });
    socketRef.current = sock;
    sock.on('tv:state', (next: HostGameView) => {
      setView(next);
    });
    return () => {
      sock.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Screen Wake Lock on TV host display
  useEffect(() => {
    let sentinel: { release?: () => Promise<void> } | null = null;
    const acquire = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
        };
        if (nav.wakeLock) {
          sentinel = await nav.wakeLock.request('screen');
        }
      } catch {
        // Unsupported or blocked
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release?.().catch(() => {});
    };
  }, []);

  // Countdown tick
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  // BGM selection by phase
  useEffect(() => {
    if (!view) return;
    if (view.phase === 'LOBBY' || view.phase === 'BRIEFING') {
      void audioManager.playBgm('lobby');
    } else if (view.phase === 'FINALE') {
      void audioManager.playBgm('finale');
    } else {
      void audioManager.playBgm('factory');
    }
  }, [view?.phase]);

  // TV-first presentation playback & acknowledgement
  useEffect(() => {
    const pres = view?.activePresentation;
    if (!pres) return;
    if (lastPresIdRef.current === pres.id) return;
    lastPresIdRef.current = pres.id;

    if (pres.kind === 'TURN_ORDER_ROLL') {
      audioManager.playSfx('roulette');
    } else if (pres.kind === 'ROUND_FINALE') {
      audioManager.playSfx('finale');
    } else if (pres.kind === 'REGISTER_STEP' && pres.registerSnapshot) {
      const snap = pres.registerSnapshot;
      if (snap.flagCapturedSeats.length > 0) audioManager.playSfx('flag');
      else if (snap.rebootedSeats.length > 0) audioManager.playSfx('reboot');
      else if (snap.laserBeams.some((b) => b.hitSeat !== null)) audioManager.playSfx('laser');
      else audioManager.playSfx('step');
    }

    const t = setTimeout(() => {
      socketRef.current?.emit('tv:presentationDone', { eventId: pres.id });
    }, pres.durationMs);
    return () => clearTimeout(t);
  }, [view?.activePresentation?.id]);

  const unlockAudio = () => {
    audioManager.unlock();
    if (view) {
      const track =
        view.phase === 'LOBBY' || view.phase === 'BRIEFING'
          ? 'lobby'
          : view.phase === 'FINALE'
            ? 'finale'
            : 'factory';
      void audioManager.playBgm(track);
    }
  };

  const emitAck = (event: string, payload?: unknown) => {
    unlockAudio();
    audioManager.playSfx('tap');
    socketRef.current?.emit(event, payload, (res: { ok?: boolean; error?: string }) => {
      if (res && !res.ok && res.error) {
        audioManager.playSfx('invalid');
        setNotice(res.error);
        setTimeout(() => setNotice(null), 3200);
      }
    });
  };

  const toggleMute = () => {
    audioManager.unlock();
    setMuted(audioManager.toggleMute());
  };

  if (!view) {
    return (
      <div className={`tv-shell mode-${displayMode}`} onPointerDown={unlockAudio}>
        <div className="surface" style={{ padding: 28, textAlign: 'center', marginTop: 48 }}>
          <h2>ロボラリー 接続中…</h2>
          <p className="muted" style={{ marginTop: 8 }}>ローカルサーバーに接続しています</p>
        </div>
      </div>
    );
  }

  const course = getCourse(view.config.courseId);
  const occupiedCount = view.players.filter((p) => p.occupied).length;
  const remainingSec =
    view.turnDeadlineMs !== null ? Math.max(0, Math.ceil((view.turnDeadlineMs - nowMs) / 1000)) : null;
  const activeRegSnap =
    view.activePresentation?.kind === 'REGISTER_STEP'
      ? view.activePresentation.registerSnapshot
      : undefined;

  return (
    <div className={`tv-shell mode-${displayMode}`} onPointerDown={unlockAudio}>
      {/* Persistent Top Header */}
      <header className="surface tv-topbar">
        <div className="tv-brand">
          <RobotMotifIcon seatIndex={1} size={32} />
          <div>
            <h1 style={{ fontSize: displayMode === 'tv' ? 22 : 19 }}>ロボラリー</h1>
            <div className="muted" style={{ fontSize: 12 }}>
              {course.name}
              {view.round > 0 && view.phase !== 'LOBBY' && (
                <> · ラウンド <span className="num">{view.round}/{view.config.maxRounds}</span></>
              )}
            </div>
          </div>
        </div>

        <div className="tv-controls">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onChangeDisplayMode(displayMode === 'tv' ? 'mac' : 'tv')}
          >
            表示: {displayMode === 'tv' ? 'TV' : 'Mac'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setShowGuide(true)}>
            早見ガイド
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setShowAppearance(true)}>
            外観
          </button>
          <button type="button" className="btn btn-sm" onClick={toggleMute}>
            {muted ? '音: OFF' : '音: ON'}
          </button>
          {view.phase !== 'LOBBY' && (
            <button type="button" className="btn btn-sm btn-coral" onClick={() => setConfirmHome(true)}>
              ホームへ
            </button>
          )}
        </div>
      </header>

      {/* Notice banner */}
      {notice && (
        <div className="reason-toast" role="status">
          <span>{notice}</span>
          <button type="button" className="btn btn-sm" onClick={() => setNotice(null)}>
            OK
          </button>
        </div>
      )}

      {/* Always-visible Waiting-On Status Banner */}
      <div className="surface tv-status-banner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span
            className="pill"
            style={{
              background: view.activePresentation ? 'var(--yellow)' : 'var(--blue)',
              color: view.activePresentation ? 'var(--yellow-fg)' : 'var(--blue-fg)',
            }}
          >
            {activeRegSnap
              ? `実行 ${activeRegSnap.registerNumber}/5`
              : view.phase === 'LOBBY'
                ? '参加受付'
                : view.phase === 'BRIEFING'
                  ? 'ルール説明'
                  : view.phase === 'TURN_ORDER_ROLL'
                    ? '抽選中'
                    : view.phase === 'DIRECTIVE_SELECT'
                      ? '秘密指令'
                      : view.phase === 'PROGRAMMING'
                        ? '入力中'
                        : '決着'}
          </span>
          <span style={{ fontSize: displayMode === 'tv' ? 18 : 15 }}>{view.waitingLabel}</span>
        </div>
        {remainingSec !== null && (
          <div className={`pill ${remainingSec <= 12 ? 'pill-coral' : 'pill-yellow'}`}>
            残り <span className="num">{remainingSec}</span> 秒
          </div>
        )}
      </div>

      {/* Phase: LOBBY */}
      {view.phase === 'LOBBY' && (
        <main className="tv-lobby-grid">
          <section className="surface" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h2>参加ロボット（2〜6名）</h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => emitAck('lobby:fillBots', { targetCount: 4 })}
                >
                  AIで4人にする
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => emitAck('lobby:addBot', {})}
                >
                  ＋ AI追加
                </button>
              </div>
            </div>

            <div className="seat-grid">
              {view.players.map((p) => {
                const meta = ROBOT_METAS[p.seatIndex]!;
                return (
                  <div key={p.seatIndex} className="surface-inset seat-card">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <RobotMotifIcon seatIndex={p.seatIndex} size={34} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.occupied ? p.displayName : `空き席（${meta.name}）`}
                        </div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {p.occupied
                            ? p.isBot
                              ? 'AIボット'
                              : `接続中 · PIN ${view.reclaimPins[p.seatIndex] ?? '----'}`
                            : meta.frameDesc}
                        </div>
                      </div>
                    </div>
                    {p.occupied && p.isBot && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => emitAck('lobby:removeBot', { seatIndex: p.seatIndex })}
                      >
                        削除
                      </button>
                    )}
                    {!p.occupied && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => emitAck('lobby:addBot', { seatIndex: p.seatIndex })}
                      >
                        AI
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Game Settings */}
            <div className="surface-inset" style={{ padding: 12, display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: 13, minWidth: 72 }}>コース:</span>
                {COURSE_LIST.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`btn btn-sm ${view.config.courseId === c.id ? 'btn-active' : ''}`}
                    onClick={() =>
                      emitAck('lobby:configure', { courseId: c.id as CourseId })
                    }
                  >
                    {c.name}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: 13, minWidth: 72 }}>最大R数:</span>
                {([6, 8, 10] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`btn btn-sm ${view.config.maxRounds === r ? 'btn-active' : ''}`}
                    onClick={() => emitAck('lobby:configure', { maxRounds: r })}
                  >
                    <span className="num">{r}</span>R
                  </button>
                ))}
                <span className="muted" style={{ fontSize: 13, marginLeft: 10 }}>制限時間:</span>
                {([0, 45, 60, 90] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`btn btn-sm ${view.config.turnTimerSeconds === sec ? 'btn-active' : ''}`}
                    onClick={() => emitAck('lobby:configure', { turnTimerSeconds: sec })}
                  >
                    {sec === 0 ? '無制限' : `${sec}秒`}
                  </button>
                ))}
              </div>
            </div>

            {/* Start Buttons */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 'auto' }}>
              <button
                type="button"
                className="btn btn-blue"
                onClick={() => emitAck('lobby:openBriefing')}
              >
                ルール＆AIデモを見る
              </button>
              <button
                type="button"
                className="btn btn-green"
                aria-disabled={occupiedCount < MIN_PLAYERS}
                onClick={() => {
                  if (occupiedCount < MIN_PLAYERS) {
                    audioManager.playSfx('invalid');
                    setNotice('開始するには最低2名（AI含む）が必要です');
                    return;
                  }
                  emitAck('lobby:startMatch', { skipBriefing: false });
                }}
              >
                説明から試合開始
              </button>
              <button
                type="button"
                className="btn"
                aria-disabled={occupiedCount < MIN_PLAYERS}
                onClick={() => {
                  if (occupiedCount < MIN_PLAYERS) {
                    audioManager.playSfx('invalid');
                    setNotice('開始するには最低2名（AI含む）が必要です');
                    return;
                  }
                  emitAck('lobby:startMatch', { skipBriefing: true });
                }}
              >
                すぐ開始（経験者）
              </button>
            </div>
          </section>

          <aside className="surface qr-panel">
            <h2>スマホで参加</h2>
            {view.network.selectedQrDataUrl && (
              <img
                src={view.network.selectedQrDataUrl}
                alt="スマホ参加用QRコード"
                className="qr-img"
              />
            )}
            <div className="num" style={{ fontSize: 15, wordBreak: 'break-all' }}>
              {view.network.selectedPlayUrl}
            </div>
            <p className="muted" style={{ fontSize: 13 }}>
              同じWi-FiにつないだスマホでQRを読み取るとコントローラーが開きます。試合中でも4桁PINで別のスマホから再参加できます。
            </p>
            {view.network.candidates.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
                {view.network.candidates.map((c) => (
                  <button
                    key={c.ip}
                    type="button"
                    className={`btn btn-sm ${c.ip === view.network.selectedIp ? 'btn-active' : ''}`}
                    onClick={() => emitAck('host:selectLanIp', { ip: c.ip })}
                  >
                    <span className="num">{c.ip}</span>
                  </button>
                ))}
              </div>
            )}
            <div style={{ marginTop: 8, width: '100%' }}>
              <a className="btn btn-sm" href="/play" target="_blank" rel="noreferrer" style={{ width: '100%' }}>
                この端末でスマホ画面も試す
              </a>
            </div>
          </aside>
        </main>
      )}

      {/* Phase: BRIEFING */}
      {view.phase === 'BRIEFING' && (
        <OnboardingOverlay
          courseId={view.config.courseId}
          demoStep={view.demoStep}
          canStartMatch={occupiedCount >= MIN_PLAYERS}
          onChangeDemoStep={(step) => emitAck('lobby:setDemoStep', { step })}
          onFinishToMatch={() => emitAck('lobby:finishBriefing')}
          onCloseToLobby={() => emitAck('game:returnHome')}
        />
      )}

      {/* Phase: Active Match */}
      {(view.phase === 'TURN_ORDER_ROLL' ||
        view.phase === 'DIRECTIVE_SELECT' ||
        view.phase === 'PROGRAMMING') && (
        <main className="tv-play-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            {/* Register execution narration card */}
            {activeRegSnap && (
              <div className="surface stage-overlay-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3>
                    ラウンド <span className="num">{activeRegSnap.round}</span> — レジスター{' '}
                    <span className="num">{activeRegSnap.registerNumber} / 5</span>
                  </h3>
                  <div className="revealed-strip">
                    {activeRegSnap.revealedCards.map((rc) => {
                      const pl = view.players[rc.seatIndex];
                      return (
                        <span key={rc.seatIndex} className="revealed-chip">
                          <span className="player-dot" style={{ background: playerColorVar(rc.seatIndex) }} />
                          <span>{pl?.displayName}</span>
                          <span className="num">
                            {rc.skippedByReboot ? '再起動中' : `${rc.card.shortLabel} (${rc.card.priority})`}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div style={{ fontSize: 15 }}>
                  {activeRegSnap.narrationLines.join(' ／ ')}
                </div>
              </div>
            )}

            <div className="surface board-frame board-frame-tv">
              <FactoryBoardSvg
                course={course}
                robots={view.players}
                laserBeams={activeRegSnap?.laserBeams ?? []}
                highlights={view.lastHighlights}
              />
            </div>
          </div>

          <aside className="sidebar-stack">
            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <h3>ロボット状況</h3>
              {view.turnOrder.map((seat, idx) => {
                const p = view.players[seat]!;
                const statusLabel =
                  view.phase === 'DIRECTIVE_SELECT'
                    ? p.hasSelectedDirective
                      ? '指令OK'
                      : '選択中'
                    : p.submittedProgram
                      ? '提出OK'
                      : '入力中';
                return (
                  <div key={seat} className="surface-inset" style={{ padding: '8px 10px', display: 'grid', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <RobotMotifIcon seatIndex={seat} size={26} />
                        <span style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.displayName}
                        </span>
                      </div>
                      <span
                        className={`pill ${statusLabel.endsWith('OK') ? 'pill-green' : 'pill-yellow'}`}
                        style={{ fontSize: 11 }}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <div className="num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span>旗 {p.checkpointIndex}/3</span>
                      <span>損 {p.damage}/5</span>
                      <span>E {p.energy}</span>
                      <span>順 {idx + 1}</span>
                    </div>
                    {!p.isBot && (
                      <div className="muted" style={{ fontSize: 11 }}>
                        {p.connected ? '接続中' : '切断中'} · 再参加PIN <span className="num">{view.reclaimPins[seat] ?? '----'}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="surface" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h3>最近の動き</h3>
              <div className="log-list">
                {view.history.length === 0 ? (
                  <div className="muted" style={{ fontSize: 12 }}>まだ記録はありません</div>
                ) : (
                  view.history
                    .slice()
                    .reverse()
                    .slice(0, 8)
                    .map((item) => (
                      <div key={item.id} className="log-item" style={{ display: 'flex', alignItems: 'flex-start' }}>
                        <LogIconBadge icon={item.icon} />
                        <span>{item.text}</span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </aside>
        </main>
      )}

      {/* Turn order roulette overlay */}
      {view.phase === 'TURN_ORDER_ROLL' && (
        <div className="modal-backdrop">
          <div className="surface modal-panel" role="dialog" aria-label="スタート順抽選">
            <h2>スタート順＆開始エネルギー抽選</h2>
            <p className="muted" style={{ fontSize: 14 }}>
              席順にかかわらず完全ランダムで決定します。後手番ほど初期エネルギーを多く受け取れます。
            </p>
            <div className="roulette-order-grid">
              {view.turnOrder.map((seat, idx) => {
                const p = view.players[seat]!;
                return (
                  <div key={seat} className="roulette-slot">
                    <div className="pill pill-blue num">優先 {idx + 1}</div>
                    <RobotMotifIcon seatIndex={seat} size={42} />
                    <div style={{ fontSize: 16 }}>{p.displayName}</div>
                    <div className="num muted" style={{ fontSize: 13 }}>
                      ドック D{idx + 1} · 初期E {getStartingEnergyByOrderIndex(idx)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Phase: FINALE */}
      {view.phase === 'FINALE' && (
        <FinaleView
          rankings={view.rankings}
          winnerByFullClear={view.winnerByFullClear}
          onRematch={() => emitAck('game:rematch')}
          onReturnHome={() => emitAck('game:returnHome')}
        />
      )}

      {/* Confirm return home modal */}
      {confirmHome && (
        <div className="modal-backdrop" onClick={() => setConfirmHome(false)}>
          <div className="surface modal-panel" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()} role="dialog">
            <h3>ホーム画面に戻りますか？</h3>
            <p className="muted" style={{ fontSize: 14 }}>
              現在の試合を中断して全端末をロビー画面へ戻します。
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setConfirmHome(false)}>
                キャンセル
              </button>
              <button
                type="button"
                className="btn btn-sm btn-coral"
                onClick={() => {
                  setConfirmHome(false);
                  emitAck('game:returnHome');
                }}
              >
                中断して戻る
              </button>
            </div>
          </div>
        </div>
      )}

      <AppearanceModal
        open={showAppearance}
        packId={packId}
        colorMode={colorMode}
        onChangePack={onChangePack}
        onChangeColorMode={onChangeColorMode}
        onReset={onResetTheme}
        onClose={() => setShowAppearance(false)}
      />
      <QuickGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
    </div>
  );
};
