'use client';
import { useEffect, useRef, useState } from 'react';
import { Knot } from './Frame';
import QrCode from './QrCode';

export type SaveKind = 'full-pdf' | 'full-pages' | 'today-png' | 'sns-png';
export interface Privacy { name: boolean; date: boolean; time: boolean; gender: boolean; qr: boolean }

interface Props {
  open: boolean; busy: SaveKind | null; msg: string; msgErr: boolean; privacy: Privacy; hasName: boolean; sajuReady: boolean; qrLink: string; qrDate: string; aiText: boolean; startQr?: boolean;
  onPrivacy: (p: Privacy) => void; onPick: (k: SaveKind) => void; onClose: () => void;
}

const ITEMS: { k: SaveKind; t: string; d: string }[] = [
  { k: 'full-pdf', t: '전체 사주 결과 PDF 저장 (추천)', d: '오늘의 운세부터 사주팔자·오행·여덟 가지 풀이까지 모두 펼쳐 A4 여러 쪽으로 담아요. 첫 쪽에 다시 열기 QR이 들어가요.' },
  { k: 'full-pages', t: '전체 결과를 쪽별 이미지로 저장', d: 'PDF와 같은 A4 쪽을 한 장씩 이미지로 저장해요. 사진첩에서 넘겨 보기 좋아요.' },
  { k: 'today-png', t: '오늘의 운세 이미지 저장', d: '오늘의 총운·분야별 상세 풀이·행운 요소·잘 맞는 띠·한마디를 화면과 같은 모양으로 저장해요. 위쪽에 다시 열기 QR이 들어가요.' },
  { k: 'sns-png', t: 'SNS 공유용 이미지 저장', d: '인스타그램 스토리·카카오톡용 1080×1920 요약 포스터. 이름·생년월일·출생 시간은 넣지 않아요.' },
];

/** 결과 저장 선택 창 */
export default function SaveMenu({ open, busy, msg, msgErr, privacy, hasName, sajuReady, qrLink, qrDate, aiText, startQr, onPrivacy, onPick, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState('');
  useEffect(() => { if (!open) { setQrOpen(false); setCopied(''); } else if (startQr) setQrOpen(true); }, [open, startQr]);
  const copy = async () => { try { await navigator.clipboard.writeText(qrLink); setCopied('링크를 복사했어요.'); } catch { setCopied('복사하지 못했어요. 아래 QR을 찍어 주세요.'); } };
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  const set = (k: keyof Privacy) => (e: React.ChangeEvent<HTMLInputElement>) => onPrivacy({ ...privacy, [k]: e.target.checked });
  return (
    <dialog ref={ref} className="savemenu" aria-labelledby="save-title" onClose={onClose} onCancel={e => { if (busy) e.preventDefault(); }}>
      <div className="savemenu__inner">
        <header>
          <h2 id="save-title" className="brush">결과 저장하기</h2>
          <Knot />
        </header>
        <ul>
          {ITEMS.map(it => {
            const disabled = !!busy || ((it.k === 'full-pages' || it.k === 'full-pdf') && !sajuReady);
            return (
              <li key={it.k}>
                <button className="savemenu__item" onClick={() => onPick(it.k)} disabled={disabled} aria-busy={busy === it.k}>
                  <strong>{busy === it.k ? '만드는 중… 잠시만 기다려 주세요' : it.t}</strong><span>{it.d}</span>
                </button>
              </li>
            );
          })}
          <li>
            <button className="savemenu__item" onClick={() => setQrOpen(o => !o)} aria-expanded={qrOpen} aria-controls="qr-panel" disabled={!!busy}>
              <strong>QR 코드로 휴대폰에 저장</strong><span>휴대폰 카메라로 찍으면 이 결과 전체(사주 + 그날의 운세)가 그대로 열려요. 휴대폰에서 이미지·PDF로 저장하거나 다시 볼 수 있어요.</span>
            </button>
            {qrOpen && (
              <div id="qr-panel" className="qr-panel">
                <QrCode value={qrLink} size={196} label="결과를 다시 여는 QR 코드" />
                <div>
                  <p>휴대폰 카메라로 찍으면 <b>{qrDate}의 운세</b>와 전체 사주 풀이가 열려요.</p>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={copy}>링크 복사</button>
                  {copied && <p role="status" className="note">{copied}</p>}
                </div>
                <p className="note qr-panel__note">결과는 서버에 저장하지 않고, QR 안에 담긴 출생 정보로 같은 결과를 다시 계산해 보여 줘요. QR·링크를 가진 사람은 누구나 결과를 볼 수 있으니 본인만 사용해 주세요.{privacy.name ? '' : ' 이름은 넣지 않았어요.'}{aiText ? ' 해석 문장은 다시 만들어지므로 표현이 조금 다를 수 있어요.' : ''}</p>
              </div>
            )}
          </li>
        </ul>
        <fieldset className="savemenu__privacy">
          <legend>저장 파일·QR에 넣을 정보</legend>
          <div>
            <label className="check"><input type="checkbox" checked={privacy.name} disabled={!hasName} onChange={set('name')} />이름 또는 별명</label>
            <label className="check"><input type="checkbox" checked={privacy.date} onChange={set('date')} />생년월일</label>
            <label className="check"><input type="checkbox" checked={privacy.time} onChange={set('time')} />태어난 시간</label>
            <label className="check"><input type="checkbox" checked={privacy.gender} onChange={set('gender')} />성별</label>
            <label className="check" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={privacy.qr && privacy.date} disabled={!privacy.date} onChange={set('qr')} />PDF·쪽별 이미지·오늘의 운세 이미지에 ‘다시 열기 QR’ 넣기 (생년월일이 담겨요)</label>
          </div>
          <p className="note">사주팔자 표(여덟 글자)는 풀이의 일부라 항상 들어가요. 여덟 글자로 생년월일을 짐작할 수 있으니 공유할 때는 참고해 주세요. SNS 공유용 이미지에는 위 정보가 들어가지 않아요.</p>
        </fieldset>
        <p aria-live="polite" className="save-msg" data-error={msgErr} style={{ margin: 0 }}>{msg}</p>
        {!sajuReady && <p className="note">사주 해석서를 아직 불러오는 중이라 전체 저장은 잠시 뒤에 할 수 있어요.</p>}
        <button className="btn btn--secondary btn--block" onClick={onClose} disabled={!!busy}>닫기</button>
      </div>
    </dialog>
  );
}
