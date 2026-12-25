// The masthead sunrise lockup. logo-dark.png is the light-text variant for
// dark surfaces — CSS swaps them on [data-theme="dark"].
export default function MastheadLogo() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Good Morning Indian" width="1456" height="121" className="brand-logo logo-light" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-dark.png" alt="" aria-hidden="true" width="1456" height="121" className="brand-logo logo-dark" />
    </>
  );
}
