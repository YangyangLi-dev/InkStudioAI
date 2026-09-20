export function LandingHero() {
  return (
    <main style={{ maxWidth: "720px", margin: "0 auto", padding: "3rem 1.5rem" }}>
      <p style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontSize: "0.8rem" }}>
        InkStudio AI
      </p>
      <h1>The Tattoo Certainty Engine</h1>
      <p>
        See a tattoo on <em>your</em> photo before you book. Phase 1 is a 2D on-body
        mockup, a stencil for your artist, and a personal library — not AR, not a
        20-year aging slider.
      </p>
      <p>
        Free: 3 generations. Pro: $19/month. Studio: $79/month.
      </p>
      <p>
        <a href="/signup">Create an account</a>
        {" · "}
        <a href="/login">Sign in</a>
        {" · "}
        <a href="/upgrade">View plans</a>
      </p>
    </main>
  );
}
