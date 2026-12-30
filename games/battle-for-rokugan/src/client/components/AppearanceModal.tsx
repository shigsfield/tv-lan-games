import { COLOR_PACKS, type ColorMode, type ColorPackId } from '../styles/colorPacks';

interface Props {
  packId: ColorPackId;
  mode: ColorMode;
  onChangePack: (id: ColorPackId) => void;
  onChangeMode: (m: ColorMode) => void;
  onReset: () => void;
  onClose: () => void;
}

export function AppearanceModal({ packId, mode, onChangePack, onChangeMode, onReset, onClose }: Props) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 680 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div>
            <h2>外観・カラーパック</h2>
            <p className="muted" style={{ fontSize: '0.84rem' }}>全8種・Light/Darkは独立して即時反映されます</p>
          </div>
          <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>閉じる</button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'light' ? 'btn-blue' : 'btn-neutral'}`}
            onClick={() => onChangeMode('light')}
          >
            Light モード
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'dark' ? 'btn-blue' : 'btn-neutral'}`}
            onClick={() => onChangeMode('dark')}
          >
            Dark モード
          </button>
          <button type="button" className="btn btn-sm btn-neutral" onClick={onReset} style={{ marginLeft: 'auto' }}>
            既定に戻す
          </button>
        </div>

        <div className="pack-grid">
          {COLOR_PACKS.map((pack) => {
            const p = mode === 'dark' ? pack.dark : pack.light;
            const active = pack.id === packId;
            return (
              <button
                key={pack.id}
                type="button"
                className={`pack-item ${active ? 'active' : ''}`}
                onClick={() => onChangePack(pack.id)}
                style={{ backgroundColor: p.neutral1, color: p.neutral4 }}
              >
                <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: '0.9rem' }}>{pack.name}</span>
                  {active && <span style={{ fontSize: '0.72rem', padding: '1px 6px', borderRadius: 99, background: p.blue, color: p.blueFg }}>選択中</span>}
                </div>
                <span style={{ fontSize: '0.74rem', color: p.neutral3 }}>{pack.desc}</span>
                <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                  {[p.neutral0, p.green, p.blue, p.yellow, p.coral, p.purple].map((hex, i) => (
                    <span
                      key={i}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 99,
                        backgroundColor: hex,
                        border: '1px solid rgba(128,128,128,0.28)',
                      }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
