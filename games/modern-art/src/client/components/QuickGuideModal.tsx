import React from 'react';
import { ARTIST_ORDER, ARTISTS, AUCTION_TYPES, PATRON_POLICIES, PATRON_POLICY_IDS } from '../../shared/constants';
import type { AuctionType } from '../../shared/types';
import { ArtistMotifSvg, AuctionTypeBadge } from './MotifIcons';

interface QuickGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const AUCTION_LIST: readonly AuctionType[] = ['OPEN', 'ONCE_AROUND', 'SEALED', 'FIXED_PRICE', 'DOUBLE'];

export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="早見ガイド">
      <div className="modal-sheet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>早見ガイド</h2>
          <button type="button" className="btn btn-neutral btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        <div className="surface" style={{ padding: 12, fontSize: 13 }}>
          <div><strong>勝利条件：</strong>全4シーズン終了時、現金＋秘密パトロン方針（<span className="num">+25G</span>）の合計が1位で優勝。</div>
          <div className="muted" style={{ marginTop: 4 }}>
            同点時：①総資産 → ②価値付き落札数 → ③他者への売却益 → ④後手番優先
          </div>
          <div className="muted" style={{ marginTop: 4 }}>
            救済措置：シーズン1〜3で落札0枚だった人に <span className="num">+8G</span> の助成金。
          </div>
        </div>

        <section>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>5人の作家（左ほど希少・同率優先）</h3>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>作家 / モチーフ</th>
                  <th>枚数</th>
                  <th>優先</th>
                </tr>
              </thead>
              <tbody>
                {ARTIST_ORDER.map((id) => {
                  const a = ARTISTS[id];
                  return (
                    <tr key={id}>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <ArtistMotifSvg artistId={id} size={22} />
                          <span>{a.name}（{a.motifName}）</span>
                        </span>
                      </td>
                      <td className="num">{a.cardCount}枚</td>
                      <td className="num">{a.tiePriority}位</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>5種類の競売方式</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {AUCTION_LIST.map((t) => (
              <div key={t} className="surface" style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div><AuctionTypeBadge type={t} /></div>
                <div className="muted" style={{ fontSize: 12 }}>{AUCTION_TYPES[t].ruleTip}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>シーズン決算と累積価値</h3>
          <div className="surface" style={{ padding: 10, fontSize: 13 }}>
            <div>同じ作家の<strong>5枚目</strong>が出た瞬間、その5枚目は競売せずにシーズン即終了！</div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              上位3作家に <span className="num">+30G / +20G / +10G</span>。今季トップ3に入った作家だけ「過去＋今季の合計額」で買い取られます。
            </div>
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>秘密のパトロン方針（達成で+25G）</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {PATRON_POLICY_IDS.map((id) => {
              const p = PATRON_POLICIES[id];
              return (
                <div key={id} style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>{p.name}</span>
                  <span className="muted" style={{ textAlign: 'right' }}>{p.shortDesc}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
