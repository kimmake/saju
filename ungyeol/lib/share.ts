import { EMPTY_FORM, validate, type FormState } from './form';

/**
 * 결과 다시 열기 링크 (QR 코드용)
 * - 출생 정보를 짧게 묶어 URL의 # 뒤(조각)에 넣는다. # 뒤는 브라우저가 서버로 보내지 않으므로 서버 기록에 남지 않는다.
 * - 같은 정보로 다시 계산하면 사주와 그날의 운세가 같은 결과로 나온다(규칙 기반 풀이 기준). 서버에 결과를 저장하지 않는다.
 * - 암호화가 아니라 단순 인코딩이므로 링크·QR을 가진 사람은 결과를 볼 수 있다.
 */
type Packed = [1, 's' | 'l', string, string, string, 0 | 1, string, string, 0 | 1, 'f' | 'm' | '', 'd' | 's' | '', string, string];

const b64url = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

export function buildResultLink(origin: string, f: FormState, opts: { name: boolean; date?: string }): string {
  const p: Packed = [1, f.calendar === 'lunar' ? 'l' : 's', f.year, f.month, f.day, f.leap ? 1 : 0, f.timeUnknown ? '' : f.hour, f.timeUnknown ? '' : f.minute, f.timeUnknown ? 1 : 0,
    f.gender === 'female' ? 'f' : f.gender === 'male' ? 'm' : '', f.dstChoice === 'dst' ? 'd' : f.dstChoice === 'std' ? 's' : '', opts.name ? f.name.trim() : '', opts.date ?? ''];
  return `${origin}/#r=${b64url(JSON.stringify(p))}`;
}

export function readResultLink(hash: string): { form: FormState; date: string | null } | null {
  const m = /^#r=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  try {
    const p = JSON.parse(unb64url(m[1])) as Packed;
    if (!Array.isArray(p) || p[0] !== 1) return null;
    const form: FormState = {
      ...EMPTY_FORM, calendar: p[1] === 'l' ? 'lunar' : 'solar', year: String(p[2]), month: String(p[3]), day: String(p[4]), leap: p[5] === 1,
      hour: String(p[6] ?? ''), minute: String(p[7] ?? ''), timeUnknown: p[8] === 1,
      gender: p[9] === 'f' ? 'female' : p[9] === 'm' ? 'male' : null, dstChoice: p[10] === 'd' ? 'dst' : p[10] === 's' ? 'std' : null,
      name: String(p[11] ?? '').slice(0, 12),
    };
    if (Object.keys(validate(form)).length) return null;
    const date = typeof p[12] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p[12]) ? p[12] : null;
    return { form, date };
  } catch { return null; }
}
