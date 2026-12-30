import { COLOR_PACKS, type ColorMode, type ColorPackId } from '../styles/colorPacks';

interface Props {
  packId: ColorPackId;
  mode: ColorMode;
  onChangePack: (id: ColorPackId) => void;
  onChangeMode: (mode: ColorMode) => void;
  onReset: () => void;
  onClose: () => void;
}

export function AppearanceModal({ packId, mode, onChangePack, onChangeMode, onReset, onClose }: Props) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="外観設定" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: '1.25rem' }}>外観・カラーパック</h2>
            <p className="muted" style={{ fontSize: '0.84rem' }}>全8パック × Light / Dark を即時に切替・保存します</p>
          </div>
          <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>閉じる</button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'light' ? 'btn-blue' : 'btn-neutral'}`}
            onClick={() => onChangeMode('light')}
          >
            Light
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'dark' ? 'btn-blue' : 'btn-neutral'}`}
            onClick={() => onChangeMode('dark')}
          >
            Dark
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={onReset} style={{ marginLeft: 'auto' }}>
            既定に戻す
          </button>
        </div>

        <div className="pack-grid">
          {COLOR_PACKS.map((pack) => {
            const tokens = pack[mode];
            const active = pack.id === packId;
            return (
              <button
                key={pack.id}
                type="button"
                className={`pack-item ${active ? 'active' : ''}`}
                onClick={() => onChangePack(pack.id)}
              >
                <div style={{ display: 'flex', gap: 4, width: '100%' }}>
                  {[tokens.neutral0, tokens.coral, tokens.blue, tokens.green, tokens.yellow, tokens.purple].map((hex, i) => (
                    <span
                      key={i}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 999,
                        backgroundColor: hex,
                        border: '1px solid rgba(0,0,0,0.12)',
                      }}
                    />
                  ))}
                </div>
                <span style={{ fontSize: '0.92rem' }}>{pack.name}</span>
                <span className="muted" style={{ fontSize: '0.76rem' }}>{pack.desc}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
