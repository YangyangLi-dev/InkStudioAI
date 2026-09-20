export default function BillingSuccessPage() {
  return (
    <main style={{ maxWidth: "640px", margin: "0 auto", padding: "2rem" }}>
      <h1>Subscription updated</h1>
      <p>Your plan will apply on the next generation. You can close this page.</p>
      <p>
        <a href="/generate">Create a tattoo</a>
        {" · "}
        <a href="/library">My designs</a>
      </p>
    </main>
  );
}
