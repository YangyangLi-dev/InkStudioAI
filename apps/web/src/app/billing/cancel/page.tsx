export default function BillingCancelPage() {
  return (
    <main style={{ maxWidth: "640px", margin: "0 auto", padding: "2rem" }}>
      <h1>Checkout canceled</h1>
      <p>No charge was made. You can upgrade whenever you are ready.</p>
      <p>
        <a href="/upgrade">Back to plans</a>
      </p>
    </main>
  );
}
