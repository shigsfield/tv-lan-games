import React from 'react';
import { COLOR_PACKS, DEFAULT_COLOR_PACK, type ColorMode, type ColorPackId } from '../styles/colorPacks';

interface AppearanceModalProps {
  open: boolean;
  packId: ColorPackId;
  mode: ColorMode;
  onChangePack: (packId: ColorPackId) => void;
  onChangeMode: (mode: ColorMode) => void;
  onReset: () => void;
  onClose: () => void;
}

export const AppearanceModal: React.FC<AppearanceModalProps> = ({
  open,
  packId,
  mode,
  onChangePack,
  onChangeMode,
  onReset,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="外観設定">
      <div className="modal-sheet" style={{ maxWidth: 760 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>外観・カラーパック</h2>
          <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span>明暗モード</span>
          <div className="seg-track" role="group" aria-label="明暗モード切替">
            <button
              type="button"
              className="seg-btn"
              aria-pressed={mode === 'light'}
              onClick={() => onChangeMode('light')}
            >
              ライト
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={mode === 'dark'}
              onClick={() => onChangeMode('dark')}
            >
              ダーク
            </button>
          </div>
        </div>

        <div className="pack-grid">
          {COLOR_PACKS.map((p) => {
            const swatch = p[mode];
            const selected = p.id === packId;
            return (
              <button
                key={p.id}
                type="button"
                className="btn btn-rect"
                onClick={() => onChangePack(p.id)}
                aria-pressed={selected}
                style={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  textAlign: 'left',
                  whiteSpace: 'normal',
                  padding: '10px 12px',
                  gap: 6,
                  backgroundColor: swatch.neutral1,
                  color: swatch.neutral4,
                  outline: selected ? `3px solid ${swatch.blue}` : 'none',
                  outlineOffset: 1,
                }}
              >
                <div style={{ display: 'flex', gap: 4, width: '100%' }}>
                  {[swatch.neutral0, swatch.blue, swatch.green, swatch.yellow, swatch.coral, swatch.purple].map((c, idx) => (
                    <span
                      key={idx}
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        backgroundColor: c,
                        border: `1px solid ${swatch.neutral4}44`,
                      }}
                    />
                  ))}
                </div>
                <span style={{ fontSize: 13 }}>{p.name}</span>
                <span style={{ fontSize: 11, color: swatch.neutral3 }}>{p.desc}</span>
                {selected && <span style={{ fontSize: 11, color: swatch.textBlue }}>選択中</span>}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn btn-neutral btn-sm"
            disabled={packId === DEFAULT_COLOR_PACK && mode === 'light'}
            onClick={onReset}
          >
            標準に戻す（Soft Spectrum）
          </button>
          <span className="muted" style={{ fontSize: 12 }}>
            設定は自動保存され、Mac/TV切替でも維持されます
          </span>
        </div>
      </div>
    </div>
  );
};
