'use client';
import { useEffect, useState } from 'react';

/** 링크를 QR 코드(SVG)로 그린다. 먹색 모듈, 투명 바탕. */
export default function QrCode({ value, size = 180, label }: { value: string; size?: number; label: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    import('qrcode').then(Q => Q.toString(value, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#25231F', light: '#FFFDF8' } }))
      .then(s => { if (alive) setSvg(s); }).catch(() => { if (alive) setSvg(''); });
    return () => { alive = false; };
  }, [value]);
  return <span className="qr" role="img" aria-label={label} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
