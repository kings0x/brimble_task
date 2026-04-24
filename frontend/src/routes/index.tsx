export function IndexRoute() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background:
          'linear-gradient(135deg, rgb(245, 239, 229) 0%, rgb(224, 238, 233) 100%)',
        color: 'rgb(24, 31, 33)',
        fontFamily: '"Segoe UI", sans-serif',
        padding: '2rem',
      }}
    >
      <section
        style={{
          maxWidth: '44rem',
          borderRadius: '1.5rem',
          backgroundColor: 'rgba(255, 255, 255, 0.76)',
          boxShadow: '0 24px 80px rgba(42, 56, 63, 0.12)',
          padding: '2rem',
          backdropFilter: 'blur(18px)',
        }}
      >
        <p
          style={{
            margin: 0,
            color: 'rgb(86, 107, 112)',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            fontSize: '0.8rem',
          }}
        >
          Mini Brimble
        </p>
        <h1
          style={{
            margin: '0.75rem 0 0',
            fontSize: 'clamp(2.4rem, 7vw, 4rem)',
            lineHeight: 1,
          }}
        >
          Deployment control plane
        </h1>
        <p
          style={{
            margin: '1rem 0 0',
            fontSize: '1.05rem',
            lineHeight: 1.7,
            color: 'rgb(64, 79, 84)',
          }}
        >
          The runtime shell is ready. Next up is the full deployment workflow UI,
          log streaming, and status tracking.
        </p>
      </section>
    </main>
  )
}
