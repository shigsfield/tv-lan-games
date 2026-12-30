import React from 'react';
import { COLOR_PACKS, type ColorMode, type ColorPackId } from '../styles/colorPacks';

export const AppearanceModal: React.FC<{
  open: boolean;
  packId: ColorPackId;
  colorMode: ColorMode;
  onChangePack: (id: ColorPackId) => void;
  onChangeColorMode: (mode: ColorMode) => void;
  onReset: () => void;
  onClose: () => void;
}> = ({ open, packId, colorMode, onChangePack, onChangeColorMode, onReset, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="surface modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="外観設定">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h2>外観設定（カラーパック）</h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 13 }}>明るさモード:</span>
          <button
            type="button"
            className={`btn btn-sm ${colorMode === 'light' ? 'btn-active' : ''}`}
            onClick={() => onChangeColorMode('light')}
          >
            ライト
          </button>
          <button
            type="button"
            className={`btn btn-sm ${colorMode === 'dark' ? 'btn-active' : ''}`}
            onClick={() => onChangeColorMode('dark')}
          >
            ダーク
          </button>
          <button type="button" className="btn btn-sm" onClick={onReset} style={{ marginLeft: 'auto' }}>
            既定に戻す
          </button>
        </div>

        <div className="pack-grid">
          {COLOR_PACKS.map((p) => {
            const t = p[colorMode];
            const selected = p.id === packId;
            return (
              <button
                key={p.id}
                type="button"
                className={`btn btn-rect ${selected ? 'btn-active' : ''}`}
                style={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  padding: '10px 12px',
                  whiteSpace: 'normal',
                  textAlign: 'left',
                  gap: 6,
                }}
                onClick={() => onChangePack(p.id)}
              >
                <div className="pack-swatch-row">
                  <span className="pack-swatch" style={{ background: t.neutral0, border: `1px solid ${t.neutral2}` }} />
                  <span className="pack-swatch" style={{ background: t.green }} />
                  <span className="pack-swatch" style={{ background: t.blue }} />
                  <span className="pack-swatch" style={{ background: t.yellow }} />
                  <span className="pack-swatch" style={{ background: t.coral }} />
                  <span className="pack-swatch" style={{ background: t.purple }} />
                </div>
                <div style={{ fontSize: 14 }}>{p.name}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>{p.desc}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
