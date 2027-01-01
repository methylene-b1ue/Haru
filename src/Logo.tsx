/** ㅎ의 동그라미가 떠오르는 해다 */
export const Logo = ({ size = 40 }: { size?: number }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
    <path d="M17 7h14M9 16.500h30" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    <circle cx="24" cy="33" r="10.500" fill="var(--sun)" />
  </svg>
);
